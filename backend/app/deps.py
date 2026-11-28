import hmac
from dataclasses import dataclass

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Teacher, User
from app.security import decode_access_token, passkey_fingerprint

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class Principal:
    role: str
    user: User | None = None
    name: str = ""
    owner: bool = False  # signed in with the admin passkey
    actor: str = ""  # who the audit log names



def get_current_principal(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Principal:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    payload = decode_access_token(creds.credentials)
    if payload is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired session")

    if payload.get("role") == "admin":
        if not hmac.compare_digest(str(payload.get("pk", "")), passkey_fingerprint()):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired session")
        if payload.get("sub") == "admin":
            return Principal(role="admin", name="Institute Admin", owner=True, actor="owner")
        if str(payload.get("sub", "")).startswith("cognify:"):  # a Cognify site admin: owner rights, named in the log
            return Principal(role="admin", name="Institute Admin", owner=True, actor=payload.get("act") or payload["sub"])
        teacher = db.get(Teacher, payload.get("sub"))
        if teacher is None:  # removed since they signed in
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired session")
        return Principal(role="admin", name=teacher.name, actor=teacher.email)

    user = db.get(User, payload.get("sub"))
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User not found")
    return Principal(role="student", user=user)


def require_admin(principal: Principal = Depends(get_current_principal)) -> Principal:
    if principal.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin access required")
    return principal


def require_owner(principal: Principal = Depends(require_admin)) -> Principal:
    if not principal.owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the owner can do this")
    return principal


def require_student(principal: Principal = Depends(get_current_principal)) -> User:
    if principal.role != "student" or principal.user is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Student access required")
    return principal.user
