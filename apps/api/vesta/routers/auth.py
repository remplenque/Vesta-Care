from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import Ctx, crear_token, usuario_actual, verificar_password
from ..core.config import settings
from ..core.db import get_session
from ..core.permisos import puede
from ..domain.catalogo import ROL_VINCULADO
from ..domain.models import Membresia, Notificacion, Organizacion, Usuario, VinculoFamiliar
from ..domain.schemas import LoginIn
from ..live.estado import vivo

router = APIRouter(prefix="/api", tags=["auth"])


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
async def login(body: LoginIn, s: AsyncSession = Depends(get_session)) -> dict:
    u = (await s.execute(select(Usuario).where(Usuario.email == body.email.strip().lower()))).scalar_one_or_none()
    if u is None or not verificar_password(body.password, u.password_hash):
        raise HTTPException(401, "El correo o la contraseña no coinciden. Revísalos e inténtalo de nuevo.")
    from ..core.auth import cargar_ctx

    ctx = await cargar_ctx(s, u.id)
    return {"token": crear_token(u.id), "usuario": await _me(ctx)}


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
