from __future__ import annotations

import csv
import io
import re
import uuid
from datetime import UTC, datetime, timedelta
from statistics import median

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import Ctx, resolver_org, usuario_actual
from ..core.config import plan as plan_cfg
from ..core.config import planes_cfg
from ..core.db import get_session
from ..core.permisos import INVITA, exigir, prohibido, rol_en_org
from ..core.tiempo import ahora, tz_local
from ..domain import servicios
from ..domain.catalogo import FUENTE_INFO, REGLAS, ROL_VINCULADO, ROLES_ELEAM, ROLES_FAMILIA
from ..domain.models import (
    Alerta,
    Auditoria,
    Consentimiento,
    Dispositivo,
    Invitacion,
    Membresia,
    Organizacion,
    PersonaMayor,
    Traslado,
    Usuario,
    VinculoFamiliar,
)
from ..domain.schemas import InvitacionIn
from ..live.estado import iso, vivo

router = APIRouter(prefix="/api", tags=["organizaciones"])


_EMAIL = re.compile(r"[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>.]{2,}")
EQUIPO = ROLES_ELEAM | ROLES_FAMILIA  # todos menos el familiar vinculado


def _local(t: datetime | None) -> str:
    return t.astimezone(tz_local()).strftime("%Y-%m-%d %H:%M") if t else ""


def _celda(x: object) -> object:
    """Excel ejecuta como fórmula un texto que parte con = + - @: se antepone un apóstrofo."""
    return f"'{x}" if isinstance(x, str) and x[:1] in ("=", "+", "-", "@", "\t", "\r") else x


@router.get("/orgs")
async def listar_orgs(tipo: str | None = None, ctx: Ctx = Depends(usuario_actual)) -> list[dict]:
    """Destinos posibles de un traslado (ELEAM) y organizaciones propias."""
    # Las residencias son públicas; una organización de familia es la casa de alguien: solo la ve quien pertenece.
    return [o.resumen() for o in vivo.orgs.values()
            if (o.es_eleam or ctx.rol(o.id) is not None) and (tipo is None or o.tipo == tipo)]


@router.get("/orgs/{org}/vivo")
async def org_vivo(org: str, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    o = await resolver_org(s, org)
    rol = rol_en_org(ctx, o.id)
    return vivo.snapshot(o.id, rol, ctx.usuario_id)


@router.get("/orgs/{org}/personas")
async def org_personas(org: str, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> list[dict]:
    o = await resolver_org(s, org)
    rol = rol_en_org(ctx, o.id)
    return vivo.snapshot(o.id, rol, ctx.usuario_id)["personas"]


def _filtro_alertas(q, desde: datetime | None, hasta: datetime | None, regla: str | None, estado: str | None):
    if desde:
        q = q.where(Alerta.abierta_en >= desde)
    if hasta:
        q = q.where(Alerta.abierta_en < hasta)
    if regla:
        q = q.where(Alerta.regla == regla)
    if estado == "activas":
        q = q.where(Alerta.estado != "resuelta")
    elif estado:
        q = q.where(Alerta.estado == estado)
    return q


@router.get("/orgs/{org}/alertas")
async def org_alertas(org: str, estado: str | None = None, regla: str | None = None, desde: datetime | None = None,
                      hasta: datetime | None = None, persona: uuid.UUID | None = None, limite: int = Query(200, ge=1, le=1000),
                      ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> list[dict]:
    o = await resolver_org(s, org)
    rol = rol_en_org(ctx, o.id)
    q = _filtro_alertas(select(Alerta).where(Alerta.organizacion_id == o.id), desde, hasta, regla, estado)
    if persona:
        q = q.where(Alerta.persona_id == persona)
    filas = (await s.execute(q.order_by(Alerta.abierta_en.desc()).limit(limite))).scalars().all()
    out = []
    for a in filas:
        d = vivo.alerta_para(rol, ctx.usuario_id, vivo.alerta_dict(a))
        if d is not None:
            out.append(d)
    return out


@router.get("/orgs/{org}/auditoria")
async def org_auditoria(org: str, persona: uuid.UUID | None = None, accion: str | None = None,
                        limite: int = Query(300, ge=1, le=2000), ctx: Ctx = Depends(usuario_actual),
                        s: AsyncSession = Depends(get_session)) -> list[dict]:
    o = await resolver_org(s, org)
    rol = rol_en_org(ctx, o.id)
    if rol not in ("director", "cuidador_principal", ROL_VINCULADO):
        raise prohibido("Tu rol no puede ver la auditoría")
    q = select(Auditoria).order_by(Auditoria.ts.desc()).limit(limite)
    if rol == "director":
        q = q.where(Auditoria.organizacion_id == o.id)
        if persona:
            q = q.where(Auditoria.persona_id == persona)
    else:
        # cuidador_principal y familiar vinculado: solo su persona (7.1)
        propias = {p.id for p in vivo.personas_de(o.id)
                   if rol != ROL_VINCULADO or p.id in ctx.vinculos and vivo.puede_auditar(ctx.usuario_id, p)}
        if persona:
            if persona not in propias:
                raise prohibido("Solo puedes ver la auditoría de tu persona")
            propias = {persona}
        q = q.where(Auditoria.persona_id.in_(propias))
    if accion:
        q = q.where(Auditoria.accion == accion)
    filas = (await s.execute(q)).scalars().all()
    return [{"id": str(a.id), "ts": iso(a.ts), "actor": a.actor, "actor_nombre": a.actor_nombre or _actor(a.actor),
             "accion": a.accion, "persona_id": str(a.persona_id) if a.persona_id else None,
             "persona_nombre": vivo.personas[a.persona_id].nombre_corto if a.persona_id in vivo.personas else None,
             "detalle": a.detalle or {}} for a in filas]


def _actor(actor: str) -> str:
    if actor in ("sistema", "seed"):
        return "Sistema"
    try:
        return vivo.usuarios.get(uuid.UUID(actor), actor)
    except ValueError:
        return actor


@router.get("/orgs/{org}/dispositivos")
async def org_dispositivos(org: str, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> list[dict]:
    o = await resolver_org(s, org)
    exigir(ctx, o.id, ROLES_ELEAM | {"cuidador_principal", "cuidador_secundario"})
    filas = (await s.execute(select(Dispositivo).where(Dispositivo.organizacion_id == o.id))).scalars().all()
    out = []
    for d in filas:
        p = vivo.personas.get(d.persona_id) if d.persona_id else None
        out.append({"id": str(d.id), "fuente": d.fuente, "fuente_info": FUENTE_INFO.get(d.fuente), "id_externo": d.id_externo,
                    "modelo": d.modelo_ficticio, "estado": "sin_datos" if p and p.sin_datos else d.estado,
                    "ultima_senal": iso(p.ultima_senal if p else d.ultima_senal), "bateria": p.bateria if p else d.bateria,
                    "en_muneca": p.en_muneca if p else d.en_muneca, "latencia_s": p.latencia_s if p else None,
                    "persona_id": str(d.persona_id) if d.persona_id else None,
                    "persona_nombre": p.nombre_corto if p else None, "habitacion": p.habitacion if p else None})
    return sorted(out, key=lambda d: (d["persona_nombre"] is None, d["habitacion"] or "", d["persona_nombre"] or ""))


@router.get("/orgs/{org}/consentimientos")
async def org_consentimientos(org: str, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> list[dict]:
    o = await resolver_org(s, org)
    exigir(ctx, o.id, ROLES_ELEAM | {"cuidador_principal", "cuidador_secundario"})
    out = []
    for p in sorted(vivo.personas_de(o.id), key=lambda x: (x.habitacion or "", x.apellidos)):
        vs = (await s.execute(select(Consentimiento).where(Consentimiento.persona_id == p.id)
                              .order_by(Consentimiento.version.desc()))).scalars().all()
        vig = next((c for c in vs if c.reemplazado_en is None and c.revocado_en is None), None)
        rechazo = (await s.execute(select(func.count()).select_from(Auditoria).where(
            Auditoria.persona_id == p.id, Auditoria.accion == "evento_rechazado_consentimiento"))).scalar_one()
        out.append({"persona_id": str(p.id), "nombre": p.nombre_corto, "iniciales": p.iniciales, "habitacion": p.habitacion,
                    "estado": "vigente" if vig else ("revocado" if vs else "sin_consentimiento"),
                    "alcances": vig.alcances if vig else [], "version": vig.version if vig else None,
                    "otorgado_por": vig.otorgado_por if vig else None,
                    "representante": vig.representante if vig else None,
                    "vigente_desde": iso(vig.vigente_desde) if vig else None, "versiones": len(vs),
                    "eventos_rechazados": rechazo})
    return out


@router.get("/orgs/{org}/bitacora")
async def org_bitacora(org: str, desde: datetime | None = None, hasta: datetime | None = None, regla: str | None = None,
                       estado: str | None = None, ctx: Ctx = Depends(usuario_actual),
                       s: AsyncSession = Depends(get_session)) -> dict:
    o = await resolver_org(s, org)
    rol = exigir(ctx, o.id, ROLES_ELEAM | {"cuidador_principal", "cuidador_secundario"})
    desde = desde or ahora() - timedelta(days=7)
    q = _filtro_alertas(select(Alerta).where(Alerta.organizacion_id == o.id), desde, hasta, regla, estado)
    alertas = [d for a in (await s.execute(q.order_by(Alerta.abierta_en.desc()))).scalars()
               if (d := vivo.alerta_para(rol, ctx.usuario_id, vivo.alerta_dict(a))) is not None]
    claves = ("consentimiento_version", "revocar", "trasladar", "trasladar_solicitud", "editar_plano", "escalar_alerta",
              "reabrir_alerta")
    hitos = (await s.execute(select(Auditoria).where(Auditoria.organizacion_id == o.id, Auditoria.accion.in_(claves),
                                                     Auditoria.ts >= desde, Auditoria.ts < (hasta or datetime.max.replace(tzinfo=UTC)))
                              .order_by(Auditoria.ts.desc()).limit(100))).scalars()
    resueltas = [a for a in alertas if a["estado"] == "resuelta" and a["reconocida_en"]]
    tiempos = [(datetime.fromisoformat(a["reconocida_en"]) - datetime.fromisoformat(a["pide_atencion_desde"])).total_seconds() / 60
               for a in resueltas if a["resuelta_por"]]
    return {
        "alertas": alertas,
        "hitos": [{"ts": iso(h.ts), "accion": h.accion, "actor_nombre": h.actor_nombre or _actor(h.actor),
                   "persona_nombre": vivo.personas[h.persona_id].nombre_corto if h.persona_id in vivo.personas else None,
                   "detalle": h.detalle or {}} for h in hitos],
        "resumen": {"total": len(alertas), "resueltas": sum(a["estado"] == "resuelta" for a in alertas),
                    "criticas": sum(a["severidad"] == "critica" for a in alertas),
                    "falsas_alarmas": sum(a["tipo_resolucion"] == "falsa_alarma" for a in alertas),
                    "min_reconocer_mediana": round(median(tiempos), 1) if tiempos else None},
    }


@router.get("/orgs/{org}/bitacora.csv")
async def org_bitacora_csv(org: str, desde: datetime | None = None, hasta: datetime | None = None,
                           regla: str | None = None, estado: str | None = None, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> StreamingResponse:
    o = await resolver_org(s, org)
    rol = exigir(ctx, o.id, ROLES_ELEAM | {"cuidador_principal"})
    q = _filtro_alertas(select(Alerta).where(Alerta.organizacion_id == o.id), desde, hasta, regla, estado)
    buf = io.StringIO()
    buf.write("﻿")  # Excel abre bien los acentos
    w = csv.writer(buf, delimiter=";")
    w.writerow(["abierta", "persona", "habitacion", "regla", "alerta", "severidad", "estado", "zona", "reconocida_por",
                "reconocida", "min_hasta_reconocer", "resuelta_por", "resuelta", "tipo_resolucion", "nota", "escalada"])
    for a in (await s.execute(q.order_by(Alerta.abierta_en))).scalars():
        p = vivo.personas.get(a.persona_id)
        d = vivo.alerta_para(rol, ctx.usuario_id, vivo.alerta_dict(a)) or {}
        desde_a = datetime.fromisoformat(d["pide_atencion_desde"])
        mins = round((a.reconocida_en - desde_a).total_seconds() / 60, 1) if a.reconocida_en else ""
        w.writerow([_celda(x) for x in (_local(a.abierta_en), p.nombre_corto if p else "", d["habitacion"] or "", a.regla,
                    REGLAS.get(a.regla, {}).get("titulo", a.regla), a.severidad, a.estado, d["zona"] or "",
                    vivo.usuarios.get(a.reconocida_por, "") if a.reconocida_por else "", _local(a.reconocida_en), mins,
                    vivo.usuarios.get(a.resuelta_por, "Sistema") if a.resuelta_en else "", _local(a.resuelta_en),
                    a.tipo_resolucion or "", a.nota_resolucion or "", _local(a.escalada_en))])
    s.add(Auditoria(ts=ahora(), actor=str(ctx.usuario_id), actor_nombre=ctx.nombre, accion="exportar_bitacora",
                    organizacion_id=o.id, detalle={"desde": iso(desde), "hasta": iso(hasta), "regla": regla, "estado": estado}))
    await s.commit()
    nombre = f"bitacora-{o.slug}-{ahora().astimezone(tz_local()):%Y%m%d}.csv"
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="{nombre}"'})


@router.get("/orgs/{org}/miembros")
async def org_miembros(org: str, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    o = await resolver_org(s, org)
    rol = rol_en_org(ctx, o.id)
    if rol == ROL_VINCULADO:
        raise prohibido()
    miembros = [{"id": str(u.id), "nombre": u.nombre, "email": u.email, "rol": m.rol, "turno": u.turno}
                for m, u in (await s.execute(select(Membresia, Usuario).join(Usuario).where(Membresia.organizacion_id == o.id)))]
    vinculados = []
    for v, u, p in (await s.execute(select(VinculoFamiliar, Usuario, PersonaMayor).join(Usuario, Usuario.id == VinculoFamiliar.usuario_id)
                                    .join(PersonaMayor, PersonaMayor.id == VinculoFamiliar.persona_id)
                                    .where(PersonaMayor.organizacion_id == o.id))):
        vinculados.append({"id": str(v.id), "usuario_id": str(u.id), "nombre": u.nombre, "email": u.email,
                           "persona_id": str(p.id), "persona_nombre": f"{p.nombres} {p.apellidos.split()[0]}",
                           "parentesco": v.parentesco, "conexion_familia_activa": v.conexion_familia_activa,
                           "recibe_criticas": v.recibe_criticas})
    inv = [{"id": str(i.id), "email": i.email, "nombre": i.nombre, "rol": i.rol, "estado": i.estado,
            "creada_en": iso(i.creada_en)} for i in (await s.execute(select(Invitacion).where(Invitacion.organizacion_id == o.id,
                                                                             Invitacion.estado == "pendiente")
                                                                      .order_by(Invitacion.creada_en.desc()))).scalars()]
    limite = plan_cfg(o.plan).get("max_cuidadores")
    return {"miembros": miembros, "vinculados": vinculados, "invitaciones": inv, "max_cuidadores": limite}


@router.post("/orgs/{org}/invitaciones")
async def invitar(org: str, body: InvitacionIn, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    o = await resolver_org(s, org)
    rol = exigir(ctx, o.id, INVITA, "Solo la dirección o el cuidador principal pueden invitar")
    if rol == "director" and body.rol not in ("familiar_vinculado", "cuidador"):
        raise HTTPException(422, "Desde la dirección puedes invitar a familiares o cuidadores.")
    if rol == "cuidador_principal" and body.rol not in ROLES_FAMILIA | {ROL_VINCULADO}:
        raise HTTPException(422, "Ese rol es para el equipo de una residencia. Invita a un cuidador o a un familiar.")
    email = body.email.lower()
    if not _EMAIL.fullmatch(email):
        raise HTTPException(422, "Revisa el correo: tiene que ser como nombre@correo.cl.")
    if body.persona_id is not None and (body.persona_id not in vivo.personas or vivo.personas[body.persona_id].org_id != o.id):
        raise HTTPException(422, "Esa persona no pertenece a esta organización.")
    ya = select(Invitacion.id).where(Invitacion.organizacion_id == o.id, Invitacion.email == email, Invitacion.estado == "pendiente",
                                     Invitacion.persona_id == body.persona_id if body.persona_id else Invitacion.persona_id.is_(None))
    if (await s.execute(ya.limit(1))).first():
        raise HTTPException(409, "Ya hay una invitación pendiente para ese correo.")
    miembro = select(Usuario.nombre).join(Membresia).where(Membresia.organizacion_id == o.id, Usuario.email == email)
    if body.rol == ROL_VINCULADO and body.persona_id is not None:
        miembro = select(Usuario.nombre).join(VinculoFamiliar, VinculoFamiliar.usuario_id == Usuario.id).where(
            VinculoFamiliar.persona_id == body.persona_id, Usuario.email == email)
    if (nombre := (await s.execute(miembro.limit(1))).scalar_one_or_none()) is not None:
        raise HTTPException(409, f"{nombre} ya tiene acceso con ese correo.")
    if o.tipo == "FAMILIA":
        n = (await s.execute(select(func.count()).select_from(Membresia).where(Membresia.organizacion_id == o.id))).scalar_one()
        n += (await s.execute(select(func.count()).select_from(Invitacion).where(
            Invitacion.organizacion_id == o.id, Invitacion.estado == "pendiente"))).scalar_one()
        limite = plan_cfg(o.plan).get("max_cuidadores")
        if limite and n >= limite:
            raise HTTPException(402, f"Tu plan permite {limite} cuidadores, contando las invitaciones pendientes. Cambia a Familia Plus para sumar más.")
    i = Invitacion(id=uuid.uuid4(), organizacion_id=o.id, email=email, nombre=body.nombre, rol=body.rol,
                   persona_id=body.persona_id, creada_por=ctx.usuario_id, creada_en=ahora(), estado="pendiente")
    s.add(i)
    s.add(Auditoria(ts=ahora(), actor=str(ctx.usuario_id), actor_nombre=ctx.nombre, accion="invitar",
                    organizacion_id=o.id, persona_id=body.persona_id, detalle={"email": i.email, "rol": i.rol}))
    await s.commit()
    return {"id": str(i.id), "estado": i.estado, "nota": "Demo: no se envía correo."}


@router.delete("/orgs/{org}/invitaciones/{iid}")
async def cancelar_invitacion(org: str, iid: uuid.UUID, ctx: Ctx = Depends(usuario_actual),
                              s: AsyncSession = Depends(get_session)) -> dict:
    o = await resolver_org(s, org)
    exigir(ctx, o.id, INVITA, "Solo la dirección o el cuidador principal pueden cancelar invitaciones")
    i = await s.get(Invitacion, iid)
    if i is None or i.organizacion_id != o.id or i.estado != "pendiente":
        raise HTTPException(404, "Esa invitación ya no está pendiente.")
    i.estado = "cancelada"
    s.add(Auditoria(ts=ahora(), actor=str(ctx.usuario_id), actor_nombre=ctx.nombre, accion="cancelar_invitacion",
                    organizacion_id=o.id, persona_id=i.persona_id, detalle={"email": i.email, "rol": i.rol}))
    await s.commit()
    return {"id": str(i.id), "estado": i.estado}


@router.delete("/orgs/{org}/miembros/{uid}")
async def quitar_miembro(org: str, uid: uuid.UUID, ctx: Ctx = Depends(usuario_actual),
                         s: AsyncSession = Depends(get_session)) -> dict:
    """El cuidador principal le quita el acceso a otro cuidador de la familia (nunca a sí mismo ni a otro principal)."""
    o = await resolver_org(s, org)
    exigir(ctx, o.id, {"cuidador_principal"}, "Solo el cuidador principal puede quitar el acceso")
    m = (await s.execute(select(Membresia).where(Membresia.organizacion_id == o.id, Membresia.usuario_id == uid))).scalar_one_or_none()
    if m is None:
        raise HTTPException(404, "Esa persona ya no tiene acceso.")
    if m.rol != "cuidador_secundario":
        raise HTTPException(422, "No se puede quitar al cuidador principal.")
    await s.delete(m)
    s.add(Auditoria(ts=ahora(), actor=str(ctx.usuario_id), actor_nombre=ctx.nombre, accion="quitar_acceso",
                    organizacion_id=o.id, detalle={"nombre": vivo.usuarios.get(uid, ""), "rol": m.rol}))
    await s.commit()
    vivo.encolar(o.id, {"t": "_quitar_acceso", "usuario_id": str(uid)})
    await vivo.emitir_pendientes()
    return {"ok": True}


@router.get("/orgs/{org}/traslados")
async def org_traslados(org: str, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> list[dict]:
    o = await resolver_org(s, org)
    exigir(ctx, o.id, EQUIPO, "Solo el equipo puede ver los traslados")
    filas = (await s.execute(select(Traslado).where((Traslado.org_destino_id == o.id) | (Traslado.org_origen_id == o.id))
                             .order_by(Traslado.creado_en.desc()))).scalars().all()
    out = []
    for t in filas:
        p = await s.get(PersonaMayor, t.persona_id)
        orig, dest = vivo.orgs.get(t.org_origen_id), vivo.orgs.get(t.org_destino_id)
        # Los datos de cuidado, solo para quien la cuida hoy o tiene que decidir si la recibe (D-067).
        cuida = p is not None and (p.organizacion_id == o.id or (t.estado == "pendiente" and t.org_destino_id == o.id))
        out.append({"id": str(t.id), "estado": t.estado, "persona_id": str(t.persona_id),
                    "persona_nombre": f"{p.nombres} {p.apellidos}" if p else "", "edad": p.edad if cuida else None,
                    "movilidad": p.movilidad if cuida else None, "flags": p.flags_cuidado if cuida else [],
                    "origen": orig.nombre if orig else "", "destino": dest.nombre if dest else "",
                    "iniciado_por": vivo.usuarios.get(t.iniciado_por, ""), "nota": t.nota if cuida else None, "creado_en": iso(t.creado_en),
                    "resuelto_en": iso(t.resuelto_en), "habitacion_id": t.habitacion_id, "cama": t.cama})
    return out


@router.get("/orgs/{org}/camas-libres")
async def camas_libres(org: str, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> list[dict]:
    o = await resolver_org(s, org)
    exigir(ctx, o.id, EQUIPO, "Solo el equipo puede ver las camas libres")
    return servicios.camas_libres(o.id)


@router.get("/planes")
async def planes() -> dict:
    return planes_cfg()


@router.get("/orgs/{org}/plan")
async def org_plan(org: str, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    o = await resolver_org(s, org)
    exigir(ctx, o.id, EQUIPO, "Solo el equipo puede ver el plan de la organización")
    personas = vivo.personas_de(o.id)
    vinc = [v for v in vivo.vinculos if v.persona_id in {p.id for p in personas}]
    activas = sum(v.conexion_familia_activa for v in vinc)
    cf = plan_cfg("conexion_familia")
    precio_cf = cf.get("precio_clp", 5990)
    reparto = cf.get("reparto_eleam_pct", 25)
    return {
        "plan": o.plan, "detalle": plan_cfg(o.plan), "personas": len(personas),
        "monitoreadas": sum(p.monitoreado for p in personas), "familias_vinculadas": len(vinc),
        "conexion_activas": activas, "ingreso_mensual_eleam_clp": int(activas * precio_cf * reparto / 100),
        "planes": planes_cfg(),
    }


_ = Organizacion
