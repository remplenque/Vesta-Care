from __future__ import annotations

import asyncio
import contextlib
import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import (
    Ctx,
    cargar_ctx,
    cerrar_sesion,
    comprobar_password,
    crear_token,
    hash_antiguo,
    hash_password,
    leer_token,
    poner_cookie,
    quitar_cookie,
    token_de,
    usuario_actual,
)
from ..core.config import settings
from ..core.db import get_session
from ..core.intentos import intentos
from ..core.permisos import puede
from ..core.seguridad import ip_cliente
from ..domain.catalogo import ROL_VINCULADO
from ..domain.models import Membresia, Notificacion, Organizacion, Usuario, VinculoFamiliar
from ..domain.schemas import LoginIn
from ..live.estado import vivo

router = APIRouter(prefix="/api", tags=["auth"])
log = logging.getLogger("vesta.auth")


async def _me(ctx: Ctx) -> dict:
    membresias = []
    for org_id, rol in ctx.roles.items():
        org = vivo.orgs.get(org_id)
        if org:
            membresias.append({"org": org.resumen(), "rol": rol, "puede": puede(rol)})
    vinculos = []
    for v in ctx.vinculos.values():
        p = vivo.personas.get(v.persona_id)
        org = vivo.orgs.get(v.organizacion_id)
        if p and org:
            vinculos.append({"persona_id": str(p.id), "persona_nombre": p.nombre_corto, "iniciales": p.iniciales,
                             "org": org.resumen(), "parentesco": v.parentesco,
                             "conexion_familia_activa": v.conexion_familia_activa, "recibe_criticas": v.recibe_criticas,
                             "visibilidad": vivo.visible_para_vinculado(ctx.usuario_id, p), "puede": puede(ROL_VINCULADO)})
    membresias.sort(key=lambda m: (m["org"]["tipo"] != "ELEAM", m["org"]["nombre"]))
    destino = None
    if membresias:
        m = membresias[0]
        destino = f"/eleam/{m['org']['slug']}/turno" if m["org"]["tipo"] == "ELEAM" else f"/familia/{m['org']['slug']}/hoy"
    elif vinculos:
        destino = f"/familia/{vinculos[0]['org']['slug']}/hoy"
    return {"id": str(ctx.usuario_id), "nombre": ctx.nombre, "email": ctx.email, "turno": ctx.turno,
            "membresias": membresias, "vinculos": vinculos, "destino": destino}


@router.post("/auth/demo-login")
async def login(body: LoginIn, request: Request, response: Response, s: AsyncSession = Depends(get_session)) -> dict:
    email, ip = body.email.lower(), ip_cliente(request)
    t = intentos.reservar(email, ip)
    u = (await s.execute(select(Usuario).where(Usuario.email == email))).scalar_one_or_none()
    if not await comprobar_password(body.password, u.password_hash if u else None) or u is None:
        log.warning("acceso fallido desde %s", ip)  # sin el correo: a veces la gente escribe ahí la contraseña
        raise HTTPException(401, "El correo o la contraseña no coinciden. Revísalos e inténtalo de nuevo.")
    intentos.acierto(email, ip, t)
    if hash_antiguo(u.password_hash):
        u.password_hash = await asyncio.to_thread(hash_password, body.password)
        await s.commit()
    token = crear_token(u.id)
    poner_cookie(response, request, token)
    return {"token": token, "usuario": await _me(await cargar_ctx(s, u.id))}


@router.post("/auth/salir")
async def salir(request: Request, response: Response, s: AsyncSession = Depends(get_session)) -> dict:
    if token := token_de(request):
        with contextlib.suppress(HTTPException):  # una sesión vencida ya está cerrada
            await cerrar_sesion(s, leer_token(token))
    quitar_cookie(response, request)
    return {"ok": True}


@router.get("/me")
async def me(ctx: Ctx = Depends(usuario_actual)) -> dict:
    return await _me(ctx)


@router.get("/demo/usuarios")
async def demo_usuarios(s: AsyncSession = Depends(get_session)) -> list[dict]:
    """Lista para la pantalla de entrada (solo DEMO_MODE)."""
    if not settings().demo_mode:
        raise HTTPException(404)
    out = []
    usuarios = (await s.execute(select(Usuario).order_by(Usuario.nombre))).scalars().all()
    membs = (await s.execute(select(Membresia, Organizacion).join(Organizacion))).all()
    vincs = (await s.execute(select(VinculoFamiliar))).scalars().all()
    for u in usuarios:
        roles = [{"rol": m.rol, "org": o.nombre, "org_slug": o.slug, "org_tipo": o.tipo} for m, o in membs if m.usuario_id == u.id]
        for v in vincs:
            if v.usuario_id == u.id and (p := vivo.personas.get(v.persona_id)):
                org = vivo.orgs[p.org_id]
                roles.append({"rol": ROL_VINCULADO, "org": org.nombre, "org_slug": org.slug, "org_tipo": org.tipo,
                              "persona": p.nombre_corto, "conexion_familia_activa": v.conexion_familia_activa})
        out.append({"id": str(u.id), "nombre": u.nombre, "email": u.email, "turno": u.turno, "roles": roles})
    return out


@router.get("/notificaciones")
async def notificaciones(ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> list[dict]:
    q = select(Notificacion).where(Notificacion.usuario_id == ctx.usuario_id).order_by(Notificacion.creada_en.desc()).limit(50)
    return [{"id": str(n.id), "tipo": n.tipo, "titulo": n.titulo, "cuerpo": n.cuerpo, "leida": n.leida,
             "alerta_id": str(n.alerta_id) if n.alerta_id else None, "creada_en": n.creada_en.isoformat()}
            for n in (await s.execute(q)).scalars()]


@router.post("/notificaciones/leer")
async def leer_notificaciones(ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    await s.execute(update(Notificacion).where(Notificacion.usuario_id == ctx.usuario_id).values(leida=True))
    await s.commit()
    return {"ok": True}


_ = uuid
