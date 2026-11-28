import os

from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import settings

# Heroku-style postgres:// URLs are not accepted by SQLAlchemy 2.
url = settings.database_url.replace("postgres://", "postgresql://", 1) if settings.database_url.startswith("postgres://") else settings.database_url
connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
# pool_pre_ping: on serverless (Vercel), function containers can freeze/thaw,
# which leaves stale Postgres connections in the pool; pool_pre_ping (non-Vercel)
# checks a connection is alive before reusing it.
# On Vercel every warm instance would otherwise hold up to 15 pooled connections,
# and a few instances exhaust Supabase's small pooler limit ("max clients
# reached"). NullPool opens a connection per request and closes it right after.
pool_args = {"poolclass": NullPool} if os.environ.get("VERCEL") else {"pool_pre_ping": True}
engine = create_engine(url, connect_args=connect_args, **pool_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
