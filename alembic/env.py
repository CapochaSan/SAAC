from __future__ import annotations

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

from app.core.config import settings
from app.core.database import Base, normalize_async_database_url
import app.models.auth_verification  # noqa: F401 - register email verification codes
import app.models.event_access  # noqa: F401 - register event access & invitation models
import app.models.financial  # noqa: F401 - register expense transaction ORM models
import app.models.logistics  # noqa: F401 - register logistics ORM models
import app.models.medical  # noqa: F401 - register medical ORM models in Base.metadata
import app.models.subgroups  # noqa: F401 - register subgroup ORM models
import app.repositories.sqlalchemy.models  # noqa: F401 - register ORM models in Base.metadata

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Always load and normalize database URL from application settings (.env / environment)
normalized_url, async_connect_args = normalize_async_database_url(
    settings.DATABASE_URL
)
config.set_main_option("sqlalchemy.url", normalized_url.replace("%", "%%"))

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode (SQL script generation)."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Create an AsyncEngine and execute migrations inside a sync connection block."""
    connectable = async_engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
        connect_args=async_connect_args,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    """Run migrations in 'online' async mode."""
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
