import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from sqlalchemy import inspect, text
from sqlalchemy.exc import DBAPIError

from app.database import Base, engine
from app.routers import admin, analytics, attempts, auth, papers, results, retakes

Base.metadata.create_all(bind=engine)


def add_missing_columns():
    """create_all never alters an existing table, so a database made before a
    column existed would fail on every query. Add any nullable column the models
    have and the table lacks. shortcut: add-only, no renames or type changes;
    move to Alembic when the schema needs more than that."""
    existing = inspect(engine)
    for table in Base.metadata.sorted_tables:
        have = {c["name"] for c in existing.get_columns(table.name)}
        for col in table.columns:
            if col.name not in have and col.nullable:
                try:
                    with engine.begin() as conn:
                        conn.execute(text(f'ALTER TABLE {table.name} ADD COLUMN {col.name} {col.type.compile(engine.dialect)}'))
                except DBAPIError:
                    # Two cold starts can race to add the same column; losing that race is fine.
                    if col.name not in {c["name"] for c in inspect(engine).get_columns(table.name)}:
                        raise


add_missing_columns()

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
app.include_router(admin.router)
app.include_router(analytics.router)
app.include_router(papers.router)
app.include_router(attempts.router)
app.include_router(results.router)
app.include_router(retakes.router)


# NOAH may be framed only by the Cognify site (frame-ancestors; X-Frame-Options is
# left off because it cannot name an allowed site). Same policy as vercel.json (which covers the statically served files).
# Scripts: no inline handlers; the one inline script (the import map) is allowed
# by hash, so editing it in index.html means updating the hash here and in
# vercel.json. styles keep 'unsafe-inline' because the UI sets style attributes.
SECURITY_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'self'; "
        "script-src 'self' 'sha256-XjDanZfcHMNHsWt8t/2t2L66q2lXdhcWukbragB2998=' 'wasm-unsafe-eval' https://cdn.jsdelivr.net/npm/motion@13.1.1/dist/motion.js https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/ https://cdn.jsdelivr.net/npm/tesseract.js@v5.1.1/dist/ https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/ https://cdn.jsdelivr.net/npm/tesseract.js-core@v5.1.1/ https://unpkg.com/three@0.160.0/build/three.module.js https://unpkg.com/three@0.160.0/examples/jsm/controls/OrbitControls.js https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/ https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/ https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/; "
        "style-src 'self' 'unsafe-inline'; "
        "font-src 'self'; "
        "img-src 'self' data: blob:; "
        "media-src 'self' blob:; "
        "connect-src 'self' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://tessdata.projectnaptha.com https://huggingface.co https://*.hf.co; "
        "worker-src 'self' blob: https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/ https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/ https://cdn.jsdelivr.net/npm/tesseract.js@v5.1.1/; "
        "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self' https://cognify-navigator.thinkitedtech.workers.dev https://cognifyinstitute.com https://www.cognifyinstitute.com http://localhost:*"
    ),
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

    @app.api_route("/apple-touch-icon.png", methods=["GET", "HEAD"], include_in_schema=False)
    def touch_icon():
        return FileResponse(ROOT_DIR / "apple-touch-icon.png")

    app.mount("/js", StaticFiles(directory=str(ROOT_DIR / "js")), name="js")
    app.mount("/fonts", StaticFiles(directory=str(ROOT_DIR / "fonts")), name="fonts")
