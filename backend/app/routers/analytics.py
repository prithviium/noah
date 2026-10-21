from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import Principal, require_admin
from app.models import AttemptAnswer, ExamAttempt, TestPaper
from app.schemas import PaperAnalyticsOut, QuestionStat, TopicStat

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


def _percent(points: int, most: int) -> int:
    return int(points * 100 / max(most, 1) + 0.5)


@router.get("/papers/{paper_id}", response_model=PaperAnalyticsOut)
def paper_analytics(paper_id: str, db: Session = Depends(get_db), _: Principal = Depends(require_admin)):
    """How the class did on each question and topic of one paper, from finished
    sittings. Teacher-adjusted grades count; questions a student ran out of time
    on are counted separately so they don't read as wrong answers."""
    rows = (
        db.query(AttemptAnswer, ExamAttempt.paper_title)
        .join(ExamAttempt, ExamAttempt.id == AttemptAnswer.attempt_id)
        .filter(ExamAttempt.paper_id == paper_id, ExamAttempt.result_id.isnot(None))
        .all()
    )
    if not rows:
        paper = db.get(TestPaper, paper_id)
        if paper is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Paper not found")
        return PaperAnalyticsOut(paperTitle=paper.title, sittings=0, questions=[], topics=[])

    questions: dict[int, dict] = {}
    topics: dict[str, list[int]] = {}  # topic -> [points, most, answers]
    sittings, points, most = set(), 0, 0
    for a, title in rows:
        sittings.add(a.attempt_id)
        q = questions.setdefault(a.question_index, dict(
            text=a.question_text, topic=a.topic_tag, answers=0, points=0, most=0, correct=0, partial=0, incorrect=0, timed_out=0))
        if a.grader == "timeout":
            q["timed_out"] += 1
            continue
        q["answers"] += 1
        q["points"] += a.final_score
        q["most"] += a.max_score
        q[{"correct": "correct", "partially_correct": "partial"}.get(a.final_status, "incorrect")] += 1
        t = topics.setdefault(a.topic_tag, [0, 0, 0])
        t[0] += a.final_score
        t[1] += a.max_score
        t[2] += 1
        points += a.final_score
        most += a.max_score

    return PaperAnalyticsOut(
        paperTitle=rows[0][1],
        sittings=len(sittings),
        averagePercent=_percent(points, most) if most else None,
        questions=[
            QuestionStat(index=i, text=q["text"], topicTag=q["topic"], answers=q["answers"],
                         averagePercent=_percent(q["points"], q["most"]), correct=q["correct"],
                         partial=q["partial"], incorrect=q["incorrect"], timedOut=q["timed_out"])
            for i, q in sorted(questions.items())
        ],
        topics=sorted(
            (TopicStat(topicTag=name, answers=n, averagePercent=_percent(p, m)) for name, (p, m, n) in topics.items()),
            key=lambda t: t.averagePercent,
        ),
    )
