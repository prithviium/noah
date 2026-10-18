import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.deps import get_current_principal, Principal
from app.models import User
from app import ratelimit
from app.schemas import AdminLoginRequest, LoginRequest, StudentSignupRequest, TokenResponse, UserOut
from app.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

# Limits (events per window, in seconds). Failure limits only count wrong
# credentials, so a legitimate user is never throttled by logging in normally.
LOGIN_IP_LIMIT = (30, 10 * 60)         # every login attempt from one address
LOGIN_FAIL_LIMIT = (10, 15 * 60)       # wrong passwords against one email
SIGNUP_IP_LIMIT = (10, 60 * 60)        # accounts created from one address
ADMIN_FAIL_IP_LIMIT = (5, 15 * 60)     # wrong passkeys from one address
ADMIN_FAIL_ALL_LIMIT = (300, 60 * 60)   # wrong passkeys from anywhere: the
                                       # passkey is one shared secret, so a
                                       # spread-out guesser is capped too


_DUMMY_HASH = hash_password("not-a-real-password")


def _student_user_out(user: User) -> UserOut:
    return UserOut(
        role="student",
        email=user.email,
        studentName=user.student_name,
        studentId=user.student_id,
        gradeLevel=user.grade_level,
    )


@router.post("/signup", response_model=TokenResponse)
def signup(payload: StudentSignupRequest, request: Request, db: Session = Depends(get_db)):
    ratelimit.hit(db, f"signup:ip:{ratelimit.client_ip(request)}", *SIGNUP_IP_LIMIT)
    if db.query(User).filter(func.lower(User.email) == payload.email).first():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "An account with this email already exists")
    user = User(
        email=payload.email,
        hashed_password=hash_password(payload.password),
        student_name=payload.student_name,
        student_id=payload.student_id,
        grade_level=payload.grade_level,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, "student")
    return TokenResponse(token=token, user=_student_user_out(user))


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    email_key = f"login:fail:{payload.email}"
    ratelimit.hit(db, f"login:ip:{ratelimit.client_ip(request)}", *LOGIN_IP_LIMIT)
    ratelimit.check(db, email_key, *LOGIN_FAIL_LIMIT)

    user = db.query(User).filter(func.lower(User.email) == payload.email).first()
    # Unknown emails still run a bcrypt check so response time doesn't reveal
    # whether the account exists.
    valid = verify_password(payload.password, user.hashed_password if user else _DUMMY_HASH)
    if not user or not valid:
        ratelimit.record(db, email_key)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    # A correct login wipes earlier typos so they don't count against the next one.
    ratelimit.clear(db, email_key)
    token = create_access_token(user.id, "student")
    return TokenResponse(token=token, user=_student_user_out(user))


@router.post("/admin-login", response_model=TokenResponse)
def admin_login(payload: AdminLoginRequest, request: Request, db: Session = Depends(get_db)):
    ip_key = f"admin:fail:ip:{ratelimit.client_ip(request)}"
    ratelimit.check(db, ip_key, *ADMIN_FAIL_IP_LIMIT)
    ratelimit.check(db, "admin:fail:all", *ADMIN_FAIL_ALL_LIMIT)

    # Constant-time comparison, so response timing can't reveal how much of a
    # guess was right.
    if not secrets.compare_digest(payload.passkey.encode(), settings.admin_passkey.encode()):
        ratelimit.record(db, ip_key)
        ratelimit.record(db, "admin:fail:all")
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid admin passkey")
    token = create_access_token("admin", "admin")
    return TokenResponse(token=token, user=UserOut(role="admin", adminName="Institute Admin"))


@router.get("/me", response_model=UserOut)
def me(principal: Principal = Depends(get_current_principal)):
    if principal.role == "admin":
        return UserOut(role="admin", adminName="Institute Admin")
    return _student_user_out(principal.user)
