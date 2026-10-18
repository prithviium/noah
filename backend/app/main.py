import logging
import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.database import Base, engine
from app.routers import attempts, auth, papers, results, retakes

Base.metadata.create_all(bind=engine)

# create_all never alters a table that already exists, so databases created
# before these constraints existed get the unique indexes added here. Safe to
# run on every start; if old rows already break a rule the index is skipped and
# a warning says so (the signup checks still apply in code).
_log = logging.getLogger("noah.startup")
for _stmt in (
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower ON users (lower(email))",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_class_student_id ON users (grade_level, lower(student_id))",
):
    try:
        with engine.begin() as _conn:
            _conn.execute(text(_stmt))
    except Exception as _err:
        _log.warning("Could not apply %r (duplicate rows?): %s", _stmt, _err.__class__.__name__)

# The interactive docs and schema are for development; keep them off a public
# deployment (set ENABLE_DOCS=1 locally to get them back).
_docs = bool(os.environ.get("ENABLE_DOCS"))
app = FastAPI(
    title="Cognify NOAH API",
    docs_url="/docs" if _docs else None,
    redoc_url=None,
    openapi_url="/openapi.json" if _docs else None,
)

app.include_router(auth.router)
app.include_router(papers.router)
app.include_router(attempts.router)
app.include_router(results.router)
app.include_router(retakes.router)


# Same policy as vercel.json (which covers the statically served files).
# Scripts: no inline handlers; the one inline script (the import map) is allowed
# by hash, so editing it in index.html means updating the hash here and in
# vercel.json. styles keep 'unsafe-inline' because the UI sets style attributes.
SECURITY_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'self'; "
        "script-src 'self' 'sha256-XjDanZfcHMNHsWt8t/2t2L66q2lXdhcWukbragB2998=' 'wasm-unsafe-eval' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com; "
        "img-src 'self' data: blob:; "
        "media-src 'self' blob:; "
        "connect-src 'self' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://tessdata.projectnaptha.com; "
        "worker-src 'self' blob: https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; "
        "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    ),
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "Permissions-Policy": "camera=(), geolocation=(), microphone=(self)",
}


@app.middleware("http")
async def add_headers(request, call_next):
    response = await call_next(request)
    for name, value in SECURITY_HEADERS.items():
        response.headers[name] = value
    # StaticFiles sends ETag/Last-Modified but no Cache-Control, so browsers
    # heuristically cache index.html/js and keep serving stale copies after an
    # edit. no-cache makes them revalidate every time (a cheap 304).
    if request.url.path.startswith("/api"):
        # Responses hold student names, scores and tokens: never store them in
        # a browser or proxy cache.
        response.headers["Cache-Control"] = "no-store"
    else:
        response.headers["Cache-Control"] = "no-cache"
    return response


@app.get("/api/health")
def health():
    return {"status": "ok"}


# Serve only the files the page loads. The repo root also holds backend/.env,
# the SQLite database, the Python source and .git, so it must never be mounted
# wholesale. On Vercel these files are served by the platform and index.html
# is not in the function bundle, so this block is skipped.
ROOT_DIR = Path(__file__).resolve().parent.parent.parent
if ROOT_DIR.joinpath("index.html").exists():

    @app.api_route("/", methods=["GET", "HEAD"], include_in_schema=False)
    def index():
        return FileResponse(ROOT_DIR / "index.html")

    @app.api_route("/tailwind.css", methods=["GET", "HEAD"], include_in_schema=False)
    def stylesheet():
        return FileResponse(ROOT_DIR / "tailwind.css")

    app.mount("/js", StaticFiles(directory=str(ROOT_DIR / "js")), name="js")
