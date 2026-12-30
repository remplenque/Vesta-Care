"""Operaciones de dominio con efectos (consentimiento, traslado). Las usan los routers y las acciones demo."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.tiempo import ahora
from ..live.estado import vivo
from ..rules.alertas import cerrar_del_reloj, notificar
from .models import (
    Alerta,
    Auditoria,
    Consentimiento,
    Dispositivo,
    Organizacion,
    PersonaMayor,
    Sitio,
    Traslado,
    Usuario,
    VinculoFamiliar,
    uid,
)

VERSION_TEXTO = "v2026.1"


async def ultimo_representante(s: AsyncSession, pid: uuid.UUID) -> dict | None:
    """Quién representa a la persona según la última versión, aunque esté revocada (para poder volver a otorgar)."""
    c = (await s.execute(select(Consentimiento).where(Consentimiento.persona_id == pid)
                         .order_by(Consentimiento.version.desc()).limit(1))).scalar_one_or_none()
    return c.representante if c else None


async def consentimiento_vigente(s: AsyncSession, pid: uuid.UUID) -> Consentimiento | None:
    q = select(Consentimiento).where(Consentimiento.persona_id == pid, Consentimiento.reemplazado_en.is_(None),
                                     Consentimiento.revocado_en.is_(None))
    return (await s.execute(q)).scalar_one_or_none()


async def nueva_version(s: AsyncSession, pid: uuid.UUID, otorgado_por: str, alcances: list[str],
                        representante: dict[str, Any] | None, actor: str, actor_nombre: str,
                        motivo: str | None = None) -> Consentimiento:
    """Regla 8.1.5: cada cambio crea una versión nueva; la anterior queda `reemplazado_en`."""
    p = await s.get(PersonaMayor, pid)
    if p is None:
        raise HTTPException(404, "Persona no encontrada")
    if otorgado_por == "representante" and not (representante and representante.get("nombre")):
        raise HTTPException(422, "Falta el nombre del representante")
    if not alcances:
        raise HTTPException(422, "Elige al menos un permiso. Para no compartir nada, retira el consentimiento.")
    t = ahora()
    todas = (await s.execute(select(Consentimiento).where(Consentimiento.persona_id == pid)
                             .order_by(Consentimiento.version.desc()))).scalars().all()
    for c in todas:
        if c.reemplazado_en is None and c.revocado_en is None:
            c.reemplazado_en = t
    version = (todas[0].version + 1) if todas else 1
    c = Consentimiento(id=uuid.uuid4(), persona_id=pid, version=version, otorgado_por=otorgado_por,
                       representante=representante if otorgado_por == "representante" else None,
                       alcances=sorted(set(alcances)), vigente_desde=t, version_texto=VERSION_TEXTO,
                       creado_por=actor_nombre, motivo=motivo)
    s.add(c)
    s.add(Auditoria(ts=t, actor=actor, actor_nombre=actor_nombre, accion="consentimiento_version", persona_id=pid,
                    organizacion_id=p.organizacion_id,
                    detalle={"version": version, "alcances": c.alcances, "otorgado_por": otorgado_por,
                             "antes": todas[0].alcances if todas else []}))
    await s.flush()
    if pid in vivo.personas:
        vivo.personas[pid].representante = (c.representante or {}).get("nombre")
    _aplicar_alcances(pid, c.id, set(c.alcances))
    return c


async def revocar(s: AsyncSession, c: Consentimiento, actor: str, actor_nombre: str) -> None:
    t = ahora()
    if c.revocado_en is None and c.reemplazado_en is None:
        c.revocado_en = t
        p = await s.get(PersonaMayor, c.persona_id)
        s.add(Auditoria(ts=t, actor=actor, actor_nombre=actor_nombre, accion="revocar", persona_id=c.persona_id,
                        organizacion_id=p.organizacion_id if p else None, detalle={"version": c.version}))
        await s.flush()
        _aplicar_alcances(c.persona_id, None, set())
        if (pv := vivo.personas.get(c.persona_id)) is not None:
            await cerrar_del_reloj(s, pv, "Se retiró el consentimiento: ya no se monitorea")


def _aplicar_alcances(pid: uuid.UUID, cid: uuid.UUID | None, alcances: set[str]) -> None:
    """Revocar tiene efecto inmediato (8.1.4): el estado en vivo limpia la ubicación al instante.

    Pulso, oxígeno, sueño y pasos los tapa `persona_dict` según los alcances vigentes."""
    p = vivo.personas.get(pid)
    if p is None:
        return
    p.consentimiento_id, p.alcances = cid, alcances
    if "ubicacion" not in alcances:
        vivo.limpiar_ubicacion(p)
    elif p.zona is None:
        p.zona = p.habitacion if vivo.orgs[p.org_id].es_eleam else "casa"
    vivo.encolar_persona(p)
    vivo.encolar(p.org_id, {"t": "recargar", "motivo": "consentimiento"})  # las alertas en pantalla se filtran de nuevo


# ----------------------------------------------------------------------------------------- traslado


async def solicitar_traslado(s: AsyncSession, pid: uuid.UUID, destino: Organizacion, usuario_id: uuid.UUID,
                             nombre: str, nota: str | None) -> Traslado:
    p = await s.get(PersonaMayor, pid)
    if p is None:
        raise HTTPException(404, "Persona no encontrada")
    if destino.tipo != "ELEAM":
        raise HTTPException(422, "El destino debe ser una ELEAM")
    if p.organizacion_id == destino.id:
        raise HTTPException(409, "La persona ya vive en esa residencia.")
    pendiente = (await s.execute(select(Traslado).where(Traslado.persona_id == pid, Traslado.estado == "pendiente"))).first()
    if pendiente:
        raise HTTPException(409, "Ya hay una solicitud de traslado en curso. Espera la respuesta de la residencia.")
    t = ahora()
    tr = Traslado(id=uuid.uuid4(), persona_id=pid, org_origen_id=p.organizacion_id, org_destino_id=destino.id,
                  iniciado_por=usuario_id, estado="pendiente", nota=nota, creado_en=t)
    s.add(tr)
    s.add(Auditoria(ts=t, actor=str(usuario_id), actor_nombre=nombre, accion="trasladar_solicitud", persona_id=pid,
                    organizacion_id=p.organizacion_id, detalle={"destino": destino.nombre, "traslado_id": str(tr.id)}))
    for d in vivo.directores.get(destino.id, set()):
        await notificar(s, d, None, "traslado", f"Solicitud de ingreso: {p.nombres} {p.apellidos.split()[0]}",
                        f"{nombre} pide trasladar a {p.nombres} a {destino.nombre}.")
    await s.flush()
    _avisar_traslado(tr)
    return tr


def _avisar_traslado(tr: Traslado) -> None:
    """A las dos partes: la residencia lo ve en su lista y la familia en su solicitud."""
    for org_id in (tr.org_origen_id, tr.org_destino_id):
        vivo.encolar(org_id, {"t": "traslado", "accion": tr.estado, "traslado_id": str(tr.id)})


async def _exigir_pendiente(s: AsyncSession, tr: Traslado) -> None:
    await s.refresh(tr)  # se leyó antes del candado: pudo responderla otra persona
    if tr.estado != "pendiente":
        raise HTTPException(409, "La familia retiró esta solicitud de traslado." if tr.estado == "retirado"
                            else "Otra persona ya respondió esta solicitud de traslado.")


def camas_libres(org_id: uuid.UUID) -> list[dict]:
    ocupadas = {(p.habitacion, p.cama) for p in vivo.personas_de(org_id)}
    return [{"habitacion": z["id"], "nombre": z["nombre"], "cama": c}
            for z in (vivo.orgs[org_id].plano or {}).get("zonas", []) for c in z.get("camas") or []
            if (z["id"], c) not in ocupadas]


async def rechazar_traslado(s: AsyncSession, tr: Traslado, usuario_id: uuid.UUID, nombre: str) -> None:
    await _exigir_pendiente(s, tr)
    t = ahora()
    tr.estado, tr.resuelto_en, tr.resuelto_por = "rechazado", t, usuario_id
    s.add(Auditoria(ts=t, actor=str(usuario_id), actor_nombre=nombre, accion="trasladar_rechazo", persona_id=tr.persona_id,
                    organizacion_id=tr.org_destino_id, detalle={"traslado_id": str(tr.id)}))
    p, destino = await s.get(PersonaMayor, tr.persona_id), await s.get(Organizacion, tr.org_destino_id)
    assert p is not None and destino is not None
    await notificar(s, tr.iniciado_por, None, "traslado", f"{destino.nombre} no aceptó el ingreso de {p.nombres}",
                    "Todo sigue igual en casa. Puedes conversarlo con la residencia o pedir otro traslado.")
    await s.flush()
    _avisar_traslado(tr)


async def retirar_traslado(s: AsyncSession, tr: Traslado, usuario_id: uuid.UUID, nombre: str) -> None:
    """La familia se arrepiente antes de que respondan."""
    await _exigir_pendiente(s, tr)
    t = ahora()
    tr.estado, tr.resuelto_en, tr.resuelto_por = "retirado", t, usuario_id
    p = await s.get(PersonaMayor, tr.persona_id)
    assert p is not None
    s.add(Auditoria(ts=t, actor=str(usuario_id), actor_nombre=nombre, accion="trasladar_retiro", persona_id=tr.persona_id,
                    organizacion_id=tr.org_origen_id, detalle={"traslado_id": str(tr.id)}))
    for d in vivo.directores.get(tr.org_destino_id, set()):
        await notificar(s, d, None, "traslado", f"Ingreso cancelado: {p.nombres} {p.apellidos.split()[0]}",
                        f"{nombre} retiró la solicitud. No tienes que hacer nada.")
    await s.flush()
    _avisar_traslado(tr)


async def aceptar_traslado(s: AsyncSession, tr: Traslado, director_id: uuid.UUID, nombre: str,
                           habitacion: str | None, cama: str | None, reconfirmar: bool) -> PersonaMayor:
    await _exigir_pendiente(s, tr)
    p = await s.get(PersonaMayor, tr.persona_id)
    destino = await s.get(Organizacion, tr.org_destino_id)
    assert p is not None and destino is not None
    sitio = (await s.execute(select(Sitio).where(Sitio.organizacion_id == destino.id))).scalar_one()
    if (habitacion or cama) and (habitacion, cama) not in {(b["habitacion"], b["cama"]) for b in camas_libres(destino.id)}:
        raise HTTPException(409, "Esa cama no existe o ya está ocupada. Elige otra de la lista.")
    t = ahora()
    origen_id = p.organizacion_id
    hist = [dict(h) for h in (p.historial_organizaciones or [])]
    for h in hist:
        if h.get("hasta") is None:
            h["hasta"] = t.isoformat()
    hist.append({"organizacion_id": str(destino.id), "desde": t.isoformat(), "hasta": None})
    p.historial_organizaciones = hist
    p.organizacion_id, p.sitio_id, p.habitacion_id, p.cama = destino.id, sitio.id, habitacion, cama
    for d in (await s.execute(select(Dispositivo).where(Dispositivo.persona_id == p.id))).scalars():
        d.organizacion_id = destino.id
    for a in (await s.execute(select(Alerta).where(Alerta.persona_id == p.id, Alerta.estado != "resuelta"))).scalars():
        a.organizacion_id = destino.id
    tr.estado, tr.resuelto_en, tr.resuelto_por, tr.habitacion_id, tr.cama = "aceptado", t, director_id, habitacion, cama
    # La familia que inició el traslado queda como familiar vinculado (Conexión Familia).
    usuario = await s.get(Usuario, tr.iniciado_por)
    existe = (await s.execute(select(VinculoFamiliar).where(VinculoFamiliar.usuario_id == tr.iniciado_por,
                                                            VinculoFamiliar.persona_id == p.id))).scalar_one_or_none()
    if existe is None:
        s.add(VinculoFamiliar(id=uuid.uuid4(), usuario_id=tr.iniciado_por, persona_id=p.id, parentesco="hijo",
                              conexion_familia_activa=True, recibe_criticas=True, creado_en=t))
    s.add(Auditoria(ts=t, actor=str(director_id), actor_nombre=nombre, accion="trasladar", persona_id=p.id,
                    organizacion_id=destino.id,
                    detalle={"origen_id": str(origen_id), "destino": destino.nombre, "habitacion": habitacion}))
    await s.flush()
    if reconfirmar:
        vig = await consentimiento_vigente(s, p.id)
        alcances = set(vig.alcances if vig else ["vitales", "ubicacion", "alertas", "actividad"]) | {"compartir_familia"}
        await nueva_version(s, p.id, vig.otorgado_por if vig else "persona", sorted(alcances),
                            vig.representante if vig else None, str(director_id), nombre,
                            motivo=f"Reconfirmado al ingresar a {destino.nombre}")
    if usuario:
        await notificar(s, usuario.id, None, "traslado", f"{destino.nombre} aceptó el ingreso de {p.nombres}",
                        "Desde ahora lo ves con Conexión Familia.")
    await s.flush()
    await vivo.recargar_persona(s, p.id)
    for org_id in (origen_id, destino.id):
        vivo.encolar(org_id, {"t": "recargar", "motivo": "traslado"})
    return p


async def preparar_traslado(s: AsyncSession, pid: uuid.UUID) -> None:
    """S10: devuelve a Jorge al estado previo (vive en su casa, cuidado por Rodrigo). Ver DECISIONES.md D-010."""
    p = await s.get(PersonaMayor, pid)
    assert p is not None
    fam = (await s.execute(select(Organizacion).where(Organizacion.slug == "fam-araya"))).scalar_one()
    sitio = (await s.execute(select(Sitio).where(Sitio.organizacion_id == fam.id))).scalar_one()
    t = ahora()
    origen = p.organizacion_id
    hist = [dict(h) for h in (p.historial_organizaciones or []) if h["organizacion_id"] == str(fam.id)]
    for h in hist:
        h["hasta"], h["vuelve_en"] = None, t.isoformat()
    p.historial_organizaciones = hist or [{"organizacion_id": str(fam.id), "desde": t.isoformat(), "hasta": None}]
    p.organizacion_id, p.sitio_id, p.habitacion_id, p.cama = fam.id, sitio.id, None, None
    for d in (await s.execute(select(Dispositivo).where(Dispositivo.persona_id == pid))).scalars():
        d.organizacion_id = fam.id
    for a in (await s.execute(select(Alerta).where(Alerta.persona_id == pid, Alerta.estado != "resuelta"))).scalars():
        a.estado, a.resuelta_en, a.tipo_resolucion, a.nota_resolucion = "resuelta", t, "automatica", "Reinicio del escenario S10"
    await s.execute(delete(VinculoFamiliar).where(VinculoFamiliar.persona_id == pid))
    await s.execute(delete(Traslado).where(Traslado.persona_id == pid))
    s.add(Auditoria(ts=t, actor="sistema", accion="escenario_preparar_traslado", persona_id=pid, organizacion_id=fam.id,
                    detalle={"escenario": "S10"}))
    await s.flush()
    for a_id in [k for k, a in vivo.alertas.items() if a["persona_id"] == str(pid)]:
        vivo.alertas.pop(a_id, None)
    await vivo.recargar_persona(s, pid)
    for org_id in (origen, fam.id):
        vivo.encolar(org_id, {"t": "recargar", "motivo": "escenario"})


def persona_por_ref(ref: str) -> uuid.UUID:
    return uid("persona", ref)
