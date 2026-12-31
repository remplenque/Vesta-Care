"""Sesión (JWT firmado, en una cookie que el JavaScript no puede leer) y contexto del usuario con sus roles."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import os
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from functools import lru_cache

import jwt
from fastapi import Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import HTTPConnection

from ..domain.catalogo import ROL_VINCULADO
from ..domain.models import Membresia, Organizacion, PersonaMayor, SesionCerrada, Usuario, VinculoFamiliar
from .config import secreto_jwt, settings
from .db import get_session
from .seguridad import es_https

COOKIE = "vesta_sesion"
_ITER_ANTIGUO = 60_000  # hashes de antes de D-067, que no guardaban su costo


def hash_password(pw: str, salt: bytes | None = None) -> str:
    salt = salt or os.urandom(12)
    n = settings().pbkdf2_iteraciones
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, n)
    return f"pbkdf2${n}${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


@lru_cache(maxsize=8)
def hash_demo(pw: str) -> str:
    """Hash calculado una vez por proceso para el seed (todos usan la misma contraseña demo)."""
    return hash_password(pw)


def _partes(guardado: str) -> tuple[int, bytes, bytes] | None:
    try:
        alg, *resto = guardado.split("$")
        n, salt, dk = resto if len(resto) == 3 else (_ITER_ANTIGUO, *resto)
        return (int(n), base64.b64decode(salt), base64.b64decode(dk)) if alg == "pbkdf2" else None
    except ValueError:
        return None


def verificar_password(pw: str, guardado: str) -> bool:
    if (partes := _partes(guardado)) is None:
        return False
    n, salt, dk = partes
    return hmac.compare_digest(hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, n), dk)


async def comprobar_password(pw: str, guardado: str | None) -> bool:
    """Revisa la clave en otro hilo (el cálculo no puede congelar el estado en vivo).

    Si la cuenta no existe igual se calcula un hash: la respuesta tarda lo mismo y no delata qué correos tienen cuenta.
    """
    ok = await asyncio.to_thread(verificar_password, pw, guardado or hash_demo("cuenta-que-no-existe"))
    return ok and guardado is not None


def hash_antiguo(guardado: str) -> bool:
    return (p := _partes(guardado)) is None or p[0] < settings().pbkdf2_iteraciones


@dataclass(frozen=True)
class Credencial:
    usuario_id: uuid.UUID
    jti: str
    vence: datetime


def crear_token(usuario_id: uuid.UUID) -> str:
    t = datetime.now(UTC)
    return jwt.encode({"sub": str(usuario_id), "iat": t, "exp": t + timedelta(hours=settings().jwt_horas), "jti": uuid.uuid4().hex},
                      secreto_jwt(), algorithm="HS256")


def leer_token(token: str) -> Credencial:
    try:
        d = jwt.decode(token, secreto_jwt(), algorithms=["HS256"], options={"require": ["exp", "sub", "jti"]})
        return Credencial(uuid.UUID(d["sub"]), str(d["jti"]), datetime.fromtimestamp(d["exp"], UTC))
    except (jwt.PyJWTError, KeyError, ValueError) as e:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Tu sesión terminó. Vuelve a entrar.") from e


def token_de(c: HTTPConnection) -> str | None:
    """`Authorization: Bearer` (scripts y pruebas) o la cookie de la web. Nunca en la URL: quedaría en los registros."""
    esquema, _, valor = c.headers.get("authorization", "").partition(" ")
    if esquema.lower() == "bearer" and valor:
        return valor.strip()
    return c.cookies.get(COOKIE)


def poner_cookie(r: Response, req: Request, token: str) -> None:
    r.set_cookie(COOKIE, token, max_age=settings().jwt_horas * 3600, path="/", httponly=True, samesite="strict", secure=es_https(req))


def quitar_cookie(r: Response, req: Request) -> None:
    r.delete_cookie(COOKIE, path="/", httponly=True, samesite="strict", secure=es_https(req))


async def cerrar_sesion(s: AsyncSession, cred: Credencial) -> None:
    """Salir invalida la sesión en el servidor: una copia de la cookie deja de servir."""
    await s.execute(delete(SesionCerrada).where(SesionCerrada.vence_en < datetime.now(UTC)))
    if await s.get(SesionCerrada, cred.jti) is None:
        s.add(SesionCerrada(jti=cred.jti, vence_en=cred.vence))
    await s.commit()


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


async def abrir_sesion(session: AsyncSession, c: HTTPConnection) -> tuple[Ctx, Credencial]:
    """Quién hace la petición, o 401. La usan las rutas HTTP y el WebSocket."""
    token = token_de(c)
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Entra con tu cuenta para continuar.")
    cred = leer_token(token)
    if await session.get(SesionCerrada, cred.jti) is not None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Tu sesión terminó. Vuelve a entrar.")
    return await cargar_ctx(session, cred.usuario_id), cred


_bearer = HTTPBearer(auto_error=False)  # solo para que /docs ofrezca el botón de autorizar


async def usuario_actual(request: Request, _: HTTPAuthorizationCredentials | None = Depends(_bearer),
                         session: AsyncSession = Depends(get_session)) -> Ctx:
    return (await abrir_sesion(session, request))[0]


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
