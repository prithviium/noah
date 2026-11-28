"""Database-backed rate limiting.

Counts events per key inside a sliding window. State lives in the
rate_limit_events table (not process memory) so it holds on serverless hosts
where every request may land on a different instance.

The check-then-record steps are separate queries, so a burst of simultaneous
requests can overshoot a limit by a handful. That is fine for brute-force and
cost protection; this is not a billing-grade counter.
"""
import os
import random
from datetime import datetime, timedelta

from fastapi import HTTPException, Request, status
from sqlalchemy import and_, delete, func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import RateLimitEvent

# Rows older than this are useless to every limit below (the longest window
# is one hour) and are swept out occasionally as new events are written.
_KEEP = timedelta(hours=2)


def client_ip(request: Request) -> str:
    """Best-effort real client address, trusting forwarded headers only where
    the deployment guarantees a proxy set them (anything else is spoofable)."""
    peer = request.client.host if request.client else "unknown"
    headers = request.headers

    if os.environ.get("VERCEL"):
        # Vercel's edge overwrites these with the connecting client's address.
        real = headers.get("x-real-ip")
        if real:
            return real.strip()
        forwarded = headers.get("x-forwarded-for", "")
        if forwarded:
            return forwarded.split(",")[0].strip()
        return peer

    hops = settings.trusted_proxy_hops
    if hops > 0:
        parts = [p.strip() for p in headers.get("x-forwarded-for", "").split(",") if p.strip()]
        # Each trusted proxy appends the address it saw, so the Nth entry from
        # the right is the client as seen by our outermost trusted proxy.
        if len(parts) >= hops:
            return parts[-hops]
    return peer


def _window_start(window_seconds: int) -> datetime:
    return datetime.utcnow() - timedelta(seconds=window_seconds)


def _too_many(retry_after: int) -> HTTPException:
    retry_after = max(1, retry_after)
    if retry_after < 90:
        wait = f"{retry_after} seconds"
    else:
        wait = f"{(retry_after + 59) // 60} minutes"
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        f"Too many attempts. Try again in {wait}.",
        headers={"Retry-After": str(retry_after)},
    )


def check(db: Session, key: str, limit: int, window_seconds: int) -> None:
    """Raise 429 if `key` already has `limit` events inside the window."""
    since = _window_start(window_seconds)
    count = db.scalar(
        select(func.count()).select_from(RateLimitEvent)
        .where(RateLimitEvent.key == key, RateLimitEvent.created_at >= since)
    )
    if count < limit:
        return
    # The window frees up when the oldest of the newest `limit` events ages out.
    pivot = db.scalar(
        select(RateLimitEvent.created_at)
        .where(RateLimitEvent.key == key, RateLimitEvent.created_at >= since)
        .order_by(RateLimitEvent.created_at.desc())
        .offset(limit - 1).limit(1)
    )
    retry = window_seconds - int((datetime.utcnow() - pivot).total_seconds()) if pivot else window_seconds
    raise _too_many(retry)


def check_many(db: Session, specs: list[tuple[str, int, int]]) -> None:
    """check() for several (key, limit, window_seconds) at once in a single
    query: login makes three of these, and each separate query is a full
    round trip to the database. Raises for the first spec over its limit."""
    now = datetime.utcnow()
    counts = [
        func.count().filter(and_(RateLimitEvent.key == key, RateLimitEvent.created_at >= now - timedelta(seconds=window)))
        for key, _limit, window in specs
    ]
    row = db.execute(select(*counts).where(RateLimitEvent.key.in_([key for key, _, _ in specs]))).one()
    for (key, limit, window), count in zip(specs, row):
        if count >= limit:
            check(db, key, limit, window)  # over the limit: reuse the single-key path to work out the wait


def reserve(db: Session, specs: list[tuple[str, int, int]]) -> list[RateLimitEvent]:
    """Count this attempt first, then check. Checking first lets a burst of
    simultaneous requests all pass before any is recorded (each login spends
    ~200ms in bcrypt between the two). A refused attempt is uncounted again."""
    events = [RateLimitEvent(key=key) for key, _, _ in specs]
    db.add_all(events)
    db.commit()
    try:
        check_many(db, [(key, limit + 1, window) for key, limit, window in specs])  # the count includes this attempt
    except HTTPException:
        for e in events:
            db.delete(e)
        db.commit()
        raise
    return events


def record_many(db: Session, keys: list[str], clear: list[str] | None = None) -> None:
    """Record one event per key, and optionally clear other keys, in one commit."""
    db.add_all([RateLimitEvent(key=key) for key in keys])
    if clear:
        db.execute(delete(RateLimitEvent).where(RateLimitEvent.key.in_(clear)))
    if random.random() < 0.02:
        db.execute(delete(RateLimitEvent).where(RateLimitEvent.created_at < datetime.utcnow() - _KEEP))
    db.commit()


def record(db: Session, key: str) -> None:
    db.add(RateLimitEvent(key=key))
    if random.random() < 0.02:
        db.execute(delete(RateLimitEvent).where(RateLimitEvent.created_at < datetime.utcnow() - _KEEP))
    db.commit()


def hit(db: Session, key: str, limit: int, window_seconds: int) -> None:
    """Count one event against `key`, refusing it when the limit is reached."""
    check(db, key, limit, window_seconds)
    record(db, key)


def clear(db: Session, key: str) -> None:
    db.execute(delete(RateLimitEvent).where(RateLimitEvent.key == key))
    db.commit()
