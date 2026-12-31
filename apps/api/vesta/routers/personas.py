from __future__ import annotations

import math
import uuid
from collections import defaultdict
from datetime import datetime, timedelta
from statistics import mean
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.auth import Ctx, resolver_org, usuario_actual
from ..core.config import plan as plan_cfg
from ..core.config import umbrales_default
from ..core.db import get_session
from ..core.permisos import (
    GESTIONA_ALERTAS,
    GESTIONA_CONSENTIMIENTO,
    GESTIONA_DISPOSITIVOS,
    acceso_persona,
    es_representante,
    exigir,
    persona_viva,
    prohibido,
    puede,
)
from ..core.tiempo import ahora, tz_local
from ..domain import servicios
from ..domain.catalogo import (
    ALCANCE_POR_TIPO,
    ALCANCES,
    CAPACIDADES,
    FUENTE_INFO,
    ROL_VINCULADO,
    tipo_de_subtipo,
)
from ..domain.models import (
    Alerta,
    Auditoria,
    Consentimiento,
    Dispositivo,
    Evento,
    Organizacion,
    PersonaMayor,
    Plano,
    Sitio,
    Traslado,
    VinculoFamiliar,
)
from ..domain.schemas import (
    AceptarTrasladoIn,
    ConsentimientoIn,
    DispositivoIn,
    ResolverIn,
    TrasladoIn,
    VinculoConfigIn,
)
from ..ingest.pipeline import candado
from ..live.estado import PersonaVivo, inicio_dia_local, iso, vivo
from ..rules import alertas as al

router = APIRouter(prefix="/api", tags=["personas"])


def _consent_dict(c: Consentimiento) -> dict:
    return {"id": str(c.id), "version": c.version, "otorgado_por": c.otorgado_por, "representante": c.representante,
            "alcances": c.alcances, "vigente_desde": iso(c.vigente_desde), "revocado_en": iso(c.revocado_en),
            "reemplazado_en": iso(c.reemplazado_en), "version_texto": c.version_texto, "creado_por": c.creado_por,
            "motivo": c.motivo, "vigente": c.revocado_en is None and c.reemplazado_en is None}


@router.get("/personas/{pid}")
async def persona(pid: uuid.UUID, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    p, rol = acceso_persona(ctx, pid)
    d = vivo.persona_para(rol, ctx.usuario_id, p)
    assert d is not None
    pm = await s.get(PersonaMayor, pid)
    hist = []
    for h in (pm.historial_organizaciones if pm else []) or []:
        org = vivo.orgs.get(uuid.UUID(h["organizacion_id"]))
        hist.append({**h, "nombre": org.nombre if org else "", "tipo": org.tipo if org else ""})
    vig = await servicios.consentimiento_vigente(s, pid)
    vinculos = []
    if rol != ROL_VINCULADO:
        for v in vivo.vinculos_de(pid):
            vinculos.append({"usuario_id": str(v.usuario_id), "nombre": vivo.usuarios.get(v.usuario_id, ""),
                             "parentesco": v.parentesco, "conexion_familia_activa": v.conexion_familia_activa,
                             "recibe_criticas": v.recibe_criticas})
    q = select(Alerta).where(Alerta.persona_id == pid).order_by(Alerta.abierta_en.desc()).limit(20)
    recientes = [x for a in (await s.execute(q)).scalars() if (x := vivo.alerta_para(rol, ctx.usuario_id, vivo.alerta_dict(a)))]
    s.add(Auditoria(ts=ahora(), actor=str(ctx.usuario_id), actor_nombre=ctx.nombre, accion="ver_persona", persona_id=pid,
                    organizacion_id=p.org_id, detalle={"rol": rol}))
    await s.commit()
    org = vivo.orgs[p.org_id]
    permisos = puede(rol)
    if rol == ROL_VINCULADO:
        permisos["gestionar_consentimiento"] = vig is not None and es_representante(ctx, pid)
    return {**d, "rol": rol, "puede": permisos, "historial_organizaciones": hist,
            "consentimiento": _consent_dict(vig) if vig else None, "vinculos": vinculos, "alertas_recientes": recientes,
            "fuente_info": FUENTE_INFO.get(p.fuente or ""), "capacidades": CAPACIDADES.get(p.fuente or "", {}),
            "sitio": org.resumen()["sitio"] if rol != ROL_VINCULADO else {"nombre": org.sitio_nombre, "comuna": org.comuna},
            "umbrales": {k: p.umbral(k) for k in umbrales_default()},
            "plan": {"nombre": org.plan, **plan_cfg(org.plan)}}


@router.get("/personas/{pid}/eventos")
async def eventos(pid: uuid.UUID, tipo: str | None = None, subtipo: str | None = None, desde: datetime | None = None,
                  hasta: datetime | None = None, limite: int = Query(200, ge=1, le=2000), ctx: Ctx = Depends(usuario_actual),
                  s: AsyncSession = Depends(get_session)) -> list[dict]:
    p, rol = acceso_persona(ctx, pid)
    autorizados = [t for t, alcance in ALCANCE_POR_TIPO.items() if alcance in p.alcances]
    q = select(Evento).where(Evento.persona_id == pid, Evento.tipo.in_(autorizados))
    if tipo:
        q = q.where(Evento.tipo == tipo)
    if subtipo:
        q = q.where(Evento.subtipo == subtipo)
    if desde:
        q = q.where(Evento.ts >= desde)
    if hasta:
        q = q.where(Evento.ts < hasta)
    if rol == ROL_VINCULADO:
        q = q.where(Evento.tipo != "ubicacion")
    filas = (await s.execute(q.order_by(Evento.ts.desc()).limit(limite))).scalars().all()
    out = []
    for e in filas:
        d = {"id": str(e.id), "tipo": e.tipo, "subtipo": e.subtipo, "valor": e.valor, "unidad": e.unidad, "zona": e.zona,
             "lat": e.lat, "lon": e.lon, "precision_m": e.precision_m, "ts": iso(e.ts), "recibido_en": iso(e.recibido_en),
             "latencia_s": (e.recibido_en - e.ts).total_seconds(), "fuente": e.fuente}
        if rol == ROL_VINCULADO:
            d.update(lat=None, lon=None, zona=None, precision_m=None)
        out.append(d)
    return out


_METRICA = {"fc": "fc", "spo2": "spo2", "pasos": "pasos", "sueno": "sueno_min"}
_DIAS = {"24h": 1, "7d": 7, "30d": 30}


def _hace_dias(n: int) -> datetime:
    """Medianoche local de hace `n` días (0 = hoy)."""
    return inicio_dia_local(ahora().astimezone(tz_local()).date() - timedelta(days=n))


def _autoriza(p: PersonaVivo, subtipo: str) -> bool:
    return ALCANCE_POR_TIPO[tipo_de_subtipo(subtipo)] in p.alcances


@router.get("/personas/{pid}/tendencias")
async def tendencias(pid: uuid.UUID, metrica: Literal["fc", "spo2", "pasos", "sueno"] = "fc",
                     rango: Literal["24h", "7d", "30d"] = "24h", ctx: Ctx = Depends(usuario_actual),
                     s: AsyncSession = Depends(get_session)) -> dict:
    p, _ = acceso_persona(ctx, pid)
    org = vivo.orgs[p.org_id]
    t = ahora()
    dias_plan = plan_cfg(org.plan).get("historial_dias", 365)
    limitado = _DIAS[rango] > dias_plan
    # Horas y días completos: con "ahora menos 7 días" la primera barra traía solo un pedazo del día.
    desde = (t.replace(minute=0, second=0, microsecond=0) - timedelta(hours=23) if rango == "24h"
             else _hace_dias(min(_DIAS[rango], dias_plan) - 1))
    sub = _METRICA[metrica]
    autorizado = _autoriza(p, sub)
    filas = (await s.execute(select(Evento.ts, Evento.valor).where(Evento.persona_id == pid, Evento.subtipo == sub,
                                                                   Evento.ts >= desde).order_by(Evento.ts))).all() if autorizado else []
    tz = tz_local()
    grupos: dict[datetime, list[float]] = defaultdict(list)
    for ts, v in filas:
        if v is None:
            continue
        loc = ts.astimezone(tz)
        clave = loc.replace(minute=0, second=0, microsecond=0) if rango == "24h" else loc.replace(hour=0, minute=0, second=0, microsecond=0)
        grupos[clave].append(float(v))
    puntos = []
    for k in sorted(grupos):
        vals = grupos[k]
        valor = sum(vals) if metrica == "pasos" else (vals[-1] if metrica == "sueno" else mean(vals))
        puntos.append({"t": k.isoformat(), "valor": round(valor, 1), "min": min(vals), "max": max(vals), "n": len(vals)})
    valores = [pt["valor"] for pt in puntos]
    # El día en curso todavía no termina: contarlo bajaría el promedio diario de pasos.
    hoy = t.astimezone(tz).date().isoformat()
    cerrados = [pt["valor"] for pt in puntos if not pt["t"].startswith(hoy)] if metrica == "pasos" and rango != "24h" else []
    umbrales = {}
    if metrica == "fc":
        umbrales = {"alto": p.umbral("fc_alta_bpm"), "bajo": p.umbral("fc_baja_bpm")}
    elif metrica == "spo2":
        umbrales = {"atencion": p.umbral("spo2_atencion_pct"), "critica": p.umbral("spo2_critica_pct")}
    elif metrica == "sueno":
        umbrales = {"referencia": 300}
    disponible = True
    if metrica == "sueno":
        disponible = CAPACIDADES.get(p.fuente or "", {}).get("sueno", {}).get("nivel", "no") != "no"
    return {"metrica": metrica, "rango": rango, "unidad": {"fc": "bpm", "spo2": "%", "pasos": "pasos", "sueno": "min"}[metrica],
            "puntos": puntos, "resumen": {"promedio": round(mean(cerrados or valores), 1) if valores else None,
                                          "min": min(valores) if valores else None, "max": max(valores) if valores else None,
                                          "ultimo": valores[-1] if valores else None},
            "umbrales": umbrales, "limitado_por_plan": limitado, "historial_dias": dias_plan, "disponible": disponible,
            "autorizado": autorizado}


@router.get("/personas/{pid}/insights")
async def insights(pid: uuid.UUID, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> list[dict]:
    """Insights simples, en lenguaje humano (sección 14.3). No son diagnósticos."""
    p, _ = acceso_persona(ctx, pid)
    t = ahora()
    out: list[dict] = []
    hoy = t.astimezone(tz_local()).date()
    suenos = (await s.execute(select(Evento.valor, Evento.ts).where(Evento.persona_id == pid, Evento.subtipo == "sueno_min",
                                                                    Evento.valor.is_not(None), Evento.ts >= _hace_dias(7))
                              .order_by(Evento.ts.desc()))).all() if _autoriza(p, "sueno_min") else []
    # Sin una noche reciente no se puede hablar de "anoche" ni de "las últimas noches".
    ultima = suenos[0].ts.astimezone(tz_local()).date() if suenos else None
    if ultima is None or ultima < hoy - timedelta(days=1):
        suenos = []
    cortas = 0
    for v, _ in suenos:
        if v < 300:
            cortas += 1
        else:
            break
    if cortas >= 3:
        out.append({"tipo": "sueno", "tono": "atencion",
                    "texto": f"{p.nombres.split()[0]} durmió menos de 5 horas las últimas {cortas} noches.",
                    "sugerencia": "Conversen sobre cómo está durmiendo; si sigue así, coméntalo con su médico."})
    elif suenos and ultima == hoy:
        out.append({"tipo": "sueno", "tono": "ok",
                    "texto": f"Anoche durmió {int(suenos[0][0] // 60)} h {int(suenos[0][0] % 60)} min."})
    filas = (await s.execute(select(Evento.ts, Evento.valor).where(Evento.persona_id == pid, Evento.subtipo == "pasos",
                                                                   Evento.ts >= _hace_dias(7)))).all() if _autoriza(p, "pasos") else []
    por_dia: dict = defaultdict(float)
    for ts, v in filas:
        por_dia[ts.astimezone(tz_local()).date()] += v or 0
    previos = [v for d, v in por_dia.items() if d != hoy]
    pasos_hoy = p.pasos_de_hoy()
    if previos:
        prom = mean(previos)
        hora = t.astimezone(tz_local()).hour
        esperado = prom * min(1.0, max(0.1, (hora - 7) / 13)) if hora >= 7 else 0
        if esperado > 200:
            ratio = pasos_hoy / esperado
            texto = (f"Hoy lleva {pasos_hoy:,} pasos".replace(",", ".") +
                     (", parecido a un día normal." if 0.7 <= ratio <= 1.3 else
                      (", más activo que de costumbre." if ratio > 1.3 else ", menos de lo habitual a esta hora.")))
            out.append({"tipo": "pasos", "tono": "ok" if ratio >= 0.7 else "info", "texto": texto})
    if p.fuente in ("health_connect", "healthkit") and p.ultimo_dato:
        mins = int((t - p.ultimo_dato).total_seconds() // 60)
        out.append({"tipo": "sincronizacion", "tono": "info" if mins < 60 else "atencion",
                    "texto": f"El teléfono envía los datos en lote: la última medición es de hace {_duracion(mins)}."})
    return out


def _duracion(mins: int) -> str:
    """«25 min», «2 h», «11 h 44 min», «3 días»: como lo diría una persona, no en minutos crudos."""
    if mins < 60:
        return f"{mins} min"
    if mins < 48 * 60:
        h, m = divmod(mins, 60)
        return f"{h} h {m} min" if m else f"{h} h"
    return f"{mins // (24 * 60)} días"


# ------------------------------------------------------------------------------------------ alertas


@router.post("/alertas/{aid}/reconocer")
async def reconocer(aid: uuid.UUID, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    a = await s.get(Alerta, aid)
    if a is None:
        raise HTTPException(404, "Esta alerta ya no está. Puede que otra persona la haya resuelto.")
    rol = exigir(ctx, a.organizacion_id, GESTIONA_ALERTAS, "Tu rol no puede reconocer alertas")
    async with candado:
        await al.al_dia(s, a)
        d = await al.reconocer(s, a, ctx.usuario_id, ctx.nombre)
        await s.commit()
    await vivo.emitir_pendientes()
    return vivo.alerta_para(rol, ctx.usuario_id, d) or {}


@router.post("/alertas/{aid}/resolver")
async def resolver(aid: uuid.UUID, body: ResolverIn, ctx: Ctx = Depends(usuario_actual),
                   s: AsyncSession = Depends(get_session)) -> dict:
    a = await s.get(Alerta, aid)
    if a is None:
        raise HTTPException(404, "Esta alerta ya no está. Puede que otra persona la haya resuelto.")
    rol = exigir(ctx, a.organizacion_id, GESTIONA_ALERTAS, "Tu rol no puede resolver alertas")
    async with candado:
        await al.al_dia(s, a)
        d = await al.resolver(s, a, ctx.usuario_id, ctx.nombre, body.tipo, body.nota)
        await s.commit()
    await vivo.emitir_pendientes()
    return vivo.alerta_para(rol, ctx.usuario_id, d) or {}


# ------------------------------------------------------------------------------------------ consentimiento


@router.get("/personas/{pid}/consentimientos")
async def consentimientos(pid: uuid.UUID, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    puede_editar = await _puede_consentir(ctx, s, pid)
    if not puede_editar:
        acceso_persona(ctx, pid)
    vs = (await s.execute(select(Consentimiento).where(Consentimiento.persona_id == pid)
                          .order_by(Consentimiento.version.desc()))).scalars().all()
    vig = next((c for c in vs if c.revocado_en is None and c.reemplazado_en is None), None)
    return {"persona_id": str(pid), "versiones": [_consent_dict(c) for c in vs], "vigente": _consent_dict(vig) if vig else None,
            "alcances_posibles": list(ALCANCES), "puede_editar": puede_editar}


async def _puede_consentir(ctx: Ctx, s: AsyncSession, pid: uuid.UUID) -> bool:
    """El representante decide aunque haya retirado todo: si no, no podría volver a otorgar (D-051)."""
    p = persona_viva(pid)
    if ctx.roles.get(p.org_id) in GESTIONA_CONSENTIMIENTO:
        return True
    return pid in ctx.vinculos and es_representante(ctx, pid)


async def _exigir_consentir(ctx: Ctx, s: AsyncSession, pid: uuid.UUID) -> None:
    if not await _puede_consentir(ctx, s, pid):
        acceso_persona(ctx, pid)
        raise prohibido("Solo la dirección, el cuidador principal o el representante pueden cambiar el consentimiento")


@router.post("/personas/{pid}/consentimientos")
async def nuevo_consentimiento(pid: uuid.UUID, body: ConsentimientoIn, ctx: Ctx = Depends(usuario_actual),
                               s: AsyncSession = Depends(get_session)) -> dict:
    await _exigir_consentir(ctx, s, pid)
    async with candado:
        c = await servicios.nueva_version(s, pid, body.otorgado_por, list(body.alcances), body.representante.model_dump(exclude_none=True) if body.representante else None,
                                          str(ctx.usuario_id), ctx.nombre, body.motivo)
        await s.commit()
    await vivo.emitir_pendientes()
    return _consent_dict(c)


@router.post("/consentimientos/{cid}/revocar")
async def revocar(cid: uuid.UUID, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    c = await s.get(Consentimiento, cid)
    if c is None:
        raise HTTPException(404, "No encontramos ese consentimiento. Recarga la página para ver la versión vigente.")
    await _exigir_consentir(ctx, s, c.persona_id)
    async with candado:
        await servicios.revocar(s, c, str(ctx.usuario_id), ctx.nombre)
        await s.commit()
    await vivo.emitir_pendientes()
    return _consent_dict(c)


# ------------------------------------------------------------------------------------------ traslado


@router.post("/personas/{pid}/traslado")
async def iniciar_traslado(pid: uuid.UUID, body: TrasladoIn, ctx: Ctx = Depends(usuario_actual),
                           s: AsyncSession = Depends(get_session)) -> dict:
    p, rol = acceso_persona(ctx, pid)
    if rol != "cuidador_principal":
        raise prohibido("Solo el cuidador principal puede iniciar un traslado")
    destino = await resolver_org(s, body.org_destino)
    async with candado:
        tr = await servicios.solicitar_traslado(s, pid, destino, ctx.usuario_id, ctx.nombre, body.nota)
        await s.commit()
    await vivo.emitir_pendientes()
    return {"id": str(tr.id), "estado": tr.estado, "destino": destino.nombre}


@router.post("/traslados/{tid}/aceptar")
async def aceptar_traslado(tid: uuid.UUID, body: AceptarTrasladoIn, ctx: Ctx = Depends(usuario_actual),
                           s: AsyncSession = Depends(get_session)) -> dict:
    tr = await s.get(Traslado, tid)
    if tr is None:
        raise HTTPException(404, "No encontramos esa solicitud de traslado. Puede que la hayan retirado.")
    exigir(ctx, tr.org_destino_id, {"director"}, "Solo la dirección de la residencia de destino puede aceptar")
    async with candado:
        p = await servicios.aceptar_traslado(s, tr, ctx.usuario_id, ctx.nombre, body.habitacion_id, body.cama,
                                             body.reconfirmar_consentimiento)
        await s.commit()
    await vivo.emitir_pendientes()
    return {"id": str(tr.id), "estado": tr.estado, "persona_id": str(p.id)}


@router.post("/traslados/{tid}/rechazar")
async def rechazar_traslado(tid: uuid.UUID, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    tr = await s.get(Traslado, tid)
    if tr is None:
        raise HTTPException(404, "No encontramos esa solicitud de traslado. Puede que la hayan retirado.")
    exigir(ctx, tr.org_destino_id, {"director"})
    async with candado:
        await servicios.rechazar_traslado(s, tr, ctx.usuario_id, ctx.nombre)
        await s.commit()
    await vivo.emitir_pendientes()
    return {"id": str(tr.id), "estado": tr.estado}


@router.post("/traslados/{tid}/retirar")
async def retirar_traslado(tid: uuid.UUID, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    tr = await s.get(Traslado, tid)
    if tr is None:
        raise HTTPException(404, "No encontramos esa solicitud de traslado.")
    exigir(ctx, tr.org_origen_id, {"cuidador_principal"}, "Solo el cuidador principal puede retirar la solicitud")
    async with candado:
        await servicios.retirar_traslado(s, tr, ctx.usuario_id, ctx.nombre)
        await s.commit()
    await vivo.emitir_pendientes()
    return {"id": str(tr.id), "estado": tr.estado}


# ------------------------------------------------------------------------------------------ vínculo familiar


@router.patch("/personas/{pid}/vinculo")
async def configurar_vinculo(pid: uuid.UUID, body: VinculoConfigIn, ctx: Ctx = Depends(usuario_actual),
                             s: AsyncSession = Depends(get_session)) -> dict:
    """El familiar configura si recibe críticas; activar la Conexión Familia (demo: sin cobro)."""
    v = (await s.execute(select(VinculoFamiliar).where(VinculoFamiliar.usuario_id == ctx.usuario_id,
                                                       VinculoFamiliar.persona_id == pid))).scalar_one_or_none()
    if v is None:
        raise HTTPException(404, "No tienes un vínculo con esta persona. Pide a su cuidador principal que te invite.")
    if body.recibe_criticas is not None:
        v.recibe_criticas = body.recibe_criticas
    if body.conexion_familia_activa is not None:
        v.conexion_familia_activa = body.conexion_familia_activa
    p = vivo.personas.get(pid)
    s.add(Auditoria(ts=ahora(), actor=str(ctx.usuario_id), actor_nombre=ctx.nombre, accion="configurar_vinculo",
                    persona_id=pid, organizacion_id=p.org_id if p else None, detalle=body.model_dump(exclude_none=True)))
    await s.commit()
    for x in vivo.vinculos:
        if x.usuario_id == ctx.usuario_id and x.persona_id == pid:
            x.recibe_criticas, x.conexion_familia_activa = v.recibe_criticas, v.conexion_familia_activa
    for sub in vivo.suscriptores:
        if sub.usuario_id == ctx.usuario_id and sub.personas is not None:
            sub.personas.add(pid)
    vivo.encolar(None, {"t": "_recargar"})  # los vínculos no viajan por partes a las otras instancias
    if p:
        vivo.encolar_persona(p)
    await vivo.emitir_pendientes()
    return {"recibe_criticas": v.recibe_criticas, "conexion_familia_activa": v.conexion_familia_activa}


# ------------------------------------------------------------------------------------------ plano y dispositivos


@router.get("/sitios/{sid}/plano")
async def get_plano(sid: uuid.UUID, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    sitio = await s.get(Sitio, sid)
    if sitio is None:
        raise HTTPException(404, "Sitio no encontrado")
    exigir(ctx, sitio.organizacion_id, {"director", "cuidador"})
    plano = (await s.execute(select(Plano).where(Plano.sitio_id == sid))).scalar_one_or_none()
    return {"sitio_id": str(sid), "plano": plano.json if plano else None,
            "actualizado_en": iso(plano.actualizado_en) if plano else None}


# El gemelo dibuja el terreno entero en cada pantalla del turno: una medida absurda lo dejaría pegado para todos.
_MAX_LADO_M, _MAX_COORD_M = 200, 500
_TIPOS_ZONA = {"habitacion", "comedor", "estar", "enfermeria", "banos", "pasillo", "hall", "patio"}


def _lista_de_objetos(pl: dict, clave: str) -> list[dict] | None:
    v = pl.get(clave) or []
    return v if isinstance(v, list) and all(isinstance(x, dict) for x in v) else None


def _error_medidas(z: dict) -> str | None:
    medidas = [z.get(k) for k in ("x", "y", "w", "h")]
    if not all(isinstance(m, int | float) and not isinstance(m, bool) and math.isfinite(m) for m in medidas):
        return "faltan medidas"
    x, y, w, h = medidas
    if w < 1 or h < 1:
        return "mide menos de 1 m"
    if max(w, h) > _MAX_LADO_M or max(abs(x), abs(y)) > _MAX_COORD_M:
        return f"es demasiado grande o está demasiado lejos (máximo {_MAX_LADO_M} m por lado)"
    return None


MAX_PLANO = {"pisos": 20, "zonas": 400, "beacons": 1000, "exterior": 100}


def validar_plano(pl: Any) -> list[str]:
    """Todo lo que leen el gemelo y las reglas tiene que venir con la forma esperada."""
    if not isinstance(pl, dict):
        return ["El plano no tiene el formato esperado"]
    listas = {k: _lista_de_objetos(pl, k) for k in ("pisos", "zonas", "beacons", "exterior")}
    if malas := [k for k, v in listas.items() if v is None]:
        return [f"El plano trae {k} con un formato que no reconocemos" for k in malas]
    if grandes := [k for k, v in listas.items() if len(v or []) > MAX_PLANO[k]]:
        return [f"El plano admite hasta {MAX_PLANO[k]} {k}" for k in grandes]
    errores = []
    pisos = {p["id"] for p in listas["pisos"] or [] if isinstance(p.get("id"), str)}
    if not pisos:
        errores.append("El plano necesita al menos un piso")
    ids: set[str] = set()
    for z in listas["zonas"] or []:
        zid = z.get("id")
        if not isinstance(zid, str) or not zid or zid in ids:
            errores.append(f"Zona sin id o repetida: {zid!r}"[:120])
            continue
        ids.add(zid)
        if len(zid) > 16:  # largo de la columna donde se guarda la pieza de cada residente
            errores.append(f"{zid[:16]}…: el id es demasiado largo")
        if not isinstance(z.get("nombre"), str) or not z["nombre"].strip():
            errores.append(f"{zid}: falta el nombre")
        elif len(z["nombre"]) > 60:
            errores.append(f"{zid}: el nombre puede tener hasta 60 letras")
        if not isinstance(z.get("tipo"), str) or z["tipo"] not in _TIPOS_ZONA:
            errores.append(f"{zid}: tipo inválido {z.get('tipo')!r}")
        if not isinstance(z.get("piso"), str) or z["piso"] not in pisos:
            errores.append(f"{zid}: piso desconocido")
        if malo := _error_medidas(z):
            errores.append(f"{zid}: {malo}")
        camas = z.get("camas") or []
        if not isinstance(camas, list) or not all(isinstance(c, str) for c in camas):
            errores.append(f"{zid}: camas con un formato que no reconocemos")
    for e in listas["exterior"] or []:
        eid = e.get("id")
        if not isinstance(eid, str) or not eid or eid in ids or not isinstance(e.get("nombre"), str):
            errores.append(f"Exterior sin id, sin nombre o repetido: {eid!r}")
            continue
        ids.add(eid)
        if malo := _error_medidas(e):
            errores.append(f"{eid}: {malo}")
    if any(not isinstance(b.get("id"), str) or not isinstance(b.get("zona"), str) for b in listas["beacons"] or []):
        errores.append("Hay un beacon sin id o sin zona")
    elif perdidos := [b["id"] for b in listas["beacons"] or [] if b["zona"] not in ids]:
        errores.append(f"Hay beacons en una zona que no existe: {', '.join(perdidos)}")
    return errores


def _camas(pl: dict | None) -> set[tuple[str, str | None]]:
    """Piezas (con cama None) y camas del plano."""
    return {(z["id"], c) for z in (pl or {}).get("zonas") or [] for c in (None, *(z.get("camas") or []))}


def residentes_sin_pieza(org_id: uuid.UUID, nuevo: dict) -> list[str]:
    """Guardar el plano no puede dejar a alguien viviendo en una pieza o cama que ya no existe."""
    quitadas = _camas(vivo.orgs[org_id].plano) - _camas(nuevo)
    nombres = {z["id"]: z["nombre"] for z in (vivo.orgs[org_id].plano or {}).get("zonas") or []}
    return [f"No puedes quitar {nombres[p.habitacion]}{f', cama {p.cama}' if (p.habitacion, None) not in quitadas else ''}: "
            f"ahí vive {p.nombre_corto}"
            for p in vivo.personas_de(org_id) if (p.habitacion, p.cama) in quitadas or (p.habitacion, None) in quitadas]


@router.put("/sitios/{sid}/plano")
async def put_plano(sid: uuid.UUID, body: dict, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    sitio = await s.get(Sitio, sid)
    if sitio is None:
        raise HTTPException(404, "Sitio no encontrado")
    exigir(ctx, sitio.organizacion_id, {"director"}, "Solo la dirección puede editar el plano")
    plano_json = body.get("plano", body)
    if errores := validar_plano(plano_json):
        raise HTTPException(422, {"errores": errores[:20]})
    # Revisar la versión y guardar van juntos: dos personas guardando a la vez pasarían ambas la revisión.
    async with candado:
        res = await _guardar_plano(s, sitio, plano_json, body.get("base"), ctx)
    await vivo.emitir_pendientes()
    return res


async def _guardar_plano(s: AsyncSession, sitio: Sitio, plano_json: dict, base: Any, ctx: Ctx) -> dict:
    if sitio.organizacion_id in vivo.orgs and (errores := residentes_sin_pieza(sitio.organizacion_id, plano_json)):
        raise HTTPException(409, {"errores": errores})
    plano = (await s.execute(select(Plano).where(Plano.sitio_id == sitio.id).execution_options(populate_existing=True))).scalar_one_or_none()
    # `base`: versión de la que partió quien edita. Si ya no es la vigente, otra persona guardó entremedio y pisarla
    # borraría su trabajo sin que nadie se entere.
    actual = (plano.json.get("version") if plano else None) or 0
    if base is not None and plano is not None and base != (actual or 1):
        raise HTTPException(409, "Otra persona guardó el plano mientras lo editabas. Revisa la versión nueva antes de guardar la tuya.")
    plano_json = {**plano_json, "version": (actual if isinstance(actual, int) else 1) + 1}
    if plano is None:
        plano = Plano(id=uuid.uuid4(), sitio_id=sitio.id, json=plano_json, actualizado_en=ahora())
        s.add(plano)
        sitio.plano_id = plano.id
    else:
        plano.json, plano.actualizado_en = plano_json, ahora()
    s.add(Auditoria(ts=ahora(), actor=str(ctx.usuario_id), actor_nombre=ctx.nombre, accion="editar_plano",
                    organizacion_id=sitio.organizacion_id,
                    detalle={"zonas": len(plano_json.get("zonas", [])), "pisos": len(plano_json.get("pisos", []))}))
    await s.commit()
    org = vivo.orgs.get(sitio.organizacion_id)
    if org:
        org.plano = plano_json
        org.beacons = {b["id"]: b["zona"] for b in plano_json.get("beacons", [])}
    vivo.encolar(sitio.organizacion_id, {"t": "plano", "plano": plano_json})
    return {"ok": True, "version": plano_json["version"], "actualizado_en": iso(plano.actualizado_en)}


@router.post("/dispositivos")
async def crear_dispositivo(body: DispositivoIn, ctx: Ctx = Depends(usuario_actual), s: AsyncSession = Depends(get_session)) -> dict:
    if body.persona_id is None:
        raise HTTPException(422, "Indica a quién se asigna el reloj")
    p, rol = acceso_persona(ctx, body.persona_id)
    if rol not in GESTIONA_DISPOSITIVOS:
        raise prohibido("Tu rol no puede gestionar dispositivos")
    async with candado:
        existe = (await s.execute(select(Dispositivo).where(Dispositivo.fuente == body.fuente,
                                                            Dispositivo.id_externo == body.id_externo))).scalar_one_or_none()
        if existe is not None and existe.organizacion_id not in (None, p.org_id):
            # Quien solo conoce el número no puede llevarse el reloj: las alertas de su dueño se irían con él.
            raise HTTPException(409, "Ese reloj ya está registrado en otra organización. Revisa el número o pide que lo liberen.")
        anterior = existe.persona_id if existe is not None and existe.persona_id != p.id else None
        cambia = existe is None or existe.persona_id != p.id
        for viejo in (await s.execute(select(Dispositivo).where(Dispositivo.persona_id == p.id))).scalars():
            if existe is None or viejo.id != existe.id:
                viejo.persona_id, viejo.estado = None, "no_usado"
        if existe is None:
            existe = Dispositivo(id=uuid.uuid4(), fuente=body.fuente, id_externo=body.id_externo,
                                 modelo_ficticio=body.modelo_ficticio or FUENTE_INFO[body.fuente]["modelo"], estado="activo")
            s.add(existe)
        existe.organizacion_id = p.org_id
        if cambia:
            # Reloj que cambia de persona: lo último que mandó es de quien lo usaba antes.
            existe.persona_id, existe.estado = p.id, "activo"
            existe.ultima_senal = existe.bateria = existe.en_muneca = None
            for afectada in (anterior, p.id):
                if afectada in vivo.personas:
                    await al.cerrar_del_reloj(s, vivo.personas[afectada], "Se cambió el reloj")
        s.add(Auditoria(ts=ahora(), actor=str(ctx.usuario_id), actor_nombre=ctx.nombre, accion="asignar_dispositivo",
                        persona_id=p.id, organizacion_id=p.org_id, detalle={"fuente": body.fuente, "id_externo": body.id_externo}))
        await s.commit()
        for afectada in (anterior, p.id):
            if afectada is not None:
                await vivo.recargar_persona(s, afectada)
                vivo.encolar_persona(vivo.personas[afectada])
    await vivo.emitir_pendientes()
    return {"id": str(existe.id), "fuente": existe.fuente, "id_externo": existe.id_externo, "persona_id": str(p.id)}


_ = (Organizacion,)
