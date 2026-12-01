import hashlib
import hmac
from datetime import timedelta

from app.models import utcnow

import jwt
from passlib.context import CryptContext

from app.config import settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


# A real bcrypt hash of a throwaway string. Login verifies against it when the
# email is unknown, so timing doesn't reveal which emails exist. Precomputed:
# hashing at import cost a bcrypt round (a few hundred ms) on every cold start.
DUMMY_HASH = "$2b$12$kZvGr6CEqSWwYCc1wINMN.RoZCPJAJ7NRBnpaecDEVETXyIzFMTjK"


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    return pwd_context.verify(password, hashed)


def passkey_fingerprint() -> str:
    """Identifies the current admin passkey without revealing it. Stored in
    admin tokens, so changing ADMIN_PASSKEY signs every admin session out."""
    return hmac.new(settings.jwt_secret.encode(), b"admin-passkey:" + settings.admin_passkey.encode(), hashlib.sha256).hexdigest()[:16]


def create_access_token(subject: str, role: str, actor: str = "") -> str:
    minutes = settings.admin_expire_minutes if role == "admin" else settings.jwt_expire_minutes
    expire = utcnow() + timedelta(minutes=minutes)
    payload = {"sub": subject, "role": role, "exp": expire}
    if actor:
        payload["act"] = actor  # who the audit log names
    if role == "admin":
        payload["pk"] = passkey_fingerprint()
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        return None
