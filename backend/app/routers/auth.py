import secrets
import uuid
from datetime import datetime

import requests

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import and_, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.deps import get_current_principal, require_student, Principal
from app.models import Teacher, User
from app import ratelimit
from app.schemas import (
    AdminLoginRequest, AuthConfig, CognifyLoginRequest, AvatarIn, LoginRequest, PasswordChange, StudentSignupRequest, TeacherLoginRequest,
    TokenResponse, UserOut,
)
from app.security import DUMMY_HASH, create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

# Limits (events per window, in seconds). Failure limits only count wrong
# credentials, so a legitimate user is never throttled by logging in normally.
# A whole class often shares one school IP, so the per-address caps are sized
# for a few classes at once; per-email limits below catch password guessing.
LOGIN_IP_LIMIT = (300, 10 * 60)        # every login attempt from one address
LOGIN_FAIL_LIMIT = (10, 15 * 60)       # wrong passwords for one email from one address
LOGIN_FAIL_EMAIL_LIMIT = (100, 60 * 60)  # wrong passwords for one email from anywhere.
                                       # Per-address counting alone lets a guesser
                                       # rotate addresses; counting per email alone
                                       # lets anyone who knows an email lock that
                                       # student out with a few requests. Both
                                       # together mean locking someone out takes
                                       # failures from many addresses.
SIGNUP_IP_LIMIT = (60, 60 * 60)        # accounts created from one address
SIGNUP_CODE_FAIL_LIMIT = (10, 15 * 60)  # wrong class codes from one address
SIGNUP_CODE_FAIL_ALL_LIMIT = (300, 60 * 60)  # wrong class codes from anywhere: one shared
                                       # code, so a spread-out guesser is capped too
ADMIN_FAIL_IP_LIMIT = (5, 15 * 60)     # wrong passkeys from one address
ADMIN_FAIL_ALL_LIMIT = (300, 60 * 60)   # wrong passkeys from anywhere: the
                                       # passkey is one shared secret, so a
                                       # spread-out guesser is capped too



def _student_user_out(user: User) -> UserOut:
    return UserOut(
        role="student",
        email=user.email,
        studentName=user.student_name,
        studentId=user.student_id,
        gradeLevel=user.grade_level,
        mustChangePassword=bool(user.must_change_password),
        avatar=user.avatar,
    )


@router.post("/signup", response_model=TokenResponse)
def signup(payload: StudentSignupRequest, request: Request, db: Session = Depends(get_db)):
    if not payload.consent:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Please accept the privacy notice to create an account")
    ip = ratelimit.client_ip(request)
    signup_key = f"signup:ip:{ip}"
    code_key = f"signup:codefail:ip:{ip}"
    ratelimit.check_many(db, [(signup_key, *SIGNUP_IP_LIMIT), (code_key, *SIGNUP_CODE_FAIL_LIMIT), ("signup:codefail:all", *SIGNUP_CODE_FAIL_ALL_LIMIT)])
    if settings.student_signup_code and not secrets.compare_digest(
        payload.signup_code.strip().encode(), settings.student_signup_code.encode()
    ):
        ratelimit.record_many(db, [code_key, "signup:codefail:all"])
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Enter the class code your teacher gave you")
    # One query for both duplicate checks (each query is a round trip to the database).
    clash = db.query(User.email, User.student_id).filter(or_(
        func.lower(User.email) == payload.email,
        and_(User.grade_level == payload.grade_level, func.lower(User.student_id) == payload.student_id.lower()),
    )).all()
    if any(email.lower() == payload.email for email, _ in clash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "An account with this email already exists")
    if clash:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "That student ID is already registered for this class. Ask your teacher if this is a mistake.",
        )
    user = User(
        email=payload.email,
        hashed_password=hash_password(payload.password),
        student_name=payload.student_name,
        student_id=payload.student_id,
        grade_level=payload.grade_level,
        consent_at=datetime.utcnow(),
    )
    db.add(user)
    # Counted in the same commit as the new account.
    db.add(ratelimit.RateLimitEvent(key=signup_key))
    try:
        db.flush()
        out = _student_user_out(user)
        token = create_access_token(user.id, "student")
        db.commit()
    except IntegrityError:
        # Two simultaneous signups with the same email or student ID: the
        # unique indexes let exactly one through.
        db.rollback()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "An account with this email or student ID already exists")
    return TokenResponse(token=token, user=out)


@router.get("/config", response_model=AuthConfig)
def auth_config():
    """Lets the signup form show the class-code field only when one is required."""
    return AuthConfig(signupCodeRequired=bool(settings.student_signup_code))


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip = ratelimit.client_ip(request)
    pair_key = f"login:fail:{payload.email}:{ip}"
    email_key = f"login:fail:email:{payload.email}"
    ip_key = f"login:ip:{ip}"
    # Counted as a failure up front; a correct password takes the failure back below.
    _, _, email_event = ratelimit.reserve(db, [(ip_key, *LOGIN_IP_LIMIT), (pair_key, *LOGIN_FAIL_LIMIT), (email_key, *LOGIN_FAIL_EMAIL_LIMIT)])

    user = db.query(User).filter(func.lower(User.email) == payload.email).first()
    # Unknown emails still run a bcrypt check so response time doesn't reveal
    # whether the account exists.
    valid = verify_password(payload.password, user.hashed_password if user else DUMMY_HASH)
    if not user or not valid:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    # A correct login wipes this address's earlier typos. The all-addresses
    # count is left to age out, so an attacker can't reset it by logging in
    # to an account of their own.
    out = _student_user_out(user)
    token = create_access_token(user.id, "student")
    db.delete(email_event)
    ratelimit.clear(db, pair_key)
    return TokenResponse(token=token, user=out)


@router.post("/admin-login", response_model=TokenResponse)
def admin_login(payload: AdminLoginRequest, request: Request, db: Session = Depends(get_db)):
    ip_key = f"admin:fail:ip:{ratelimit.client_ip(request)}"
    ratelimit.check_many(db, [(ip_key, *ADMIN_FAIL_IP_LIMIT), ("admin:fail:all", *ADMIN_FAIL_ALL_LIMIT)])

    # Constant-time comparison, so response timing can't reveal how much of a
    # guess was right.
    if not secrets.compare_digest(payload.passkey.encode(), settings.admin_passkey.encode()):
        ratelimit.record_many(db, [ip_key, "admin:fail:all"])
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid admin passkey")
    token = create_access_token("admin", "admin")
    return TokenResponse(token=token, user=UserOut(role="admin", adminName="Institute Admin", owner=True))


@router.post("/cognify-login", response_model=TokenResponse)
def cognify_login(payload: CognifyLoginRequest, request: Request, db: Session = Depends(get_db)):
    """Lets an admin signed in on the Cognify site in, with the same access as the passkey.

    The Supabase session is verified by Supabase itself, then the user must hold
    the admin role in Cognify's user_roles table. No Cognify secret is needed.
    """
    if not (settings.supabase_url and settings.supabase_publishable_key):
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Cognify sign-in is not configured")
    ip_key = f"cognify:fail:ip:{ratelimit.client_ip(request)}"
    ratelimit.check_many(db, [(ip_key, *ADMIN_FAIL_IP_LIMIT)])

    base = settings.supabase_url.rstrip("/")
    headers = {"apikey": settings.supabase_publishable_key, "Authorization": f"Bearer {payload.access_token}"}
    try:
        who = requests.get(f"{base}/auth/v1/user", headers=headers, timeout=8)
        uid = str(uuid.UUID(str(who.json().get("id")))) if who.status_code == 200 else None
        email = str(who.json().get("email") or "")[:200] if uid else ""
        roles = (
            requests.get(
                f"{base}/rest/v1/user_roles",
                headers=headers,
                params={"select": "role", "user_id": f"eq.{uid}", "role": "eq.admin"},
                timeout=8,
            )
            if uid
            else None
        )
    except (requests.RequestException, ValueError):
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Could not check the Cognify sign-in")
    if roles is None or roles.status_code != 200 or not roles.json():
        ratelimit.record_many(db, [ip_key])
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not a Cognify admin")
    token = create_access_token(f"cognify:{uid}", "admin", actor=f"Cognify: {email or uid}")
    return TokenResponse(token=token, user=UserOut(role="admin", adminName="Institute Admin", owner=True))


@router.post("/teacher-login", response_model=TokenResponse)
def teacher_login(payload: TeacherLoginRequest, request: Request, db: Session = Depends(get_db)):
    ip = ratelimit.client_ip(request)
    pair_key = f"teacher:fail:{payload.email}:{ip}"
    email_key = f"teacher:fail:email:{payload.email}"  # caps guessers who rotate addresses, as student login does
    ip_key = f"teacher:ip:{ip}"
    # Counted as a failure up front; a correct password takes the failure back below.
    _, _, email_event = ratelimit.reserve(db, [(ip_key, *LOGIN_IP_LIMIT), (pair_key, *LOGIN_FAIL_LIMIT), (email_key, *LOGIN_FAIL_EMAIL_LIMIT)])

    teacher = db.query(Teacher).filter(func.lower(Teacher.email) == payload.email).first()
    valid = verify_password(payload.password, teacher.hashed_password if teacher else DUMMY_HASH)
    if not teacher or not valid:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    db.delete(email_event)
    ratelimit.clear(db, pair_key)
    return TokenResponse(token=create_access_token(teacher.id, "admin"), user=UserOut(role="admin", adminName=teacher.name))


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(payload: PasswordChange, db: Session = Depends(get_db), student: User = Depends(require_student)):
    key = f"pwchange:fail:{student.id}"
    ratelimit.check(db, key, 5, 15 * 60)
    if not verify_password(payload.current, student.hashed_password):
        ratelimit.record(db, key)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your current password is not right")
    if len(payload.new.encode()) > 72:  # bcrypt would silently drop the rest
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Password is too long")
    student.hashed_password = hash_password(payload.new)
    student.must_change_password = False
    db.commit()


@router.put("/avatar", response_model=UserOut)
def set_avatar(payload: AvatarIn, db: Session = Depends(get_db), student: User = Depends(require_student)):
    student.avatar = payload.avatar
    db.commit()
    return _student_user_out(student)


@router.get("/me", response_model=UserOut)
def me(principal: Principal = Depends(get_current_principal)):
    if principal.role == "admin":
        return UserOut(role="admin", adminName=principal.name, owner=principal.owner)
    return _student_user_out(principal.user)
