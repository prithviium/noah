import os
import sys
import tempfile
from pathlib import Path

# Must be set before the app is imported: settings are read at import time.
_db = Path(tempfile.mkdtemp()) / "test.db"
os.environ.update(
    JWT_SECRET="t" * 40, ADMIN_PASSKEY="a" * 20, DATABASE_URL=f"sqlite:///{_db}", GEMINI_API_KEY="", STUDENT_SIGNUP_CODE=""
)
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
