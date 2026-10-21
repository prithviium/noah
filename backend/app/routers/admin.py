from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import audit
from app.database import get_db
from app.deps import Principal, require_admin, require_owner
from app.models import AuditLog, Teacher
from app.schemas import AuditOut, TeacherCreate, TeacherOut
from app.security import hash_password

router = APIRouter(prefix="/api", tags=["admin"])


def _out(t: Teacher) -> TeacherOut:
    return TeacherOut(id=t.id, name=t.name, email=t.email)


@router.get("/teachers", response_model=list[TeacherOut])
def list_teachers(db: Session = Depends(get_db), _: Principal = Depends(require_owner)):
    return [_out(t) for t in db.query(Teacher).order_by(Teacher.name)]


@router.post("/teachers", response_model=TeacherOut)
def add_teacher(payload: TeacherCreate, db: Session = Depends(get_db), owner: Principal = Depends(require_owner)):
    if db.query(Teacher).filter(func.lower(Teacher.email) == payload.email).first():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "A teacher with this email already exists")
    teacher = Teacher(name=payload.name, email=payload.email, hashed_password=hash_password(payload.password))
    db.add(teacher)
    audit.record(db, owner, "added teacher", f"{teacher.name} ({teacher.email})")
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "A teacher with this email already exists")
    return _out(teacher)


@router.delete("/teachers/{teacher_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_teacher(teacher_id: str, db: Session = Depends(get_db), owner: Principal = Depends(require_owner)):
    teacher = db.get(Teacher, teacher_id)
    if teacher is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Teacher not found")
    audit.record(db, owner, "removed teacher", f"{teacher.name} ({teacher.email})")
    db.delete(teacher)  # their sessions stop working at once: every request looks them up
    db.commit()


@router.get("/audit", response_model=list[AuditOut])
def recent_activity(db: Session = Depends(get_db), _: Principal = Depends(require_admin)):
    # shortcut: newest 100 only, add paging when the log is read often
    rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(100)
    return [AuditOut(actor=r.actor, action=r.action, target=r.target, at=r.created_at.strftime("%Y-%m-%dT%H:%M:%SZ")) for r in rows]
