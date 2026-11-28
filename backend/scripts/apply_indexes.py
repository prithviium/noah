"""One-off: add the unique indexes to a database created before they existed.

create_all (run at startup) builds new tables with these indexes but never
alters an existing table. Run once per such database:

    backend/venv/bin/python backend/scripts/apply_indexes.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text  # noqa: E402

from app.database import engine  # noqa: E402

for stmt in (
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower ON users (lower(email))",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_class_student_id ON users (grade_level, lower(student_id))",
):
    try:
        with engine.begin() as conn:
            conn.execute(text(stmt))
        print("ok:", stmt)
    except Exception as err:
        print("failed:", stmt, "-", err)  # duplicate rows, a bad DATABASE_URL, ...
