"""Autenticación demo (JWT) y contexto del usuario con sus roles. No es autenticación productiva."""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from functools import lru_cache

import jwt
from fastapi import Depends, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..domain.catalogo import ROL_VINCULADO
from ..domain.models import Membresia, Organizacion, PersonaMayor, Usuario, VinculoFamiliar
from .config import settings
from .db import get_session

_ITER = 60_000


def hash_password(pw: str, salt: bytes | None = None) -> str:
    salt = salt or os.urandom(12)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, _ITER)
    return f"pbkdf2${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


@lru_cache(maxsize=8)
def hash_demo(pw: str) -> str:
    """Hash calculado una vez por proceso para el seed (todos usan la misma contraseña demo)."""
    return hash_password(pw)


def verificar_password(pw: str, guardado: str) -> bool:
    try:
        _, salt_b64, dk_b64 = guardado.split("$")
    except ValueError:
        return False
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), base64.b64decode(salt_b64), _ITER)
    return hmac.compare_digest(dk, base64.b64decode(dk_b64))


def crear_token(usuario_id: uuid.UUID) -> str:
    exp = datetime.now(UTC) + timedelta(hours=settings().jwt_horas)
    return jwt.encode({"sub": str(usuario_id), "exp": exp}, settings().jwt_secret, algorithm="HS256")


def leer_token(token: str) -> uuid.UUID:
    try:
        datos = jwt.decode(token, settings().jwt_secret, algorithms=["HS256"])
        return uuid.UUID(datos["sub"])
    except (jwt.PyJWTError, KeyError, ValueError) as e:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Tu sesión terminó. Vuelve a entrar.") from e


@dataclass
class VinculoCtx:
    persona_id: uuid.UUID
    organizacion_id: uuid.UUID
    parentesco: str
    conexion_familia_activa: bool
    recibe_criticas: bool


@dataclass
class Ctx:
    """Usuario autenticado con sus membresías (rol por organización) y vínculos familiares."""

    usuario_id: uuid.UUID
    nombre: str
    email: str
    turno: str | None
    roles: dict[uuid.UUID, str] = field(default_factory=dict)
    vinculos: dict[uuid.UUID, VinculoCtx] = field(default_factory=dict)

    def rol(self, org_id: uuid.UUID) -> str | None:
        if org_id in self.roles:
            return self.roles[org_id]
        if any(v.organizacion_id == org_id for v in self.vinculos.values()):
            return ROL_VINCULADO
        return None

    def vinculos_en(self, org_id: uuid.UUID) -> list[VinculoCtx]:
        return [v for v in self.vinculos.values() if v.organizacion_id == org_id]


async def cargar_ctx(session: AsyncSession, usuario_id: uuid.UUID) -> Ctx:
    u = await session.get(Usuario, usuario_id)
    if u is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "No encontramos tu cuenta. Vuelve a entrar.")
    membs = (await session.execute(select(Membresia).where(Membresia.usuario_id == u.id))).scalars().all()
    ctx = Ctx(usuario_id=u.id, nombre=u.nombre, email=u.email, turno=u.turno, roles={m.organizacion_id: m.rol for m in membs})
    filas = (
        await session.execute(
            select(VinculoFamiliar, PersonaMayor.organizacion_id)
            .join(PersonaMayor, PersonaMayor.id == VinculoFamiliar.persona_id)
            .where(VinculoFamiliar.usuario_id == u.id)
        )
    ).all()
    for v, org_id in filas:
        ctx.vinculos[v.persona_id] = VinculoCtx(
            persona_id=v.persona_id,
            organizacion_id=org_id,
            parentesco=v.parentesco,
            conexion_familia_activa=v.conexion_familia_activa,
            recibe_criticas=v.recibe_criticas,
        )
    return ctx


_bearer = HTTPBearer(auto_error=False)


async def usuario_actual(
    cred: HTTPAuthorizationCredentials | None = Depends(_bearer),
    session: AsyncSession = Depends(get_session),
) -> Ctx:
    if cred is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Entra con tu cuenta para continuar.")
    return await cargar_ctx(session, leer_token(cred.credentials))


async def usuario_ws(token: str = Query(...), session: AsyncSession = Depends(get_session)) -> Ctx:
    return await cargar_ctx(session, leer_token(token))


async def resolver_org(session: AsyncSession, org: str) -> Organizacion:
    """Acepta slug (`los-aromos`), id de seed (`org-los-aromos`) o UUID."""
    o = None
    try:
        o = await session.get(Organizacion, uuid.UUID(org))
    except ValueError:
        slug = org.removeprefix("org-")
        o = (await session.execute(select(Organizacion).where(Organizacion.slug == slug))).scalar_one_or_none()
    if o is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Organización no encontrada")
    return o
