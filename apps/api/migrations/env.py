"""Alembic (async). La URL sale de DATABASE_URL (Postgres en compose, SQLite en local)."""

from __future__ import annotations

import asyncio

from alembic import context
from sqlalchemy.ext.asyncio import create_async_engine
from vesta.core.config import settings
from vesta.core.db import Base
from vesta.domain import models  # noqa: F401  (registra las tablas)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(url=settings().database_url, target_metadata=target_metadata, literal_binds=True,
                      render_as_batch=settings().es_sqlite)
    with context.begin_transaction():
        context.run_migrations()


def _run(connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata, render_as_batch=settings().es_sqlite)
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    engine = create_async_engine(settings().database_url)
    async with engine.connect() as conn:
        await conn.run_sync(_run)
    await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
