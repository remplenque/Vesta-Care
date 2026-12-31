"""Transporte por red: webhooks HTTP a la API y tramas TCP al puerto :7700, como los relojes reales."""

from __future__ import annotations

import asyncio
import logging
import os
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

log = logging.getLogger("vesta_sim.red")


@dataclass
class RelojSincronizado:
    """Copia local del reloj virtual de la API: virtual = base_virtual + (real - base_real) * velocidad."""

    base_real: float = field(default_factory=time.time)
    base_virtual: datetime = field(default_factory=lambda: datetime.now(UTC))
    velocidad: int = 1
    pausado: bool = False
    version: int = -1

    def ahora(self) -> datetime:
        if self.pausado:
            return self.base_virtual
        return self.base_virtual + timedelta(seconds=(time.time() - self.base_real) * self.velocidad)

    def actualizar(self, e: dict[str, Any]) -> bool:
        """Devuelve True si hubo un salto (cambió la versión)."""
        cambio = e["version"] != self.version
        self.base_real = float(e["base_real"])
        self.base_virtual = datetime.fromisoformat(e["base_virtual"])
        self.velocidad, self.pausado, self.version = int(e["velocidad"]), bool(e["pausado"]), int(e["version"])
        return cambio


class Red:
    def __init__(self, api: str, tcp_host: str, tcp_port: int) -> None:
        self.api = api.rstrip("/")
        self.tcp_host, self.tcp_port = tcp_host, tcp_port
        # La misma INGEST_KEY de la API, si la hay (fuera de la demo es obligatoria).
        clave = os.environ.get("INGEST_KEY")
        self.http = httpx.AsyncClient(timeout=10, headers={"X-Vesta-Key": clave} if clave else None)
        self.tcp: dict[str, tuple[asyncio.StreamReader, asyncio.StreamWriter]] = {}
        self.lectores: set[asyncio.Task] = set()  # sin una referencia, el recolector puede botar la tarea a medio leer
        self.enviados: dict[str, int] = {}
        self.errores = 0

    async def cerrar(self) -> None:
        await self.http.aclose()
        for _, w in self.tcp.values():
            w.close()

    async def estado_api(self) -> dict[str, Any]:
        r = await self.http.get(f"{self.api}/sim/estado")
        r.raise_for_status()
        return r.json()

    async def perfiles(self) -> list[dict[str, Any]]:
        r = await self.http.get(f"{self.api}/sim/perfiles")
        r.raise_for_status()
        return r.json()

    async def enviar(self, fuente: str, payload: dict[str, Any] | bytes) -> None:
        try:
            if fuente == "generic_4g":
                await self._tcp(payload if isinstance(payload, bytes) else str(payload).encode())
            else:
                r = await self.http.post(f"{self.api}/ingest/{fuente}", json=payload)
                if r.status_code >= 400:
                    self.errores += 1
                    log.warning("ingesta %s → %s %s", fuente, r.status_code, r.text[:200])
                    return
            self.enviados[fuente] = self.enviados.get(fuente, 0) + 1
        except (httpx.HTTPError, OSError) as e:
            self.errores += 1
            log.warning("no se pudo enviar %s: %s", fuente, e)

    async def _tcp(self, trama: bytes) -> None:
        imei = trama.split(b"*")[1].decode() if b"*" in trama else "?"
        for intento in range(2):
            con = self.tcp.get(imei)
            if con is None:
                con = await asyncio.open_connection(self.tcp_host, self.tcp_port)
                self.tcp[imei] = con
                tarea = asyncio.create_task(self._drenar(imei, con[0]))
                self.lectores.add(tarea)
                tarea.add_done_callback(self.lectores.discard)
            try:
                con[1].write(trama)
                await con[1].drain()
                return
            except (ConnectionError, OSError):
                self._soltar(imei, con[0])
                if intento:
                    raise

    def _soltar(self, imei: str, reader: asyncio.StreamReader) -> None:
        """Cierra una conexión caída, solo si sigue siendo la vigente: el reloj pudo haber abierto otra entremedio."""
        con = self.tcp.get(imei)
        if con is not None and con[0] is reader:
            del self.tcp[imei]
            con[1].close()

    async def _drenar(self, imei: str, reader: asyncio.StreamReader) -> None:
        """Lee las respuestas del servidor (LK) para que el búfer no se llene."""
        try:
            while await reader.read(1024):
                pass
        except (ConnectionError, OSError):
            pass
        self._soltar(imei, reader)

    async def accion_api(self, datos: dict[str, Any]) -> None:
        try:
            r = await self.http.post(f"{self.api}/sim/acciones", json=datos)
        except httpx.HTTPError as e:  # sin red se pierde esta acción, no el resto del escenario
            self.errores += 1
            log.warning("no se pudo hacer %s: %s", datos.get("accion"), e)
            return
        if r.status_code >= 400:
            log.warning("acción %s → %s", datos.get("accion"), r.text[:200])
