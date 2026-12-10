"""Coordinación entre instancias de la API (Vercel Functions con Fluid compute).

En Vercel la API corre como función: puede haber varias instancias a la vez, cada una se pausa cuando no
atiende nada y ninguna vive para siempre. Para que la demo se comporte como un proceso único:

- El estado de control de la demo (reloj virtual, escenario activo, relojes silenciados) vive en la tabla
  `vesta_coordinacion`. Cada instancia activa lo relee cada segundo, y al instante cuando otra avisa.
- Una sola instancia es líder (arriendo de 8 s en la misma tabla) y hace el trabajo de fondo: generador base
  del simulador, escenarios, reglas temporales y escalamiento. Solo compiten las instancias con alguien
  mirando (un WebSocket abierto): sin público la demo no avanza y no gasta.
- Lo que cambia en el estado en vivo viaja por LISTEN/NOTIFY de Postgres: cada instancia lo aplica y lo
  manda a sus propios WebSockets. Una instancia que estuvo pausada rehace su estado desde la base.
- Si nadie miró por un rato, la demo sigue desde la hora real, a x1 y sin escenario. Después de 12 h sin
  nadie vuelve al seed, para que el historial de las últimas 24 h tenga datos.

Sin COORDINAR_INSTANCIAS la API es un proceso único (dev y tests): aquí solo corren el vigilante de reglas y,
con SIM_EN_PROCESO, el generador base.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
import uuid
from datetime import datetime, timedelta
from typing import Any

import psycopg
from sqlalchemy import text
from sqlalchemy.engine import make_url
from vesta_sim.motor import GeneradorBase

from .core.config import reglas_cfg, settings
from .core.db import candado_global, engine, sessionmaker
from .core.tiempo import ahora, reloj, utc_ahora_real
from .ingest.pipeline import candado, ingerir
from .live.estado import vivo
from .rules import motor
from .sim_control import control, resembrar

log = logging.getLogger("vesta.coordinacion")

CANAL = "vesta"
LATIDO_S = 0.5  # paso del bucle y del generador base (el simulador aparte usaba 0,25 s)
SINCRONIZAR_S = 1.0
RENOVAR_S = 2.0
ARRIENDO_S = 8
PAUSA_S = 4.0  # hueco del bucle desde el cual la instancia estuvo pausada
CONTINUAR_S = 10 * 60  # sin líder por menos que esto: la demo sigue donde iba
RESEMBRAR_S = 12 * 3600
MAX_NOTIFY = 7900  # Postgres acepta cargas de menos de 8000 bytes
CANDADO_TABLA = 77_002

DDL = """
CREATE TABLE IF NOT EXISTS vesta_coordinacion (
    id integer PRIMARY KEY,
    datos jsonb NOT NULL,
    version bigint NOT NULL DEFAULT 1,
    lider text,
    lider_hasta timestamptz,
    latido_real double precision,
    latido_virtual timestamptz
)
"""

ARRENDAR = f"""
WITH previo AS (
    SELECT lider, lider_hasta, latido_real, latido_virtual FROM vesta_coordinacion WHERE id = 1 FOR UPDATE
)
UPDATE vesta_coordinacion v
SET lider = :yo, lider_hasta = now() + interval '{ARRIENDO_S} seconds', latido_real = :real, latido_virtual = :virtual
FROM previo
WHERE v.id = 1 AND (previo.lider IS NULL OR previo.lider = :yo OR previo.lider_hasta < now())
RETURNING previo.lider AS lider_previo, previo.latido_real AS real_previo, previo.latido_virtual AS virtual_previo
"""


class Coordinador:
    def __init__(self) -> None:
        self.id = uuid.uuid4().hex[:10]
        self.activo = False  # coordinando con otras instancias
        self.lider = False
        self.version = -1
        self.tareas: list[asyncio.Task] = []
        self.salida: asyncio.Queue[str] | None = None
        self.sincronizar_ya = False
        self.escuchando = False
        self.ultima_recarga = 0.0
        self.gen: GeneradorBase | None = None
        self.gen_version_reloj = -1
        self.prox_perfiles = 0.0
        # Trabajo pesado que el bucle de control deja al bucle de trabajo (el de control nunca se traba).
        self.asumir: tuple[float | None, datetime | None] | None = None
        self.recargar = False
        self.atraso = timedelta(0)

    # ------------------------------------------------------------------ ciclo de vida
    async def iniciar(self) -> None:
        """Prepara la tabla compartida y trae el reloj de la base. Las tareas parten con `arrancar`."""
        cfg = settings()
        self.activo = cfg.coordinar_instancias and not cfg.es_sqlite
        if self.activo:
            async with candado_global(CANDADO_TABLA), engine().begin() as c:
                await c.execute(text(DDL))
                await c.execute(text("INSERT INTO vesta_coordinacion (id, datos) VALUES (1, CAST(:d AS jsonb)) "
                                     "ON CONFLICT (id) DO NOTHING"), {"d": json.dumps(control.exportar())})
            await self._sincronizar(forzar=True)
            control.persistir = self.guardar_control
            control.es_lider = lambda: self.lider
            vivo.publicador = self._publicar
            self.salida = asyncio.Queue(maxsize=2000)
        else:
            self.lider = True

    def arrancar(self) -> None:
        if self.activo:
            self.tareas += [asyncio.create_task(self._escuchar()), asyncio.create_task(self._emisor()),
                            asyncio.create_task(self._bucle_control())]
        self.tareas.append(asyncio.create_task(self._bucle_trabajo()))
        log.info("coordinación: instancia %s · %s", self.id, "varias instancias" if self.activo else "proceso único")

    async def detener(self) -> None:
        for t in self.tareas:
            t.cancel()
        for t in self.tareas:
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await t
        self.tareas.clear()
        if self.activo and self.lider:
            # Vercel da 500 ms para apagarse: soltar el liderazgo es un extra, no puede trabar el cierre.
            with contextlib.suppress(Exception):
                await asyncio.wait_for(self._soltar(), timeout=0.3)
        vivo.publicador = None
        control.persistir = None
        control.es_lider = lambda: True

    def hay_publico(self) -> bool:
        return bool(vivo.suscriptores or vivo.demo_subs)

    def estado(self) -> dict[str, Any]:
        return {"instancia": self.id, "coordinando": self.activo, "lider": self.lider, "escuchando": self.escuchando}

    # ------------------------------------------------------------------ bucles
    async def _bucle_control(self) -> None:
        """Estado compartido y arriendo. Liviano y a tiempo: si se trabara, otra instancia tomaría el liderazgo
        mientras esta sigue creyéndose líder. Lo pesado (recargas, seed, generador) va al bucle de trabajo."""
        ultimo = time.monotonic()
        prox_sync = prox_arriendo = 0.0
        while True:
            await asyncio.sleep(LATIDO_S)
            t = time.monotonic()
            hueco, ultimo = t - ultimo, t
            try:
                if hueco > PAUSA_S and not self.lider:
                    self.recargar = True  # estuvo pausada: se perdió avisos
                if self.sincronizar_ya or t >= prox_sync:
                    self.sincronizar_ya = False
                    prox_sync = t + SINCRONIZAR_S
                    await self._sincronizar()
                if t >= prox_arriendo or hueco > PAUSA_S:
                    prox_arriendo = t + RENOVAR_S
                    await self._arrendar()
            except asyncio.CancelledError:
                raise
            except Exception as e:  # pragma: no cover - el bucle nunca debe morir
                log.warning("bucle de control (%s)", e)
                await asyncio.sleep(1)

    async def _bucle_trabajo(self) -> None:
        cfg = settings()
        tick = float(reglas_cfg()["tick_segundos_reales"])
        prox_vigilante = 0.0
        while True:
            await asyncio.sleep(LATIDO_S)
            t = time.monotonic()
            try:
                if self.recargar:
                    self.recargar = False
                    await self._recargar_vivo(forzar=True)
                if self.atraso:
                    atraso, self.atraso = self.atraso, timedelta(0)
                    await control.recuperar_atraso(atraso)
                if not self.lider:
                    continue
                if self.asumir is not None:
                    pendiente, self.asumir = self.asumir, None
                    await self._asumir(*pendiente)
                    continue
                if self.activo:
                    await control.asegurar_escenario()
                if cfg.sim_en_proceso:
                    await self._generar(time.monotonic())
                if cfg.iniciar_vigilante and t >= prox_vigilante:
                    prox_vigilante = t + tick
                    await vigilar()
            except asyncio.CancelledError:
                raise
            except Exception:  # pragma: no cover - el bucle nunca debe morir
                log.exception("bucle de trabajo")
                await asyncio.sleep(1)

    # ------------------------------------------------------------------ estado compartido
    async def _sincronizar(self, forzar: bool = False) -> None:
        async with engine().connect() as c:
            fila = (await c.execute(text("SELECT datos, version FROM vesta_coordinacion WHERE id = 1"))).one()
        if forzar or fila.version != self.version:
            self.version = fila.version
            datos = fila.datos if isinstance(fila.datos, dict) else json.loads(fila.datos)
            antes = ahora()
            control.importar(datos)
            salto = ahora() - antes
            if not forzar and salto > timedelta(minutes=1):
                # Otra instancia adelantó el reloj (escenario con hora fija): las rachas y la última señal de
                # esta instancia también se corren, o la líder abriría alertas falsas de "sin datos".
                self.atraso += salto

    async def guardar_control(self) -> None:
        if not self.activo:
            return
        aviso = json.dumps({"i": self.id, "k": [{"t": "_control"}]})
        async with engine().begin() as c:
            v = (await c.execute(text("UPDATE vesta_coordinacion SET datos = CAST(:d AS jsonb), version = version + 1 "
                                      "WHERE id = 1 RETURNING version"), {"d": json.dumps(control.exportar())})).scalar_one()
            await c.execute(text("SELECT pg_notify(:canal, :p)"), {"canal": CANAL, "p": aviso})
        self.version = v

    # ------------------------------------------------------------------ liderazgo
    async def _arrendar(self) -> None:
        if not self.hay_publico():
            if self.lider:
                await self._soltar()
            return
        async with engine().begin() as c:
            fila = (await c.execute(text(ARRENDAR), {"yo": self.id, "real": time.time(), "virtual": ahora()})).first()
        if fila is None:
            if self.lider:
                log.info("instancia %s dejó de ser líder", self.id)
                await self._dejar()
            return
        hueco = time.time() - fila.real_previo if fila.real_previo else None
        if not self.lider or (hueco is not None and hueco > PAUSA_S):
            self.lider = True
            log.info("instancia %s es líder (antes: %s, sin latido hace %s s)", self.id, fila.lider_previo,
                     None if hueco is None else round(hueco, 1))
            self.asumir = (hueco, fila.virtual_previo)  # lo hace el bucle de trabajo

    async def _asumir(self, hueco: float | None, virtual_previo: datetime | None) -> None:
        if hueco is not None and hueco >= RESEMBRAR_S:
            log.info("nadie miró por %.1f h: vuelta al seed", hueco / 3600)
            await resembrar()
        else:
            # Primero la decisión sobre el estado compartido (rápida), después la recarga (lenta): así no se
            # pisa un escenario que otra instancia haya iniciado mientras esta recargaba.
            atraso = timedelta(0)
            if hueco is None or hueco >= CONTINUAR_S:
                await self._sincronizar(forzar=True)
                atraso = await self._despertar(virtual_previo)
            elif virtual_previo is not None:
                atraso = ahora() - virtual_previo  # pausa corta: la hora virtual siguió corriendo sin datos
            await self._recargar_vivo(forzar=True)
            if self.lider and atraso > timedelta(minutes=1):
                await control.recuperar_atraso(atraso)  # sin falsas alertas de "sin datos"
        self.gen_version_reloj = -1
        self.prox_perfiles = 0.0

    async def _despertar(self, virtual_previo: datetime | None) -> timedelta:
        """Nadie miraba: la demo sigue desde la hora real (o desde donde quedó, si iba adelantada), a x1.

        Devuelve cuánto avanzó la hora virtual sin datos."""
        await control.detener(solo_local=True)
        control.activo = None
        control.silenciados.clear()
        r = reloj()
        base = virtual_previo or r.ahora()
        r.fijar(base)
        r.velocidad, r.pausado = 1, False
        real = utc_ahora_real()
        atraso = timedelta(0)
        if real > base + timedelta(seconds=1):
            r.saltar_a(real)
            atraso = real - base
        if self.lider:
            await self.guardar_control()
        return atraso

    async def _soltar(self) -> None:
        async with engine().begin() as c:
            await c.execute(text("UPDATE vesta_coordinacion SET lider = NULL, lider_hasta = NULL, latido_real = :real, "
                                 "latido_virtual = :virtual WHERE id = 1 AND lider = :yo"),
                            {"yo": self.id, "real": time.time(), "virtual": ahora()})
        await self._dejar()

    async def _dejar(self) -> None:
        self.lider = False
        self.asumir = None
        self.gen = None
        await control.detener(solo_local=True)

    # ------------------------------------------------------------------ trabajo de la líder
    async def _generar(self, t: float) -> None:
        if self.gen is None:
            self.gen = GeneradorBase(_enviar, settings().sim_seed)
            self.prox_perfiles = 0.0
        if t >= self.prox_perfiles:
            self.prox_perfiles = t + 5
            self.gen.cargar_perfiles(control.perfiles())
        r = reloj()
        if r.version != self.gen_version_reloj:
            self.gen_version_reloj = r.version
            self.gen.reiniciar()
        self.gen.silenciados = control.silenciados
        if not r.pausado:
            await self.gen.paso(ahora(), r.velocidad)

    # ------------------------------------------------------------------ relevo del estado en vivo
    def _publicar(self, items: list[dict[str, Any]]) -> None:
        if self.salida is None:
            return
        lote: list[str] = []
        tam = 0
        for it in items:
            txt = _json(it)
            if len(txt) > MAX_NOTIFY - 200:
                txt = _json(_recortar(it))
            if len(txt) > MAX_NOTIFY - 200:
                txt = _json({"o": None, "p": None, "m": {"t": "_recargar"}})
            if lote and tam + len(txt) > MAX_NOTIFY - 200:
                self._encolar_salida(lote)
                lote, tam = [], 0
            lote.append(txt)
            tam += len(txt) + 1
        if lote:
            self._encolar_salida(lote)

    def _encolar_salida(self, lote: list[str]) -> None:
        assert self.salida is not None
        try:
            self.salida.put_nowait(f'{{"i":"{self.id}","k":[{",".join(lote)}]}}')
        except asyncio.QueueFull:  # pragma: no cover
            log.warning("cola de relevo llena: se pierde un aviso")

    async def _emisor(self) -> None:
        assert self.salida is not None
        while True:
            lote = [await self.salida.get()]
            while not self.salida.empty() and len(lote) < 50:
                lote.append(self.salida.get_nowait())
            try:
                async with engine().begin() as c:
                    for p in lote:
                        await c.execute(text("SELECT pg_notify(:canal, :p)"), {"canal": CANAL, "p": p})
            except asyncio.CancelledError:
                raise
            except Exception as e:  # pragma: no cover
                log.warning("no se pudo publicar el relevo (%s)", e)

    async def _escuchar(self) -> None:
        url = make_url(settings().url_db).set(drivername="postgresql").render_as_string(hide_password=False)
        primera = True
        while True:
            try:
                async with await psycopg.AsyncConnection.connect(url, autocommit=True) as conn:
                    await conn.execute(f"LISTEN {CANAL}")
                    self.escuchando = True
                    if not primera:
                        await self._recargar_vivo(forzar=True)  # lo que pasó mientras no escuchaba
                    primera = False
                    async for n in conn.notifies():
                        await self._recibir(n.payload)
            except asyncio.CancelledError:
                raise
            except Exception as e:
                log.warning("LISTEN se cortó (%s); reconectando…", e)
            finally:
                self.escuchando = False
            await asyncio.sleep(1)

    async def _recibir(self, payload: str) -> None:
        try:
            d = json.loads(payload)
            if d.get("i") == self.id:
                return
            items = []
            for it in d.get("k") or []:
                if it.get("t") == "_control":
                    self.sincronizar_ya = True
                else:
                    items.append(it)
            if not items:
                return
            recargar, mensajes = vivo.aplicar_relevo(items)
            if recargar:
                await self._recargar_vivo(avisar=False, forzar=True)
            for m in mensajes:
                vivo.encolar(*m)
            await vivo.emitir_pendientes(publicar=False)
        except Exception:  # pragma: no cover
            log.exception("relevo recibido")

    async def _recargar_vivo(self, avisar: bool = True, forzar: bool = False) -> None:
        if not forzar and time.monotonic() - self.ultima_recarga < 2:
            return
        self.ultima_recarga = time.monotonic()
        async with candado:
            async with sessionmaker()() as s:
                await vivo.cargar(s)
        if avisar and vivo.suscriptores:
            vivo.encolar(None, {"t": "recargar", "motivo": "sincronizar"})
            await vivo.emitir_pendientes(publicar=False)


async def vigilar() -> None:
    """Reglas temporales (R08, R10, R11) y escalamiento."""
    async with candado:
        async with sessionmaker()() as s:
            if await motor.tick(s):
                await s.commit()
        await vivo.emitir_pendientes()


async def _enviar(fuente: str, payload: Any) -> None:
    """Transporte del generador base cuando corre dentro de la API: directo a la ingesta, sin red."""
    try:
        await ingerir(fuente, payload)
    except Exception:  # pragma: no cover - un payload malo no puede frenar al generador
        log.exception("generador: no se pudo ingerir %s", fuente)


def _json(x: Any) -> str:
    return json.dumps(x, separators=(",", ":"), default=str)


def _recortar(it: dict[str, Any]) -> dict[str, Any]:
    """Quita lo pesado de un mensaje de relevo (el payload crudo del reloj)."""
    if it.get("t") == "_crudo":
        item = dict(it["item"])
        crudo = item.get("payload")
        texto = crudo if isinstance(crudo, str) else _json(crudo)
        item["payload"] = texto[:1500] + ("…" if len(texto) > 1500 else "")
        return {**it, "item": item}
    m = it.get("m") or {}
    if m.get("t") == "evento":
        return {**it, "m": {**m, "evento": {**m["evento"], "crudo": None}}}
    return it


coordinador = Coordinador()
