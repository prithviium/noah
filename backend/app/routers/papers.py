from sqlalchemy.exc import IntegrityError
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app import audit
from app.database import get_db
from app.deps import get_current_principal, require_admin, Principal
from app.models import ExamAttempt, TestPaper, User
from app.schemas import PaperCreate, PaperOut

router = APIRouter(prefix="/api/papers", tags=["papers"])

# Fields a student's own browser is allowed to see, and only once a sitting has
# started (attempts.py sends them). acceptedAnswers/keywords are the answer key
# and never leave the server: grading happens there.
STUDENT_SAFE_QUESTION_FIELDS = ("text", "points", "topicTag")


def student_questions(p: TestPaper) -> list[dict]:
    return [{k: q.get(k) for k in STUDENT_SAFE_QUESTION_FIELDS} for q in p.questions]


def _to_out(p: TestPaper, *, include_rubric: bool) -> PaperOut:
    # Students get no questions here: reading them before starting would let
    # them prepare answers. The count is enough for the portal.
    return PaperOut(
        id=p.id,
        subjectId=p.subject_id,
        title=p.title,
        gradeLevel=p.grade_level,
        active=p.active,
        durationMinutes=p.duration_minutes,
        timeLimitMinutes=p.time_limit_minutes,
        practice=bool(p.practice),
        language=p.language or "en",
        opensAt=_iso(p.opens_at),
        closesAt=_iso(p.closes_at),
        questions=p.questions if include_rubric else [],
        questionCount=len(p.questions),
    )


def _iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ") if dt else None


def _student_can_see(paper: TestPaper, user: User) -> bool:
    """Active papers for the student's own class (or open to all classes). The
    class comes from their account, never from a request parameter."""
    return bool(paper.active) and (
        paper.grade_level == "All Grades" or paper.grade_level.lower() == user.grade_level.lower()
    )


@router.get("", response_model=list[PaperOut])
def list_papers(
    grade_level: str | None = Query(None),
    db: Session = Depends(get_db),
    principal: Principal = Depends(get_current_principal),
):
    is_admin = principal.role == "admin"
    query = db.query(TestPaper)
    if is_admin:
        papers = query.order_by(TestPaper.created_at.desc()).all()
    else:
        # grade_level is accepted for compatibility but ignored: a student only
        # ever sees papers for the class on their own account.
        papers = [p for p in query.filter(TestPaper.active.is_(True)).all() if _student_can_see(p, principal.user)]
    return [_to_out(p, include_rubric=is_admin) for p in papers]


@router.get("/{paper_id}", response_model=PaperOut)
def get_paper(paper_id: str, db: Session = Depends(get_db), principal: Principal = Depends(get_current_principal)):
    paper = db.get(TestPaper, paper_id)
    if not paper:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Paper not found")
    is_admin = principal.role == "admin"
    if not is_admin and not _student_can_see(paper, principal.user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Paper not found")
    return _to_out(paper, include_rubric=is_admin)


@router.post("", response_model=PaperOut)
def create_paper(payload: PaperCreate, db: Session = Depends(get_db), _: Principal = Depends(require_admin)):
    paper = TestPaper(
        id=payload.id,
        subject_id=payload.subjectId,
        title=payload.title,
        grade_level=payload.gradeLevel,
        active=payload.active,
        duration_minutes=payload.durationMinutes,
        time_limit_minutes=payload.timeLimitMinutes,
        practice=payload.practice,
        language=None if payload.language == "en" else payload.language,
        opens_at=payload.opensAt,
        closes_at=payload.closesAt,
        questions=[q.model_dump() for q in payload.questions],
    )
    db.add(paper)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "A paper with this id already exists")
    db.refresh(paper)
    return _to_out(paper, include_rubric=True)


@router.delete("/{paper_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_paper(paper_id: str, db: Session = Depends(get_db), admin: Principal = Depends(require_admin)):
    paper = db.get(TestPaper, paper_id)
    if not paper:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Paper not found")
    # Sittings still in progress can't be graded without the paper; drop them so
    # those students aren't left with an attempt that can never finish.
    for a in db.query(ExamAttempt).filter(ExamAttempt.paper_id == paper_id, ExamAttempt.result_id.is_(None)):
        db.delete(a)
    audit.record(db, admin, "deleted a paper", f"{paper.title} ({paper.grade_level})")
    db.delete(paper)
    db.commit()

