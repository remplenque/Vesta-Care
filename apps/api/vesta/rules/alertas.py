"""Ciclo de vida de las alertas: abrir/actualizar (con deduplicación), reconocer, resolver y escalar."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.tiempo import ahora
from ..domain.catalogo import REGLAS, SEVERIDAD_ORDEN
from ..domain.models import Alerta, Auditoria, Notificacion
from ..live.estado import PersonaVivo, vivo

# Cada evento es un hecho nuevo (otra caída, otro SOS), no una lectura más de lo mismo.
EVENTOS_PUNTUALES = {"R01_SOS", "R02_CAIDA", "R03_FUGA"}


def _titulo(regla: str) -> str:
    return REGLAS.get(regla, {}).get("titulo", regla)


async def abrir_o_actualizar(
    s: AsyncSession,
    p: PersonaVivo,
    regla: str,
    severidad: str,
    ts: datetime,
    evento_id: uuid.UUID | None = None,
    zona: str | None = None,
    detalle: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], str]:
    """Deduplicación (9.1): si ya hay una alerta activa de la misma regla y persona, se actualiza."""
    activa = vivo.alerta_activa(p.id, regla)
    t = ahora()
    if activa:
        a = await s.get(Alerta, uuid.UUID(activa["id"]))
        assert a is not None
        a.actualizada_en = t
        a.repeticiones = (a.repeticiones or 1) + 1
        empeoro = SEVERIDAD_ORDEN[severidad] > SEVERIDAD_ORDEN[a.severidad]
        if empeoro:
            a.severidad = severidad
        # Un hecho nuevo tras reconocer; uno atrasado, de antes de reconocer, ya lo vio el equipo.
        otra_vez = regla in EVENTOS_PUNTUALES and a.estado == "reconocida" and (a.reconocida_en is None or ts > a.reconocida_en)
        pide_atencion = severidad == "critica" and (empeoro or otra_vez)
        if detalle:
            a.detalle = {**(a.detalle or {}), **detalle}
        if pide_atencion:
            # Vuelve a empezar: abierta, sin reconocer, y los 3 min del escalamiento corren desde ahora (D-047).
            if a.estado == "reconocida":
                s.add(Auditoria(ts=t, actor="sistema", accion="reabrir_alerta", persona_id=p.id, organizacion_id=p.org_id,
                                detalle={"alerta_id": str(a.id), "regla": regla,
                                         "reconocida_por": str(a.reconocida_por) if a.reconocida_por else None}))
            a.estado, a.reconocida_por, a.reconocida_en, a.escalada_en = "abierta", None, None, None
            a.detalle = {**(a.detalle or {}), "pide_atencion_desde": t.isoformat()}
        if zona:
            a.zona = zona
        await s.flush()
        d = vivo.alerta_dict(a)
        vivo.alertas[a.id] = d
        vivo.encolar(p.org_id, {"t": "alerta", "accion": "actualizada", "alerta": d}, p.id)
        vivo.encolar_persona(p)
        if pide_atencion:
            await _avisar_familia(s, p, a)
        return d, "actualizada"

    a = Alerta(
        id=uuid.uuid4(), persona_id=p.id, organizacion_id=p.org_id, regla=regla, severidad=severidad, estado="abierta",
        abierta_en=t, actualizada_en=t, evento_origen_id=evento_id, zona=zona, detalle={**(detalle or {}), "ts_evento": ts.isoformat()},
        repeticiones=1,
    )
    s.add(a)
    await s.flush()
    d = vivo.alerta_dict(a)
    vivo.alertas[a.id] = d
    vivo.encolar(p.org_id, {"t": "alerta", "accion": "abierta", "alerta": d}, p.id)
    vivo.encolar_persona(p)
    if severidad == "critica":
        await _avisar_familia(s, p, a)
    return d, "abierta"


async def _avisar_familia(s: AsyncSession, p: PersonaVivo, a: Alerta) -> None:
    """Conexión Familia: los familiares vinculados con permiso reciben las críticas (según su configuración)."""
    if not vivo.orgs[p.org_id].es_eleam:
        return
    if "compartir_familia" not in p.alcances:
        return
    for v in vivo.vinculos_de(p.id):
        if v.conexion_familia_activa and v.recibe_criticas:
            await notificar(s, v.usuario_id, a.id, "familia", f"{_titulo(a.regla)}: {p.nombre_corto}",
                            "Avisamos al equipo de la residencia. Cuando la reconozcan, lo verás en Vesta.")


async def notificar(s: AsyncSession, usuario_id: uuid.UUID, alerta_id: uuid.UUID | None, tipo: str, titulo: str,
                    cuerpo: str = "") -> None:
    n = Notificacion(id=uuid.uuid4(), usuario_id=usuario_id, alerta_id=alerta_id, tipo=tipo, titulo=titulo, cuerpo=cuerpo,
                     creada_en=ahora(), leida=False)
    s.add(n)
    vivo.notificar(usuario_id, {"id": str(n.id), "tipo": tipo, "titulo": titulo, "cuerpo": cuerpo,
                                "alerta_id": str(alerta_id) if alerta_id else None, "creada_en": n.creada_en.isoformat()})


RELOJ = ("R08_SIN_DATOS", "R09_BATERIA", "R10_FUERA_MUNECA_NOCHE")


async def cerrar_del_reloj(s: AsyncSession, p: PersonaVivo, nota: str) -> None:
    """Avisos sobre un reloj que ya no usa: nadie más los cerraría, porque ese reloj no vuelve a hablar por ella."""
    for regla in RELOJ:
        await auto_resolver(s, p, regla, nota)


async def al_dia(s: AsyncSession, alerta: Alerta) -> None:
    """Dentro del candado: se leyó antes de esperar el turno y otra persona pudo resolverla mientras tanto."""
    await s.refresh(alerta)
    if alerta.estado == "resuelta":
        quien = vivo.usuarios.get(alerta.resuelta_por) if alerta.resuelta_por else None
        raise HTTPException(409, f"{quien} ya resolvió esta alerta." if quien else "Esta alerta ya se cerró sola.")


async def reconocer(s: AsyncSession, alerta: Alerta, usuario_id: uuid.UUID, nombre: str) -> dict[str, Any]:
    if alerta.estado == "abierta":
        t = ahora()
        alerta.estado, alerta.reconocida_por, alerta.reconocida_en, alerta.actualizada_en = "reconocida", usuario_id, t, t
        s.add(Auditoria(ts=t, actor=str(usuario_id), actor_nombre=nombre, accion="reconocer_alerta",
                        persona_id=alerta.persona_id, organizacion_id=alerta.organizacion_id,
                        detalle={"alerta_id": str(alerta.id), "regla": alerta.regla}))
    await s.flush()
    return _publicar(alerta, "reconocida")


async def resolver(s: AsyncSession, alerta: Alerta, usuario_id: uuid.UUID | None, nombre: str, tipo: str,
                   nota: str) -> dict[str, Any]:
    t = ahora()
    if alerta.estado != "resuelta":
        if alerta.reconocida_en is None and usuario_id is not None:
            alerta.reconocida_por, alerta.reconocida_en = usuario_id, t
        alerta.estado, alerta.resuelta_por, alerta.resuelta_en = "resuelta", usuario_id, t
        alerta.tipo_resolucion, alerta.nota_resolucion, alerta.actualizada_en = tipo, nota, t
        s.add(Auditoria(ts=t, actor=str(usuario_id) if usuario_id else "sistema", actor_nombre=nombre,
                        accion="resolver_alerta", persona_id=alerta.persona_id, organizacion_id=alerta.organizacion_id,
                        detalle={"alerta_id": str(alerta.id), "regla": alerta.regla, "tipo": tipo}))
    await s.flush()
    return _publicar(alerta, "resuelta")


async def auto_resolver(s: AsyncSession, p: PersonaVivo, regla: str, nota: str) -> None:
    activa = vivo.alerta_activa(p.id, regla)
    if not activa:
        return
    a = await s.get(Alerta, uuid.UUID(activa["id"]))
    if a is not None:
        await resolver(s, a, None, "Sistema", "automatica", nota)


async def escalar(s: AsyncSession, alerta: Alerta) -> dict[str, Any]:
    """Crítica sin reconocer > 3 min (ELEAM): avisa a la dirección."""
    t = ahora()
    alerta.escalada_en, alerta.actualizada_en = t, t
    p = vivo.personas.get(alerta.persona_id)
    nombre = p.nombre_corto if p else "residente"
    for d in vivo.directores.get(alerta.organizacion_id, set()):
        await notificar(s, d, alerta.id, "escalamiento", f"Sin respuesta: {_titulo(alerta.regla)} · {nombre}",
                        "Nadie ha reconocido esta alerta crítica en 3 minutos.")
    s.add(Auditoria(ts=t, actor="sistema", accion="escalar_alerta", persona_id=alerta.persona_id,
                    organizacion_id=alerta.organizacion_id, detalle={"alerta_id": str(alerta.id), "regla": alerta.regla}))
    await s.flush()
    return _publicar(alerta, "actualizada")


def _publicar(alerta: Alerta, accion: str) -> dict[str, Any]:
    d = vivo.alerta_dict(alerta)
    if alerta.estado == "resuelta":
        vivo.alertas.pop(alerta.id, None)
    else:
        vivo.alertas[alerta.id] = d
    vivo.encolar(alerta.organizacion_id, {"t": "alerta", "accion": accion, "alerta": d}, alerta.persona_id)
    if (p := vivo.personas.get(alerta.persona_id)) is not None:
        vivo.encolar_persona(p)
    return d
