"""Control del simulador desde la API (sección 13.4, solo con DEMO_MODE=true).

La API es dueña del reloj virtual. Para iniciar un escenario:
1. Ajusta el reloj (salto a `hora_virtual_inicio` y velocidad).
2. Le pide al proceso simulador (:8100) que lo ejecute por los transportes reales (HTTP / TCP).
3. Si el simulador no está corriendo, lo ejecuta aquí mismo con un transporte local (mismos adaptadores).
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import uuid
from datetime import datetime, timedelta
from typing import Any

import httpx
from sqlalchemy import select, update
from vesta_sim.escenarios import Escenario, Sitio, cargar_escenarios, ejecutar
from vesta_sim.semilla import cargar as cargar_yaml

from .core.config import settings
from .core.db import sessionmaker
from .core.tiempo import ahora, reloj, tz_local
from .domain import servicios
from .domain.models import Dispositivo
from .ingest.pipeline import candado, ingerir
from .live.estado import vivo
from .rules import motor

log = logging.getLogger("vesta.sim")


class ControlSim:
    def __init__(self) -> None:
        self.escenarios: dict[str, Escenario] = {}
        self.activo: dict[str, Any] | None = None
        self.tarea: asyncio.Task | None = None
        self.cancelado = asyncio.Event()
        self.silenciados: set[str] = set()
        self.historial: list[dict[str, Any]] = []

    def cargar(self) -> None:
        self.escenarios = cargar_escenarios(settings().seed_dir / "escenarios")

    def estado(self) -> dict[str, Any]:
        r = reloj()
        e = r.estado()
        if not settings().demo_mode:
            e["demo"] = False
        activo = None
        if self.activo:
            fin = datetime.fromisoformat(self.activo["fin"])
            activo = {**self.activo, "restante_s": max(0, (fin - ahora()).total_seconds())}
        return {**e, "demo": settings().demo_mode, "escenario_activo": activo, "silenciados": sorted(self.silenciados),
                "latencias": vivo.resumen_latencias(), "historial": self.historial[-10:]}

    # ------------------------------------------------------------------ reloj
    async def saltar(self, destino: datetime) -> None:
        antes = ahora()
        reloj().saltar_a(destino)
        delta = ahora() - antes
        if delta > timedelta(minutes=1):
            motor.reiniciar_ventanas(delta)
            async with candado, sessionmaker()() as s:
                await s.execute(update(Dispositivo).where(Dispositivo.estado == "activo", Dispositivo.ultima_senal.is_not(None))
                                .values(ultima_senal=ahora()))
                await s.commit()
            for p in vivo.personas.values():
                if p.ultima_senal is not None and not p.sin_datos:
                    p.ultima_senal = ahora()
                await self._pasos_hoy(p)

    async def _pasos_hoy(self, p) -> None:
        async with sessionmaker()() as s:
            await vivo.recalcular_pasos(s, p)

    async def velocidad(self, x: int) -> None:
        reloj().set_velocidad(x)
        await self._avisar_sim("/reloj")

    async def pausar(self, pausado: bool | None = None) -> None:
        r = reloj()
        r.pausar(not r.pausado if pausado is None else pausado)
        await self._avisar_sim("/reloj")

    # ------------------------------------------------------------------ escenarios
    async def iniciar(self, eid: str) -> dict[str, Any]:
        esc = self.escenarios[eid]
        await self.detener()
        if esc.hora_virtual_inicio:
            await self.saltar(reloj().proxima_hora_local(esc.hora_virtual_inicio))
        reloj().set_velocidad(esc.velocidad)
        if reloj().pausado:
            reloj().pausar(False)
        inicio = ahora()
        self.activo = {"id": esc.id, "nombre": esc.nombre, "inicio": inicio.isoformat(),
                       "fin": (inicio + timedelta(seconds=esc.duracion_s)).isoformat(), "modo": "", "paso": -1}
        self.historial.append({"id": esc.id, "inicio": inicio.isoformat()})
        remoto = await self._avisar_sim(f"/escenarios/{eid}/ejecutar", {"inicio": inicio.isoformat()})
        if remoto:
            self.activo["modo"] = "simulador"
        else:
            self.activo["modo"] = "local"
            self.cancelado = asyncio.Event()
            self.tarea = asyncio.create_task(self._ejecutar_local(esc, inicio, self.cancelado))
        vivo.encolar(None, {"t": "escenario", "accion": "iniciado", "escenario": esc.id})
        await vivo.emitir_pendientes()
        return self.estado()

    async def detener(self) -> None:
        self.cancelado.set()
        if self.tarea and not self.tarea.done():
            self.tarea.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await self.tarea
        self.tarea = None
        self.activo = None
        await self._avisar_sim("/escenarios/detener", {})
        self.silenciados.clear()

    async def _ejecutar_local(self, esc: Escenario, inicio: datetime, cancelado: asyncio.Event) -> None:
        tr = TransporteLocal(self)
        try:
            await ejecutar(esc, tr, self.sitios(), inicio, cancelado, al_paso=self._al_paso)
        except Exception:  # pragma: no cover - se registra y sigue la demo
            log.exception("escenario %s falló", esc.id)
        finally:
            if self.activo and self.activo["id"] == esc.id and not cancelado.is_set():
                self.activo = None

    def _al_paso(self, i: int, paso: dict[str, Any]) -> None:
        if self.activo:
            self.activo["paso"] = i

    def sitios(self) -> dict[str, Sitio]:
        out: dict[str, Sitio] = {}
        for p in vivo.personas.values():
            if p.id_externo:
                org = vivo.orgs[p.org_id]
                out[p.id_externo] = Sitio(org.lat, org.lon)
        return out

    async def _avisar_sim(self, ruta: str, cuerpo: dict | None = None) -> bool:
        """Notifica al proceso simulador. Devuelve False si no está corriendo."""
        try:
            async with httpx.AsyncClient(timeout=1.5) as c:
                r = await c.post(settings().sim_url + ruta, json=cuerpo or {})
                return r.status_code < 400
        except httpx.HTTPError:
            return False

    # ------------------------------------------------------------------ acciones de los escenarios
    async def accion(self, datos: dict[str, Any]) -> dict[str, Any]:
        acc = datos.get("accion")
        if acc in ("silenciar", "reanudar"):
            clave = str(datos.get("imei") or datos.get("device_id"))
            (self.silenciados.add if acc == "silenciar" else self.silenciados.discard)(clave)
            return {"ok": True}
        async with candado, sessionmaker()() as s:
            if acc == "consentimiento":
                pid = servicios.persona_por_ref(datos["persona"])
                vig = await servicios.consentimiento_vigente(s, pid)
                await servicios.nueva_version(s, pid, vig.otorgado_por if vig else "persona", list(datos["alcances"]),
                                              vig.representante if vig else None, "sistema", "Escenario demo",
                                              motivo=datos.get("motivo", "Cambio pedido por la persona (escenario)"))
            elif acc == "preparar_traslado":
                await servicios.preparar_traslado(s, servicios.persona_por_ref(datos["persona"]))
            else:
                raise ValueError(f"acción desconocida: {acc}")
            await s.commit()
        await vivo.emitir_pendientes()
        return {"ok": True}

    # ------------------------------------------------------------------ perfiles para el generador base
    def perfiles(self) -> list[dict[str, Any]]:
        datos = cargar_yaml(str(settings().seed_dir))
        sim_por_ref = {p["ref"]: (p.get("sim") or {}) for p in datos["personas"]}
        out = []
        for p in vivo.personas.values():
            if not p.id_externo:
                continue
            org = vivo.orgs[p.org_id]
            sim = sim_por_ref.get(p.ref or "", {})
            out.append({
                "ref": p.ref or str(p.id), "fuente": p.fuente, "dispositivo": p.id_externo, "movilidad": p.movilidad,
                "flags": p.flags, "org_tipo": org.tipo, "org": org.slug, "sitio_lat": org.lat, "sitio_lon": org.lon,
                "plano": org.plano, "habitacion": p.habitacion, "beacons": org.usa_beacons,
                "sin_senal": bool(sim.get("sin_senal_min")), "noches_sueno_corto": int(sim.get("noches_sueno_corto", 0)),
            })
        return out


class TransporteLocal:
    """Entrega en el mismo proceso: pasa por los mismos adaptadores, sin red."""

    def __init__(self, control: ControlSim) -> None:
        self.control = control

    def ahora(self) -> datetime:
        return ahora()

    async def enviar(self, fuente: str, payload: dict[str, Any] | bytes) -> None:
        await ingerir(fuente, payload)

    async def accion(self, datos: dict[str, Any]) -> None:
        await self.control.accion(datos)


async def resembrar() -> dict[str, Any]:
    """POST /sim/reset: vuelve al seed con la hora real como 'ahora'."""
    from .core.db import borrar_tablas, crear_tablas
    from .seed.cargar import sembrar

    await control.detener()
    async with candado:
        reloj().reiniciar()
        await borrar_tablas()
        await crear_tablas()
        async with sessionmaker()() as s:
            resumen = await sembrar(s, ahora=ahora())
        async with sessionmaker()() as s:
            await vivo.cargar(s)
    vivo.encolar(None, {"t": "reset"})
    await vivo.emitir_pendientes()
    await control._avisar_sim("/reloj")
    return resumen


def hora_local_texto(t: datetime) -> str:
    return t.astimezone(tz_local()).strftime("%H:%M")


_ = (select, uuid)
control = ControlSim()
