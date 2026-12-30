"""Ingesta: adaptador → normalizador → guardia de consentimiento → persistencia → reglas → estado en vivo.

Toda la ingesta pasa por un único `asyncio.Lock`: el orden de los eventos es determinista (las reglas con
ventana dependen de él) y SQLite no sufre con escrituras concurrentes. A la escala del MVP sobra.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..adapters.base import adaptador_para
from ..core.config import settings
from ..core.db import sessionmaker
from ..core.tiempo import ahora, tz_local
from ..domain.catalogo import ALCANCE_POR_TIPO
from ..domain.models import Auditoria, Dispositivo, Evento
from ..domain.schemas import EventoCrudoNormalizable, ResultadoIngesta, VestaEvento
from ..live.estado import PersonaVivo, vivo
from ..rules import motor
from .normalizador import es_atrasada, normalizar

log = logging.getLogger("vesta.ingesta")
candado = asyncio.Lock()


async def ingerir(fuente: str, payload: Any, recibido_en: datetime | None = None) -> ResultadoIngesta:
    """Punto de entrada de los 4 transportes. Lanza `AdaptadorError` si el payload no se entiende."""
    recibido = recibido_en or ahora()
    crudos = adaptador_para(fuente).parse(payload, recibido)
    async with candado:
        async with sessionmaker()() as s:
            res, latencias = await procesar(s, crudos)
            await s.commit()
        await vivo.emitir_pendientes()
    if settings().demo_mode:
        vivo.registrar_crudo(fuente, payload, recibido, res.model_dump(), latencias)
    return res


async def procesar(s: AsyncSession, crudos: list[EventoCrudoNormalizable]) -> tuple[ResultadoIngesta, list[float]]:
    res = ResultadoIngesta(recibidos=len(crudos))
    latencias: list[float] = []
    tocados: dict[uuid.UUID, PersonaVivo] = {}
    mas_nuevo: dict[uuid.UUID, tuple[datetime, datetime]] = {}  # persona → (ts más nuevo del lote, recibido)
    en_lote: set[tuple[str, str]] = set()
    for crudo in sorted(crudos, key=lambda c: c.ts):  # un lote puede venir desordenado
        disp = vivo.dispositivo(crudo.fuente, crudo.dispositivo_externo)
        if disp is None or disp[1] is None or disp[1] not in vivo.personas:
            res.dispositivo_desconocido += 1
            continue
        disp_id, pid = disp
        p = vivo.personas[pid]
        org = vivo.orgs[p.org_id]
        normalizados = normalizar(org, p, crudo)
        res.descartados += not normalizados
        for ev, zona, dentro in normalizados:
            clave = (ev.fuente, ev.id_externo)
            if clave in en_lote or vivo.visto(*clave) or await _existe(s, *clave):
                res.duplicados += 1
                continue
            en_lote.add(clave)
            alcance = ALCANCE_POR_TIPO[ev.tipo]
            # Guardia de consentimiento (8.1.3): sin alcance vigente el evento no existe.
            if p.consentimiento_id is None or alcance not in p.alcances:
                res.rechazados_consentimiento += 1
                s.add(Auditoria(ts=ahora(), actor="sistema", accion="evento_rechazado_consentimiento", persona_id=p.id,
                                organizacion_id=p.org_id,
                                detalle={"fuente": ev.fuente, "tipo": ev.tipo, "subtipo": ev.subtipo, "alcance": alcance}))
                vivo.marcar_visto(*clave)
                continue
            ubic_ok = "ubicacion" in p.alcances
            ve = VestaEvento(
                id=uuid.uuid4(), persona_id=p.id, dispositivo_id=disp_id, fuente=ev.fuente, id_externo=ev.id_externo,
                tipo=ev.tipo, subtipo=ev.subtipo, valor=ev.valor, unidad=ev.unidad,
                lat=ev.lat if ubic_ok else None, lon=ev.lon if ubic_ok else None,
                precision_m=ev.precision_m if ubic_ok else None, zona=zona if ubic_ok else None,
                ts=ev.ts, recibido_en=ev.recibido_en, consentimiento_id=p.consentimiento_id,
                crudo=ev.crudo if settings().demo_mode else None,
            )
            if ev.fuente == "generic_4g" and ev.subtipo == "pasos" and ve.valor is not None:
                ve.valor = _pasos_incrementales(p, ve)
            s.add(Evento(**ve.model_dump()))
            vivo.marcar_visto(*clave)
            res.aceptados += 1
            latencias.append(max(0.0, (ve.recibido_en - ve.ts).total_seconds()))
            await motor.senal_recibida(s, p)
            # Un dato más viejo que el que ya tenemos queda en el historial, pero no cambia el presente ni alerta (D-050).
            if _actualizar_vivo(p, ve, dentro if ubic_ok else None):
                res.alertas.extend(await motor.evaluar(s, p, ve))
            vivo.encolar(p.org_id, {"t": "evento", "persona_id": str(p.id), "evento": ve.model_dump(mode="json")}, p.id)
            tocados[p.id] = p
            previo = mas_nuevo.get(p.id)
            if previo is None or ve.ts > previo[0]:
                mas_nuevo[p.id] = (ve.ts, ve.recibido_en)
    for p in tocados.values():
        ts_max, recibido = mas_nuevo[p.id]
        if p.ultima_senal is None or recibido >= p.ultima_senal:
            # Retraso del lote: cuánto tardó en llegar el dato más nuevo (25 min en S07).
            p.latencia_s = max(0.0, (recibido - ts_max).total_seconds())
        if p.dispositivo_id:
            d = await s.get(Dispositivo, p.dispositivo_id)
            if d is not None:
                d.ultima_senal, d.bateria, d.en_muneca = p.ultima_senal, p.bateria, p.en_muneca
                if not p.sin_datos:
                    d.estado = "activo"
        vivo.encolar_persona(p)
    return res, latencias


async def _existe(s: AsyncSession, fuente: str, id_externo: str) -> bool:
    q = select(Evento.id).where(Evento.fuente == fuente, Evento.id_externo == id_externo).limit(1)
    return (await s.execute(q)).first() is not None


def _pasos_incrementales(p: PersonaVivo, ev: VestaEvento) -> float:
    """El reloj genérico informa los pasos acumulados del día; Vesta guarda incrementos (SUPUESTO)."""
    dia = ev.ts.astimezone(tz_local()).date()
    acumulado = float(ev.valor or 0)
    if p.pasos_dia != dia:
        return acumulado
    return max(0.0, acumulado - p.pasos_hoy)


def _actualizar_vivo(p: PersonaVivo, ev: VestaEvento, dentro: bool | None) -> bool:
    """Falso si el evento es más viejo que lo último que se sabe de lo mismo (los SOS y caídas siempre cuentan)."""
    vigente = True
    if p.ultima_senal is None or ev.recibido_en > p.ultima_senal:
        p.ultima_senal = ev.recibido_en
    if p.ultimo_dato is None or ev.ts > p.ultimo_dato:
        p.ultimo_dato = ev.ts
    sub, v = ev.subtipo, ev.valor
    if sub == "fc" and v is not None:
        if vigente := p.fc_ts is None or ev.ts >= p.fc_ts:
            p.fc, p.fc_ts = v, ev.ts
    elif sub == "spo2" and v is not None:
        if vigente := p.spo2_ts is None or ev.ts >= p.spo2_ts:
            p.spo2, p.spo2_ts = v, ev.ts
    elif sub == "pasos" and v is not None:
        dia = ev.ts.astimezone(tz_local()).date()
        if p.pasos_dia != dia and (p.pasos_dia is None or dia > p.pasos_dia):
            p.pasos_hoy, p.pasos_dia = 0, dia
        if dia == p.pasos_dia:
            p.pasos_hoy += int(v)
    elif sub == "sueno_min" and v is not None:
        if vigente := p.sueno_ts is None or ev.ts >= p.sueno_ts:
            p.sueno_min, p.sueno_ts = v, ev.ts
    elif sub == "bateria" and v is not None:
        if vigente := p.bateria_ts is None or ev.ts >= p.bateria_ts:
            p.bateria, p.bateria_ts = int(v), ev.ts
    elif sub in ("en_muneca", "fuera_muneca"):
        if vigente := p.muneca_ts is None or ev.ts >= p.muneca_ts:
            p.en_muneca, p.muneca_ts = sub == "en_muneca", ev.ts
    if ev.lat is not None or ev.zona is not None:
        if not es_atrasada(p, ev.ts):
            if ev.zona is not None:
                p.zona = ev.zona
            if ev.lat is not None:
                p.lat, p.lon, p.precision_m = ev.lat, ev.lon, ev.precision_m
            p.pos_ts = ev.ts
            if dentro is not None:
                if dentro is False and p.en_sitio is not False:
                    p.afuera_desde = ev.ts
                elif dentro:
                    p.afuera_desde = None
                p.en_sitio = dentro
    return vigente
