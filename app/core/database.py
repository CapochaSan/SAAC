from __future__ import annotations

from typing import Any, AsyncGenerator, Dict, Tuple
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy ORM models."""


def normalize_async_database_url(raw_url: str) -> Tuple[str, Dict[str, Any]]:
    """Normalize PostgreSQL URLs for SQLAlchemy Async + asyncpg + Supabase.

    - Converts ``postgres://`` or ``postgresql://`` to ``postgresql+asyncpg://``.
    - Removes libpq-only query params like ``sslmode`` / ``pgbouncer`` that
      ``asyncpg`` rejects, translating ``sslmode`` into ``connect_args['ssl']``.
    - Disables asyncpg prepared statement caching when using Supabase Pooler
      (pgBouncer / port 6543) to prevent ``DuplicatePreparedStatementError``.
    """
    url = raw_url.strip()
    if url.startswith("sqlite"):
        return url, {}

    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]

    parsed = urlsplit(url)
    query_pairs = parse_qsl(parsed.query, keep_blank_values=True)
    connect_args: Dict[str, Any] = {}
    filtered_pairs = []

    needs_ssl = False
    for key, val in query_pairs:
        lower_k = key.lower()
        if lower_k == "sslmode":
            if val.lower() not in {"disable", "allow"}:
                needs_ssl = True
            continue
        if lower_k in {"pgbouncer", "channel_binding"}:
            continue
        filtered_pairs.append((key, val))

    hostname = (parsed.hostname or "").lower()
    is_supabase = "supabase.co" in hostname or "supabase.com" in hostname
    is_pooler = "pooler.supabase" in hostname or parsed.port == 6543

    if is_supabase or needs_ssl:
        connect_args["ssl"] = "require"

    if is_supabase or is_pooler:
        # Required by Supabase Transaction Pooler (pgBouncer) with asyncpg
        connect_args["statement_cache_size"] = 0
        connect_args["prepared_statement_cache_size"] = 0

    clean_query = urlencode(filtered_pairs)
    clean_url = urlunsplit(
        (parsed.scheme, parsed.netloc, parsed.path, clean_query, parsed.fragment)
    )
    return clean_url, connect_args


def create_engine_from_settings(database_url: str | None = None) -> AsyncEngine:
    """Create a configured SQLAlchemy async engine."""
    raw_url = database_url or settings.DATABASE_URL
    url, connect_args = normalize_async_database_url(raw_url)

    engine_kwargs: Dict[str, Any] = {
        "echo": settings.DB_ECHO,
        "future": True,
    }
    if not url.startswith("sqlite"):
        engine_kwargs.update(
            {
                "pool_pre_ping": True,
                "pool_size": settings.DB_POOL_SIZE,
                "max_overflow": settings.DB_MAX_OVERFLOW,
            }
        )
        if connect_args:
            engine_kwargs["connect_args"] = connect_args

    return create_async_engine(url, **engine_kwargs)


engine: AsyncEngine = create_engine_from_settings()

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)


async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency that yields an async SQLAlchemy session per request.

    Commits the transaction automatically when the request succeeds and rolls back
    on any unhandled exception, ensuring unit-of-work atomicity across repositories.
    """
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
