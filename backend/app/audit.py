from sqlalchemy.orm import Session

from app.deps import Principal
from app.models import AuditLog


def record(db: Session, principal: Principal, action: str, target: str) -> None:
    """Adds an entry to the session; it is saved by the caller's commit, so the
    action and its record succeed or fail together."""
    db.add(AuditLog(actor=principal.actor, action=action, target=target))
