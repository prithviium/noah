from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app import audit
from app.database import get_db
from app.deps import Principal, require_admin
from app.models import ExamAttempt, RetakeApproval, User
from app.schemas import PaperAttemptOut

router = APIRouter(prefix="/api/retakes", tags=["retakes"])


def _student(db: Session, user_id: str) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found")
    return user


@router.get("/{user_id}", response_model=list[PaperAttemptOut])
def student_attempts(user_id: str, db: Session = Depends(get_db), _: Principal = Depends(require_admin)):
    """The papers this student has sat, and whether another attempt is approved."""
    _student(db, user_id)
    papers: dict[str, PaperAttemptOut] = {}
    for a in db.query(ExamAttempt).filter(ExamAttempt.student_user_id == user_id).order_by(ExamAttempt.created_at):
        entry = papers.setdefault(a.paper_id, PaperAttemptOut(paperId=a.paper_id, paperTitle=a.paper_title, attempts=0, approved=False,
                                                              practice=bool(a.practice)))
        entry.attempts += 1
        entry.paperTitle = a.paper_title
    approved = {r.paper_id for r in db.query(RetakeApproval).filter(RetakeApproval.student_user_id == user_id)}
    for pid in approved:
        if pid in papers:
            papers[pid].approved = True
    return list(papers.values())


@router.post("/{user_id}/{paper_id}", status_code=status.HTTP_204_NO_CONTENT)
def approve_retake(user_id: str, paper_id: str, db: Session = Depends(get_db), admin: Principal = Depends(require_admin)):
    student = _student(db, user_id)
    sat = db.query(ExamAttempt).filter(ExamAttempt.student_user_id == user_id, ExamAttempt.paper_id == paper_id).first()
    if sat is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This student has not attempted that paper")
    exists = db.query(RetakeApproval).filter(RetakeApproval.student_user_id == user_id, RetakeApproval.paper_id == paper_id).first()
    if exists is None:
        db.add(RetakeApproval(student_user_id=user_id, paper_id=paper_id))
        audit.record(db, admin, "approved a retake", f"{student.student_name} ({student.student_id}), {sat.paper_title}")
        db.commit()


@router.delete("/{user_id}/{paper_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_retake(user_id: str, paper_id: str, db: Session = Depends(get_db), admin: Principal = Depends(require_admin)):
    student = _student(db, user_id)
    removed = db.query(RetakeApproval).filter(RetakeApproval.student_user_id == user_id, RetakeApproval.paper_id == paper_id).delete()
    if removed:
        sat = db.query(ExamAttempt).filter(ExamAttempt.student_user_id == user_id, ExamAttempt.paper_id == paper_id).first()
        audit.record(db, admin, "revoked a retake", f"{student.student_name} ({student.student_id}), {sat.paper_title if sat else paper_id}")
        db.commit()
