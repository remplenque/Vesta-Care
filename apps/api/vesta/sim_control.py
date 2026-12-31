"""Control del simulador desde la API (sección 13.4, solo con DEMO_MODE=true).

La API es dueña del reloj virtual. Para iniciar un escenario:
1. Ajusta el reloj (salto a `hora_virtual_inicio` y velocidad).
2. Le pide al proceso simulador (:8100) que lo ejecute por los transportes reales (HTTP / TCP).
3. Si el simulador no está corriendo, lo ejecuta aquí mismo con un transporte local (mismos adaptadores).

Con varias instancias (Vercel, ver vesta/coordinacion.py) este estado se guarda en la base después de cada
cambio (`persistir`) y solo la instancia líder ejecuta el escenario (`es_lider`).
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import uuid
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta
from functools import lru_cache
from typing import Any

import httpx
from sqlalchemy import select, update
from vesta_sim.escenarios import Escenario, Sitio, cargar_escenarios, ejecutar
from vesta_sim.semilla import cargar as cargar_yaml

from .core.config import settings
from .core.db import candado_global, sessionmaker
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
        self.tarea_clave: tuple[str, str] | None = None
        # Los pone vesta/coordinacion.py cuando hay varias instancias.
        self.persistir: Callable[[], Awaitable[None]] | None = None
        self.es_lider: Callable[[], bool] = lambda: True
        self._pendientes: set[asyncio.Task] = set()

    def cargar(self) -> None:
        self.escenarios = cargar_escenarios(settings().seed_dir / "escenarios")

    # ------------------------------------------------------------------ estado compartido
    def exportar(self) -> dict[str, Any]:
        return {"reloj": reloj().exportar(), "activo": self.activo, "silenciados": sorted(self.silenciados),
                "historial": self.historial[-20:]}

    def importar(self, d: dict[str, Any]) -> None:
        reloj().importar(d["reloj"])
        self.activo = d.get("activo")
        self.silenciados = set(d.get("silenciados") or [])
        self.historial = list(d.get("historial") or [])

    async def cambio(self) -> None:
        if self.persistir is not None:
            await self.persistir()

    def _cambio_diferido(self) -> None:
        if self.persistir is not None:
            t = asyncio.create_task(self.persistir())
            self._pendientes.add(t)
            t.add_done_callback(self._pendientes.discard)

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
        await self.recuperar_atraso(ahora() - antes)

    async def recuperar_atraso(self, delta: timedelta) -> None:
        """Después de que la hora virtual avanzó sin datos (salto o API pausada): sin falsas alertas."""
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
        await self.cambio()

    async def pausar(self, pausado: bool | None = None) -> None:
        r = reloj()
        r.pausar(not r.pausado if pausado is None else pausado)
        await self._avisar_sim("/reloj")
        await self.cambio()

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
                       "fin": (inicio + timedelta(seconds=esc.duracion_s)).isoformat(), "modo": "", "paso": -1,
                       "hechos": 0}
        self.historial.append({"id": esc.id, "inicio": inicio.isoformat()})
        remoto = await self._avisar_sim(f"/escenarios/{eid}/ejecutar", {"inicio": inicio.isoformat()})
        if remoto:
            self.activo["modo"] = "simulador"
        else:
            self.activo["modo"] = "local"
            if self.es_lider():  # si no, lo toma la instancia líder al leer el estado compartido
                self._lanzar(esc, inicio, 0)
        vivo.encolar(None, {"t": "escenario", "accion": "iniciado", "escenario": esc.id})
        await vivo.emitir_pendientes()
        await self.cambio()
        return self.estado()

    def _lanzar(self, esc: Escenario, inicio: datetime, omitir: int) -> None:
        self.cancelado = asyncio.Event()
        self.tarea_clave = (esc.id, inicio.isoformat())
        self.tarea = asyncio.create_task(self._ejecutar_local(esc, inicio, self.cancelado, omitir))

    async def _cancelar_tarea(self) -> None:
        self.cancelado.set()
        if self.tarea and not self.tarea.done():
            self.tarea.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await self.tarea
        self.tarea = None
        self.tarea_clave = None

    async def detener(self, solo_local: bool = False) -> None:
        """Detiene el escenario. `solo_local`: esta instancia se apaga o deja de ser líder; el escenario sigue."""
        await self._cancelar_tarea()
        if solo_local:
            return
        self.activo = None
        await self._avisar_sim("/escenarios/detener", {})
        self.silenciados.clear()
        await self.cambio()

    async def asegurar_escenario(self) -> None:
        """Instancia líder: ejecuta el escenario activo del estado compartido (o lo retoma donde iba)."""
        corriendo = self.tarea is not None and not self.tarea.done()
        a = self.activo
        if a and a.get("modo") == "local" and a["id"] in self.escenarios:
            if corriendo and self.tarea_clave == (a["id"], a["inicio"]):
                return
            if corriendo:
                await self._cancelar_tarea()
            self._lanzar(self.escenarios[a["id"]], datetime.fromisoformat(a["inicio"]), int(a.get("hechos", 0)))
        elif corriendo:
            await self._cancelar_tarea()

    async def _ejecutar_local(self, esc: Escenario, inicio: datetime, cancelado: asyncio.Event, omitir: int = 0) -> None:
        tr = TransporteLocal(self)
        try:
            await ejecutar(esc, tr, self.sitios(), inicio, cancelado, al_paso=self._al_paso, omitir=omitir)
        except Exception:  # pragma: no cover - se registra y sigue la demo
            log.exception("escenario %s falló", esc.id)
        finally:
            if self.activo and self.activo["id"] == esc.id and not cancelado.is_set():
                self.activo = None
                self._cambio_diferido()

    def _al_paso(self, i: int, paso: dict[str, Any]) -> None:
        if self.activo:
            self.activo["paso"] = i
            self.activo["hechos"] = int(self.activo.get("hechos", 0)) + 1
            self._cambio_diferido()

    def sitios(self) -> dict[str, Sitio]:
        out: dict[str, Sitio] = {}
        for p in vivo.personas.values():
            if p.id_externo:
                org = vivo.orgs[p.org_id]
                out[p.id_externo] = Sitio(org.lat, org.lon)
        return out

    async def _avisar_sim(self, ruta: str, cuerpo: dict | None = None) -> bool:
        """Notifica al proceso simulador. Devuelve False si no está corriendo (o si corre dentro de la API)."""
        if settings().sim_en_proceso:
            return False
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
            if not any(c == clave for _, c in vivo.dispositivos):
                raise ValueError("ese reloj no existe")
            (self.silenciados.add if acc == "silenciar" else self.silenciados.discard)(clave)
            await self.cambio()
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
        sim_por_ref = _sim_por_ref()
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


@lru_cache
def _sim_por_ref() -> dict[str, dict[str, Any]]:
    datos = cargar_yaml(str(settings().seed_dir))
    return {p["ref"]: (p.get("sim") or {}) for p in datos["personas"]}


CANDADO_RESET = 77_001


async def resembrar() -> dict[str, Any]:
    """POST /sim/reset: vuelve al seed con la hora real como 'ahora'."""
    from .core.db import borrar_tablas, crear_tablas
    from .seed.cargar import sembrar

    await control.detener()
    async with candado_global(CANDADO_RESET), candado:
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
    await control.cambio()
    return resumen


def hora_local_texto(t: datetime) -> str:
    return t.astimezone(tz_local()).strftime("%H:%M")


_ = (select, uuid)
control = ControlSim()
