import threading
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import ratelimit
from app.config import settings
from app.database import get_db
from app.deps import require_student
from app.grading import evaluate_answer, evaluate_answer_llm, safe_follow_up, say
from app.models import AttemptAnswer, AttemptEvent, ExamAttempt, Result, RetakeApproval, TestPaper, User
from app.routers.papers import student_questions
from app.routers.results import summarize, to_out
from app.schemas import AttemptEventIn, AttemptGradeRequest, AttemptOut, FollowUpRequest, AttemptStart, AttemptStatusOut, GradeResult, ResultOut

router = APIRouter(prefix="/api/attempts", tags=["attempts"])

_start_lock = threading.Lock()

# Default time limit per question when the paper sets none (the on-screen
# answer window is 60s, so this is generous): it ends an abandoned sitting
# from being picked up days later.
SECONDS_PER_QUESTION = 180
# What a follow-up costs the sitting: NOAH asking it, a 60s answer window,
# the pause and grading. One is offered only if this much is left for it
# and for every question still to come.
FOLLOW_UP_SECONDS = 90
# Caps the integrity log so a misbehaving page can't fill the table.
MAX_EVENTS_PER_ATTEMPT = 200

# Per student. Grading calls the (paid) LLM, so both are capped; the limits
# sit well above real use — an exam grades each question once, and
# submitting early grades the unanswered ones in one burst.
START_ATTEMPT_LIMIT = (20, 60 * 60)
GRADE_LIMIT = (200, 60 * 60)

# Each LLM call parks a worker thread for up to its timeout. Capping how many
# run at once keeps a busy class from using every thread, so logins and other
# requests still get served. Over the cap the student is told to wait (the
# front end already retries a 429 after Retry-After).
_llm_slots = threading.BoundedSemaphore(16)


def _own_attempt(db: Session, attempt_id: str, student: User) -> ExamAttempt:
    attempt = db.get(ExamAttempt, attempt_id)
    # 404 (not 403) for someone else's attempt, so ids can't be probed.
    if attempt is None or attempt.student_user_id != student.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Attempt not found")
    return attempt


TIME_UP = "Time for this paper ran out, so it has been marked with the answers you gave. Ask your teacher if you need another attempt."


def _limit_seconds(attempt: ExamAttempt) -> int:
    return attempt.time_limit_seconds or attempt.question_count * SECONDS_PER_QUESTION


def _seconds_left(attempt: ExamAttempt) -> int:
    used = (datetime.utcnow() - attempt.created_at).total_seconds()
    return max(0, int(_limit_seconds(attempt) - used))


def _done(attempt: ExamAttempt) -> bool:
    return attempt.result_id is not None or attempt.finished_at is not None


def _expired(attempt: ExamAttempt) -> bool:
    return datetime.utcnow() > attempt.created_at + timedelta(seconds=_limit_seconds(attempt))


@router.get("/mine", response_model=AttemptStatusOut)
def my_attempt_status(db: Session = Depends(get_db), student: User = Depends(require_student)):
    """Which papers this student has already sat, and which of those an admin has re-opened."""
    # Practice sittings never lock a paper.
    attempted = {a.paper_id for a in db.query(ExamAttempt).filter(ExamAttempt.student_user_id == student.id, ExamAttempt.practice.isnot(True))}
    approved = {r.paper_id for r in db.query(RetakeApproval).filter(RetakeApproval.student_user_id == student.id)}
    return AttemptStatusOut(attemptedPaperIds=sorted(attempted), approvedPaperIds=sorted(approved))


@router.post("", response_model=AttemptOut)
def start_attempt(payload: AttemptStart, db: Session = Depends(get_db), student: User = Depends(require_student)):
    ratelimit.hit(db, f"attempt-start:{student.id}", *START_ATTEMPT_LIMIT)
    paper = db.get(TestPaper, payload.paperId)
    if paper is None or not paper.active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Paper not found")
    if paper.grade_level != "All Grades" and paper.grade_level.lower() != student.grade_level.lower():
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This paper is not assigned to your class")
    if not paper.questions:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This paper has no questions")

    # Check-then-insert must not interleave, or two simultaneous requests both
    # see "no attempt yet" and both create one. The process lock covers a single
    # server (and SQLite); the row lock on the student covers several instances
    # on Postgres. Both are released by the commit/rollback below.
    with _start_lock:
        db.query(User).filter(User.id == student.id).with_for_update().one()
        # A sitting that never finished (closed tab, dropped connection) is
        # resumed, not locked: answered questions come back as 409 and the
        # client skips them.
        unfinished = db.query(ExamAttempt).filter(
            ExamAttempt.student_user_id == student.id,
            ExamAttempt.paper_id == paper.id,
            ExamAttempt.result_id.is_(None),
            ExamAttempt.finished_at.is_(None),
        ).order_by(ExamAttempt.created_at.desc()).first()
        if unfinished is not None and _expired(unfinished):
            # Out of time: close it (unanswered questions score zero) rather
            # than resume a sitting that can no longer accept answers.
            finish_attempt(unfinished.id, db, student)
            if not paper.practice:
                raise HTTPException(status.HTTP_410_GONE, TIME_UP)
            unfinished = None  # practice: just start a fresh sitting
        if unfinished is not None:
            return AttemptOut(attemptId=unfinished.id, questionCount=unfinished.question_count,
                              questions=student_questions(paper), secondsLeft=_seconds_left(unfinished))

        # The window only gates new sittings: one already under way runs to its own limit.
        now = datetime.utcnow()
        if paper.opens_at and now < paper.opens_at:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "This paper is not open yet.")
        if paper.closes_at and now >= paper.closes_at:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "This paper has closed.")

        # One sitting per paper. A second one needs an admin's approval, which is
        # used up by starting it.
        already = None if paper.practice else db.query(ExamAttempt).filter(
            ExamAttempt.student_user_id == student.id, ExamAttempt.paper_id == paper.id
        ).first()
        if already is not None:
            approval = db.query(RetakeApproval).filter(
                RetakeApproval.student_user_id == student.id, RetakeApproval.paper_id == paper.id
            ).first()
            if approval is None:
                raise HTTPException(
                    status.HTTP_403_FORBIDDEN,
                    "You have already attempted this paper. Ask your teacher to approve another attempt.",
                )
            db.delete(approval)

        attempt = ExamAttempt(
            student_user_id=student.id,
            paper_id=paper.id,
            paper_title=paper.title,
            subject_id=paper.subject_id,
            question_count=len(paper.questions),
            time_limit_seconds=paper.time_limit_minutes * 60 if paper.time_limit_minutes else None,
            practice=bool(paper.practice),
        )
        db.add(attempt)
        db.commit()
        db.refresh(attempt)
    return AttemptOut(attemptId=attempt.id, questionCount=attempt.question_count,
                      questions=student_questions(paper), secondsLeft=_seconds_left(attempt))


@router.post("/{attempt_id}/questions/{question_index}/grade", response_model=GradeResult)
def grade_question(
    attempt_id: str,
    question_index: int,
    payload: AttemptGradeRequest,
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
):
    attempt = _own_attempt(db, attempt_id, student)
    if _done(attempt):
        raise HTTPException(status.HTTP_409_CONFLICT, "This attempt is already finished")
    if _expired(attempt):
        # 410, not 409: the page reads 409 as "already answered" and moves on.
        raise HTTPException(status.HTTP_410_GONE, TIME_UP)
    if question_index < 0 or question_index >= attempt.question_count:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Question index out of range")
    if any(a.question_index == question_index for a in attempt.answers):
        raise HTTPException(status.HTTP_409_CONFLICT, "This question has already been answered")

    paper = db.get(TestPaper, attempt.paper_id)
    if paper is None or question_index >= len(paper.questions):
        raise HTTPException(status.HTTP_409_CONFLICT, "This paper is no longer available")

    # Copy out everything needed from the ORM objects: ratelimit.hit commits,
    # which expires them, and the connection should go back to the pool while
    # the slow LLM call runs instead of being held for its whole duration.
    question = {**paper.questions[question_index], "language": paper.language or "en"}
    attempt_pk = attempt.id

    # Whether there is time for a follow-up on this question and all those still to come.
    after_this = attempt.question_count - len(attempt.answers) - 1
    time_for_follow_up = _seconds_left(attempt) >= (after_this + 1) * FOLLOW_UP_SECONDS

    graded, grader = _grade(db, student, question, payload.transcript)
    follow_up = None
    if graded["status"] == "partially_correct" and payload.transcript.strip() and time_for_follow_up:
        follow_up = safe_follow_up(question, payload.transcript, graded.get("followUp", ""))

    db.add(AttemptAnswer(
        attempt_id=attempt_pk,
        question_index=question_index,
        status=graded["status"],
        score=graded["score"],
        max_score=graded["maxScore"],
        topic_tag=graded["topicTag"],
        retry_count=payload.retryCount,
        question_text=question.get("text"),
        transcript=payload.transcript,
        feedback=graded["feedback"],
        grader=grader,
        confidence=graded["confidence"],
        stt_confidence=payload.sttConfidence,
        follow_up_question=follow_up,
    ))
    try:
        db.commit()
    except IntegrityError:
        # Two simultaneous requests for the same question: the unique
        # constraint let exactly one through.
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "This question has already been answered")
    return GradeResult(**{**graded, "followUp": follow_up})


def _grade(db: Session, student: User, question: dict, transcript: str,
           follow_up_question: str = "", follow_up_answer: str = "") -> tuple[dict, str]:
    """Grades one answer (or a first answer plus its follow-up) and says which
    grader did it. Shared so both kinds count against the same limits."""
    using_llm = bool(settings.gemini_api_key)
    if using_llm and not _llm_slots.acquire(blocking=False):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "NOAH is busy grading other answers. Try again in a few seconds.",
            headers={"Retry-After": "5"},
        )
    try:
        # Only calls that would actually reach the grader count.
        ratelimit.hit(db, f"grade:{student.id}", *GRADE_LIMIT)

        # The rubric is read server-side from the DB — never trust a client-supplied one.
        # With Gemini configured, a failure is retried once and then recorded as
        # "fallback" so a teacher can see which answers got the weaker grader.
        # (An empty answer skips the LLM by design and is not a failure.)
        llm_expected = using_llm and bool(transcript.strip())
        graded = evaluate_answer_llm(question, transcript, follow_up_question, follow_up_answer)
        if graded is None and llm_expected:
            graded = evaluate_answer_llm(question, transcript, follow_up_question, follow_up_answer)
        grader = "llm" if graded else "fallback" if llm_expected else "keyword"
        # The keyword grader sees only the student's own words, never NOAH's follow-up question.
        graded = graded or evaluate_answer(question, f"{transcript} {follow_up_answer}".strip())
    finally:
        if using_llm:
            _llm_slots.release()
    return graded, grader


@router.post("/{attempt_id}/questions/{question_index}/follow-up", response_model=GradeResult)
def answer_follow_up(
    attempt_id: str,
    question_index: int,
    payload: FollowUpRequest,
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
):
    """The student's reply to the one follow-up NOAH offered for a question.
    The first answer and the reply are graded together; the grade only rises."""
    attempt = _own_attempt(db, attempt_id, student)
    if _done(attempt):
        raise HTTPException(status.HTTP_409_CONFLICT, "This attempt is already finished")
    if _expired(attempt):
        raise HTTPException(status.HTTP_410_GONE, TIME_UP)
    answer = next((a for a in attempt.answers if a.question_index == question_index), None)
    # Only a follow-up the server itself offered, and only once: otherwise this
    # would be a free regrade of any question.
    if answer is None or not answer.follow_up_question:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No follow-up was asked for this question")
    if answer.follow_up_transcript is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This follow-up has already been answered")
    paper = db.get(TestPaper, attempt.paper_id)
    if paper is None or question_index >= len(paper.questions):
        raise HTTPException(status.HTTP_409_CONFLICT, "This paper is no longer available")

    question = {**paper.questions[question_index], "language": paper.language or "en"}
    first, asked, answer_id = answer.transcript or "", answer.follow_up_question, answer.id
    reply = payload.transcript.strip()
    graded = grader = None
    if reply:
        graded, grader = _grade(db, student, question, first, asked, reply)

    answer = db.get(AttemptAnswer, answer_id)  # reloaded: _grade commits, which expires it
    db.refresh(answer, with_for_update=True)  # two simultaneous replies: one wins
    if answer.follow_up_transcript is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This follow-up has already been answered")
    answer.follow_up_transcript = reply
    raised = bool(graded) and graded["score"] > answer.score
    if raised:
        answer.score_before_follow_up = answer.score
        answer.status, answer.score, answer.feedback = graded["status"], graded["score"], graded["feedback"]
        answer.grader, answer.confidence = grader, graded["confidence"]
    db.commit()
    feedback = answer.feedback if raised else say(question, "stands")
    return GradeResult(status=answer.status, score=answer.score, maxScore=answer.max_score,
                       confidence=answer.confidence or 0, topicTag=answer.topic_tag, feedback=feedback)


@router.post("/{attempt_id}/finish", response_model=ResultOut)
def finish_attempt(attempt_id: str, db: Session = Depends(get_db), student: User = Depends(require_student)):
    attempt = _own_attempt(db, attempt_id, student)
    # Lock the row so two simultaneous finishes can't both pass the check below
    # (Postgres; SQLite ignores the lock and is single-process anyway).
    db.refresh(attempt, with_for_update=True)

    # Idempotent: a retried request gets the same result back, never a second row.
    if attempt.result_id:
        return to_out(db.get(Result, attempt.result_id))

    if len(attempt.answers) < attempt.question_count:
        if not _expired(attempt):
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Answer every question before finishing")
        # Time is up: whatever was never answered scores zero, so a sitting
        # that was left open can still be closed but never keeps accepting answers.
        paper = db.get(TestPaper, attempt.paper_id)
        done = {a.question_index for a in attempt.answers}
        for i in range(attempt.question_count):
            if i in done:
                continue
            q = paper.questions[i] if paper and i < len(paper.questions) else {}
            db.add(AttemptAnswer(
                attempt_id=attempt.id, question_index=i, status="incorrect", score=0,
                max_score=q.get("points") or 10, topic_tag=q.get("topicTag") or "General Knowledge",
                question_text=q.get("text"), transcript="", feedback="Time ran out before this question was answered.",
                grader="timeout",
            ))
        db.flush()
        db.expire(attempt, ["answers"])
    answers = attempt.answers

    # How well the browser's speech recogniser understood the spoken answers.
    # Client-reported and it only colours this note; it never touches a score.
    # It measures recognition, not pronunciation: a low value means the
    # transcript the grader saw may not be what the student said.
    spoken = [a.stt_confidence for a in answers if a.stt_confidence is not None]
    if not spoken:
        note = "No spoken answers were measured (typed, or the browser gave no recognition scores)."
    else:
        avg = round(100 * sum(spoken) / len(spoken))
        if avg < 60:
            note = f"FLAGGED: Speech recognised poorly (average {avg}%). Transcripts may not match what was said; review the answers."
        elif avg < 80:
            note = f"Speech recognised moderately (average {avg}%). Some transcripts may be inaccurate."
        else:
            note = f"Speech recognised clearly (average {avg}%)."

    result = Result(
        student_user_id=student.id,
        student_id=student.student_id,
        student_name=student.student_name,
        grade_level=student.grade_level,
        subject_id=attempt.subject_id,
        test_title=attempt.paper_title,
        date=datetime.utcnow().strftime("%Y-%m-%d %H:%M"),
        max_score=100,
        pronunciation_note=note,
        **summarize(answers),
    )
    if attempt.practice:
        # Shown to the student, never stored: no Result row, so practice stays
        # out of results, exports, analytics and the paper lock.
        attempt.finished_at = attempt.finished_at or datetime.utcnow()
        db.commit()
        result.id, result.created_at = attempt.id, attempt.finished_at
        return to_out(result).model_copy(update={"practice": True})
    db.add(result)
    db.flush()
    attempt.result_id = result.id
    db.commit()
    db.refresh(result)
    return to_out(result)


@router.post("/{attempt_id}/events", status_code=status.HTTP_204_NO_CONTENT)
def log_event(attempt_id: str, payload: AttemptEventIn, db: Session = Depends(get_db), student: User = Depends(require_student)):
    """The exam page reports something a teacher may want to know about."""
    attempt = _own_attempt(db, attempt_id, student)
    if _done(attempt):
        return
    logged = db.query(func.count(AttemptEvent.id)).filter(AttemptEvent.attempt_id == attempt.id).scalar()
    if logged >= MAX_EVENTS_PER_ATTEMPT:
        return
    db.add(AttemptEvent(attempt_id=attempt.id, kind=payload.kind, question_index=payload.questionIndex))
    db.commit()
