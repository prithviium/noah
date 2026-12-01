import logging
from pathlib import Path

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

log = logging.getLogger("noah.config")

# Values that appear in docs and examples; never acceptable as a real secret.
_PLACEHOLDERS = {"choose-a-long-random-string", "choose-an-admin-passkey", "changeme", "change-me", "secret", "password", "admin", "test"}

# Anchored to the backend/ directory so both the DB path and the .env file
# are found correctly regardless of the process's working directory when
# uvicorn is launched (it's launched with --app-dir, which does NOT chdir).
BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    database_url: str = f"sqlite:///{BACKEND_DIR / 'noah.db'}"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 7
    # The admin passkey is a shared secret with full access, so its sessions are short.
    admin_expire_minutes: int = 60 * 8

    # No defaults for secrets — these must come from backend/.env (gitignored).
    # Missing either one fails the app at startup instead of silently running
    # with a weak, publicly-visible fallback.
    jwt_secret: str
    admin_passkey: str

    # How many reverse proxies sit in front of the app on hosts other than
    # Vercel (which is detected automatically), so rate limiting can find the
    # real client IP in X-Forwarded-For. 0 = no proxy: use the socket address.
    # Leave at 0 unless you know the count — a wrong value lets clients spoof
    # their IP and sidestep per-IP limits.
    trusted_proxy_hops: int = 0

    # Optional class code. When set, signing up requires it, so only students
    # whose teacher handed out the code can create accounts. Leave empty to keep
    # signup open.
    student_signup_code: str = ""

    # Optional: if unset, grading silently falls back to the keyword-based
    # grader instead of failing the app at startup.
    # Cognify site's Supabase project (both values are public). When set, an admin
    # signed in on the Cognify site is let in without a second sign-in.
    supabase_url: str = ""
    supabase_publishable_key: str = ""

    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.6-flash"

    @model_validator(mode="after")
    def _check_secrets(self):
        # Placeholders and very short values are refused outright. Anything
        # shorter than recommended only logs a warning, so tightening this
        # can't take down a deployment whose existing secrets are merely short.
        for name, value, floor, advised in (
            ("JWT_SECRET", self.jwt_secret, 16, 32),
            ("ADMIN_PASSKEY", self.admin_passkey, 8, 12),
        ):
            if value.strip().lower() in _PLACEHOLDERS or len(value) < floor:
                raise ValueError(f"{name} is a placeholder or too short (minimum {floor} characters)")
            if len(value) < advised:
                log.warning("%s is only %d characters; use at least %d random characters", name, len(value), advised)
        if not self.gemini_api_key:
            log.warning("GEMINI_API_KEY is not set: every answer is graded by the keyword grader")
        if not self.student_signup_code:
            log.warning("STUDENT_SIGNUP_CODE is not set: anyone can sign up as any class and read that class's papers")
        return self

    # A blank line copied from .env.example (e.g. DATABASE_URL=) means "use the default", not "".
    model_config = SettingsConfigDict(env_file=str(BACKEND_DIR / ".env"), env_ignore_empty=True)


settings = Settings()
