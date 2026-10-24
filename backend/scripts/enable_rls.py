"""Apply enable_rls.sql to the Postgres database named by DATABASE_URL.

    cd backend && DATABASE_URL=postgresql://... venv/bin/python scripts/enable_rls.py

Does nothing on SQLite (it has no row level security).
"""
import os
import sys
from pathlib import Path

from sqlalchemy import create_engine, text

url = os.environ.get("DATABASE_URL", "")
if not url.startswith(("postgres://", "postgresql")):
    sys.exit("DATABASE_URL must point at Postgres.")
if url.startswith("postgres://"):
    url = "postgresql://" + url[len("postgres://"):]

statements = [s.strip() for s in (Path(__file__).with_name("enable_rls.sql")).read_text().split(";") if s.strip()]
statements = [s for s in (" ".join(l for l in st.splitlines() if not l.strip().startswith("--")).strip() for st in statements) if s]

with create_engine(url).begin() as conn:
    for stmt in statements:
        conn.execute(text(stmt))
        print("ok:", stmt)
    rows = conn.execute(text("select relname, relrowsecurity from pg_class where relname = any(:t)"), {"t": ["users", "test_papers", "results", "exam_attempts", "attempt_answers", "rate_limit_events", "retake_approvals", "attempt_events", "audit_log", "teachers"]})
    for name, on in rows:
        print(f"{name}: RLS {'on' if on else 'OFF'}")
