import csv
import io
import secrets
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app import audit
from app.database import get_db
from app.deps import get_current_principal, require_admin, require_student, Principal
from app.models import AttemptAnswer, AttemptEvent, ExamAttempt, Result, RetakeApproval, User
from app.schemas import AnswerOverride, AnswerReviewOut, AttemptEventOut, ResultOut, ResultsTotal, StudentOut, TemporaryPasswordOut
from app.security import hash_password

router = APIRouter(prefix="/api/results", tags=["results"])

PASS_MARK = 60
# shortcut: the dashboard loads this many newest results; /total tells it when
# there are more and the CSV export has them all. Page by class when a school outgrows it.
LIST_LIMIT = 2000

# Results are read-only over the API on purpose. The only way one comes into
# existence is routers/attempts.py finishing an attempt, which computes it from
# answers the server itself graded — a client can never submit its own score.


def summarize(answers: list[AttemptAnswer]) -> dict:
    """The Result columns that come from the graded answers. Used when an attempt
    finishes and again when a teacher adjusts a grade, so both agree."""
    total = sum(a.final_score for a in answers)
    max_total = sum(a.max_score for a in answers)
    score_pct = int(total * 100 / max(max_total, 1) + 0.5)
    correct = sum(1 for a in answers if a.final_status == "correct")
    partial = sum(1 for a in answers if a.final_status == "partially_correct")
    topics: list[str] = []
    for a in sorted(answers, key=lambda x: x.question_index):
        if a.final_status != "correct" and a.topic_tag not in topics:
            topics.append(a.topic_tag)
    return dict(
        score=score_pct,
        correct_count=correct,
        partial_count=partial,
        wrong_count=len(answers) - correct - partial,
        struggling_topics=topics,
        status="Pass" if score_pct >= PASS_MARK else "Needs Review",
    )


def to_out(r: Result, fallback_graded: bool = False, integrity_flags: int = 0) -> ResultOut:
    return ResultOut(
        id=r.id,
        studentId=r.student_id,
        studentName=r.student_name,
        gradeLevel=r.grade_level,
        subjectId=r.subject_id,
        testTitle=r.test_title,
        # ISO UTC, so each browser shows it in the viewer's own time zone.
        date=r.created_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
        score=r.score,
        maxScore=r.max_score,
        correctCount=r.correct_count,
        partialCount=r.partial_count,
        wrongCount=r.wrong_count,
        strugglingTopics=r.struggling_topics,
        pronunciationNote=r.pronunciation_note,
        status=r.status,
        fallbackGraded=fallback_graded,
        integrityFlags=integrity_flags,
    )


@router.get("", response_model=list[ResultOut])
def list_all_results(db: Session = Depends(get_db), _: Principal = Depends(require_admin)):
    results = db.query(Result).order_by(Result.created_at.desc()).limit(LIST_LIMIT).all()
    flagged = {
        rid for (rid,) in db.query(ExamAttempt.result_id)
        .join(AttemptAnswer, AttemptAnswer.attempt_id == ExamAttempt.id)
        .filter(AttemptAnswer.grader == "fallback", ExamAttempt.result_id.isnot(None))
    }
    flags = dict(
        db.query(ExamAttempt.result_id, func.count(AttemptEvent.id))
        .join(AttemptEvent, AttemptEvent.attempt_id == ExamAttempt.id)
        .filter(ExamAttempt.result_id.isnot(None))
        .group_by(ExamAttempt.result_id)
        .all()
    )
    return [to_out(r, r.id in flagged, flags.get(r.id, 0)) for r in results]


@router.get("/total", response_model=ResultsTotal)
def results_total(db: Session = Depends(get_db), _: Principal = Depends(require_admin)):
    total = db.query(func.count(Result.id)).scalar()
    return ResultsTotal(total=total, shown=min(total, LIST_LIMIT))


def _cell(value) -> str:
    """A spreadsheet runs text that starts with = + - or @ as a formula, and
    names and notes here are typed by students; a leading quote defuses it."""
    text = str(value if value is not None else "")
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


@router.get("/export.csv")
def export_results(db: Session = Depends(get_db), _: Principal = Depends(require_admin)):
    """Every result, not just the newest shown on the dashboard.
    shortcut: built in memory, stream it if a school reaches hundreds of thousands of rows."""
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["Student ID", "Name", "Class", "Test", "Date (UTC)", "Score %", "Status",
                     "Correct", "Partial", "Wrong", "Struggling topics", "Speech recognition"])
    for r in db.query(Result).order_by(Result.created_at.desc()):
        writer.writerow([_cell(v) for v in (
            r.student_id, r.student_name, r.grade_level, r.test_title, r.created_at.strftime("%Y-%m-%d %H:%M"),
            r.score, r.status, r.correct_count, r.partial_count, r.wrong_count,
            "; ".join(r.struggling_topics or []), r.pronunciation_note)])
    return Response(
        "\ufeff" + out.getvalue(),  # BOM: without it Excel shows Hindi names and titles as garbage
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="noah-results.csv"'},
    )


@router.get("/mine", response_model=list[ResultOut])
def list_my_results(db: Session = Depends(get_db), student: User = Depends(require_student)):
    results = (
        db.query(Result)
        .filter(Result.student_user_id == student.id)
        .order_by(Result.created_at.desc())
        .all()
    )
    return [to_out(r) for r in results]



@router.get("/students", response_model=list[StudentOut])
def list_students(db: Session = Depends(get_db), _: Principal = Depends(require_admin)):
    """Every registered student (name, ID, class only), whether or not they have taken an exam."""
    users = db.query(User).order_by(User.grade_level, User.student_name).all()
    return [StudentOut(userId=u.id, studentId=u.student_id, studentName=u.student_name, gradeLevel=u.grade_level) for u in users]


def _review(a: AttemptAnswer, admin: bool) -> AnswerReviewOut:
    return AnswerReviewOut(
        questionIndex=a.question_index,
        questionText=a.question_text,
        transcript=a.transcript,
        feedback=a.feedback,
        topicTag=a.topic_tag,
        followUpQuestion=a.follow_up_question,
        followUpTranscript=a.follow_up_transcript,
        scoreBeforeFollowUp=a.score_before_follow_up,
        status=a.final_status,
        score=a.final_score,
        maxScore=a.max_score,
        originalScore=a.score if a.override_score is not None else None,
        overrideReason=a.override_reason,
        overrideBy=a.override_by,
        grader=a.grader if admin else None,
        confidence=a.confidence if admin else None,
        sttConfidence=a.stt_confidence if admin else None,
    )


def _attempt_for(db: Session, result_id: str, principal: Principal) -> ExamAttempt:
    result = db.get(Result, result_id)
    # 404 for someone else's result, so ids can't be probed.
    if result is None or (principal.role == "student" and result.student_user_id != principal.user.id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Result not found")
    attempt = db.query(ExamAttempt).filter(ExamAttempt.result_id == result_id).first()
    if attempt is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No answer record for this result")
    return attempt


@router.get("/{result_id}/answers", response_model=list[AnswerReviewOut])
def result_answers(result_id: str, db: Session = Depends(get_db), principal: Principal = Depends(get_current_principal)):
    """What was asked, what the student said, and how it was graded. A student
    sees their own; the grader and its confidence are for teachers."""
    attempt = _attempt_for(db, result_id, principal)
    return [_review(a, principal.role == "admin") for a in sorted(attempt.answers, key=lambda x: x.question_index)]


@router.get("/{result_id}/events", response_model=list[AttemptEventOut])
def result_events(result_id: str, db: Session = Depends(get_db), principal: Principal = Depends(require_admin)):
    """What the exam page flagged during the sitting: flags to weigh, not proof."""
    attempt = _attempt_for(db, result_id, principal)
    return [
        AttemptEventOut(kind=e.kind, questionIndex=e.question_index, at=e.created_at.strftime("%Y-%m-%dT%H:%M:%SZ"))
        for e in sorted(attempt.events, key=lambda e: e.created_at)
    ]


@router.put("/{result_id}/answers/{question_index}", response_model=ResultOut)
def adjust_answer(
    result_id: str,
    question_index: int,
    payload: AnswerOverride,
    db: Session = Depends(get_db),
    principal: Principal = Depends(require_admin),
):
    """A teacher's correction to one grade. The result is recomputed from the answers."""
    attempt = _attempt_for(db, result_id, principal)
    answer = next((a for a in attempt.answers if a.question_index == question_index), None)
    if answer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Answer not found")
    if payload.score > answer.max_score:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Score cannot be more than {answer.max_score}")
    answer.override_score = payload.score
    answer.override_reason = payload.reason.strip()
    answer.override_at = datetime.utcnow()
    answer.override_by = principal.actor
    audit.record(db, principal, "adjusted a grade", f"{attempt.paper_title}, question {question_index + 1}, to {payload.score}/{answer.max_score}: {answer.override_reason}")
    result = db.get(Result, result_id)
    for key, value in summarize(attempt.answers).items():
        setattr(result, key, value)
    db.commit()
    db.refresh(result)
    return to_out(result)


@router.delete("/students/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_student(user_id: str, db: Session = Depends(get_db), admin: Principal = Depends(require_admin)):
    """Erases a student and everything held about them: account, results,
    every graded answer with its transcript, the integrity log and retake approvals."""
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found")
    # Attempts have no relationship from User, and deleting through the ORM
    # (not a bulk query) is what cascades to their answers and events.
    for attempt in db.query(ExamAttempt).filter(ExamAttempt.student_user_id == user_id):
        db.delete(attempt)
    db.query(RetakeApproval).filter(RetakeApproval.student_user_id == user_id).delete()
    audit.record(db, admin, "deleted a student", f"{user.student_name} ({user.student_id}, {user.grade_level})")
    db.delete(user)  # cascades to their results
    db.commit()


@router.post("/students/{user_id}/reset-password", response_model=TemporaryPasswordOut)
def reset_student_password(user_id: str, db: Session = Depends(get_db), admin: Principal = Depends(require_admin)):
    """For a student who has forgotten their password: sets a temporary one and
    shows it once. The student is asked to choose their own at next sign-in.
    shortcut: nothing is emailed (no mail service), so the teacher passes it on;
    a session the student already has stays valid until it expires."""
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found")
    temporary = secrets.token_urlsafe(9)
    user.hashed_password = hash_password(temporary)
    user.must_change_password = True
    audit.record(db, admin, "reset a password", f"{user.student_name} ({user.student_id}, {user.grade_level})")
    db.commit()
    return TemporaryPasswordOut(temporaryPassword=temporary)
