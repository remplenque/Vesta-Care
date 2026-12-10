"""Motor de base de datos async. Funciona con PostgreSQL 16 (psycopg) y con SQLite (aiosqlite)."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from sqlalchemy import DateTime, event, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.types import TypeDecorator

from .config import RAIZ, settings


class UTCDateTime(TypeDecorator):
    """Guarda siempre en UTC y devuelve datetimes con zona horaria (SQLite no guarda tz)."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect):  # type: ignore[override]
        if value is None:
            return None
        if value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        value = value.astimezone(UTC)
        if dialect.name == "sqlite":
            return value.replace(tzinfo=None)
        return value

    def process_result_value(self, value: datetime | None, dialect):  # type: ignore[override]
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)


class Base(DeclarativeBase):
    pass


_engine: AsyncEngine | None = None
_sessionmaker: async_sessionmaker[AsyncSession] | None = None


def engine() -> AsyncEngine:
    global _engine, _sessionmaker
    if _engine is None:
        url = settings().url_db
        kwargs: dict = {}
        if url.startswith("sqlite"):
            (RAIZ / "var").mkdir(exist_ok=True)
            kwargs["connect_args"] = {"timeout": 30}
        else:
            # pre_ping + recycle: en Vercel la instancia se pausa y Neon cierra conexiones ociosas.
            kwargs.update(pool_size=5, max_overflow=10, pool_pre_ping=True, pool_recycle=240)
        _engine = create_async_engine(url, **kwargs)
        if url.startswith("sqlite"):

            @event.listens_for(_engine.sync_engine, "connect")
            def _pragma(dbapi_conn, _):  # pragma: no cover - configuración
                cur = dbapi_conn.cursor()
                cur.execute("PRAGMA journal_mode=WAL")
                cur.execute("PRAGMA synchronous=NORMAL")
                cur.execute("PRAGMA foreign_keys=ON")
                cur.close()

        _sessionmaker = async_sessionmaker(_engine, expire_on_commit=False)
    return _engine


def sessionmaker() -> async_sessionmaker[AsyncSession]:
    engine()
    assert _sessionmaker is not None
    return _sessionmaker


async def get_session() -> AsyncIterator[AsyncSession]:
    async with sessionmaker()() as s:
        yield s


@asynccontextmanager
async def candado_global(clave: int) -> AsyncIterator[None]:
    """Exclusión entre instancias de la API (advisory lock de Postgres). En SQLite no hace falta."""
    if settings().es_sqlite:
        yield
        return
    async with engine().connect() as c:
        await c.execute(text("SELECT pg_advisory_lock(:k)"), {"k": clave})
        await c.commit()
        try:
            yield
        finally:
            await c.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": clave})
            await c.commit()


async def crear_tablas() -> None:
    from ..domain import models  # noqa: F401  (registra los modelos)

    async with engine().begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def borrar_tablas() -> None:
    from ..domain import models  # noqa: F401

    async with engine().begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def cerrar() -> None:
    global _engine, _sessionmaker
    if _engine is not None:
        await _engine.dispose()
    _engine = None
    _sessionmaker = None
