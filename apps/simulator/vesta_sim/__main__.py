"""`python -m vesta_sim` (o `make sim`): generador base + escenarios + API de control en :8100.

Variables: VESTA_API (http://127.0.0.1:8000), VESTA_TCP_HOST (127.0.0.1), VESTA_TCP_PORT (7700),
SIM_PORT (8100), SIM_SEED (42), SIM_SEED_DIR (seed/), SIM_ESCENARIO (opcional, p. ej. S02 al iniciar).
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import FastAPI, HTTPException

from .escenarios import Sitio, cargar_escenarios, ejecutar
from .motor import GeneradorBase
from .red import Red, RelojSincronizado

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("vesta_sim")

RAIZ = Path(__file__).resolve().parents[3]
API = os.environ.get("VESTA_API", "http://127.0.0.1:8000")
SEED_DIR = Path(os.environ.get("SIM_SEED_DIR", RAIZ / "seed"))


class Simulador:
    def __init__(self) -> None:
        self.red = Red(API, os.environ.get("VESTA_TCP_HOST", "127.0.0.1"), int(os.environ.get("VESTA_TCP_PORT", "7700")))
        self.reloj = RelojSincronizado()
        self.base = GeneradorBase(self.red.enviar, int(os.environ.get("SIM_SEED", "42")))
        self.escenarios = cargar_escenarios(SEED_DIR / "escenarios")
        self.tarea_esc: asyncio.Task | None = None
        self.cancelado = asyncio.Event()
        self.escenario: dict[str, Any] | None = None
        self.conectado = False

    # transporte para el intérprete de escenarios
    def ahora(self) -> datetime:
        return self.reloj.ahora()

    async def enviar(self, fuente: str, payload: Any) -> None:
        await self.red.enviar(fuente, payload)

    async def accion(self, datos: dict[str, Any]) -> None:
        clave = str(datos.get("imei") or datos.get("device_id") or "")
        if datos["accion"] == "silenciar":
            self.base.silenciados.add(clave)
        elif datos["accion"] == "reanudar":
            self.base.silenciados.discard(clave)
        else:
            await self.red.accion_api(datos)
            await self.refrescar_perfiles()

    async def sincronizar(self) -> None:
        e = await self.red.estado_api()
        if self.reloj.actualizar(e):
            self.base.reiniciar()
        self.conectado = True

    async def refrescar_perfiles(self) -> None:
        self.base.cargar_perfiles(await self.red.perfiles())

    def sitios(self) -> dict[str, Sitio]:
        return {d: Sitio(e.perfil.sitio_lat, e.perfil.sitio_lon) for d, e in self.base.dispositivos.items()}

    async def bucle_base(self) -> None:
        contador = 0
        while True:
            try:
                if contador % 8 == 0:
                    await self.sincronizar()
                if contador % 40 == 0:
                    await self.refrescar_perfiles()
                if not self.reloj.pausado:
                    await self.base.paso(self.reloj.ahora(), self.reloj.velocidad)
            except Exception as e:  # noqa: BLE001 - la API puede estar reiniciando
                if self.conectado:
                    log.warning("sin conexión con la API (%s); reintentando…", e)
                self.conectado = False
                await asyncio.sleep(2)
            contador += 1
            await asyncio.sleep(0.25)

    async def iniciar_escenario(self, eid: str, inicio: datetime | None) -> None:
        await self.detener_escenario()
        await self.sincronizar()
        await self.refrescar_perfiles()
        esc = self.escenarios[eid]
        self.cancelado = asyncio.Event()
        self.escenario = {"id": eid, "inicio": (inicio or self.ahora()).isoformat(), "paso": -1}

        def al_paso(i: int, _paso: dict) -> None:
            if self.escenario:
                self.escenario["paso"] = i

        async def correr() -> None:
            try:
                await ejecutar(esc, self, self.sitios(), inicio, self.cancelado, al_paso)
            except Exception:  # pragma: no cover
                log.exception("escenario %s falló", eid)
            finally:
                if self.escenario and self.escenario["id"] == eid:
                    self.escenario = None

        self.tarea_esc = asyncio.create_task(correr())
        log.info("escenario %s iniciado", eid)

    async def detener_escenario(self) -> None:
        self.cancelado.set()
        if self.tarea_esc and not self.tarea_esc.done():
            self.tarea_esc.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await self.tarea_esc
        self.base.silenciados.clear()
        self.escenario = None


sim = Simulador()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    tarea = asyncio.create_task(sim.bucle_base())
    if eid := os.environ.get("SIM_ESCENARIO"):
        async def diferido() -> None:
            while not sim.conectado:
                await asyncio.sleep(0.5)
            with contextlib.suppress(Exception):
                await sim.red.http.post(f"{API}/sim/escenarios/{eid}/iniciar")
        asyncio.create_task(diferido())
    log.info("Simulador listo · API %s · %d escenarios", API, len(sim.escenarios))
    yield
    tarea.cancel()
    await sim.detener_escenario()
    await sim.red.cerrar()


app = FastAPI(title="Vesta simulador", lifespan=lifespan)


@app.get("/estado")
async def estado() -> dict:
    return {"conectado": sim.conectado, "reloj": sim.reloj.ahora().isoformat(), "velocidad": sim.reloj.velocidad,
            "pausado": sim.reloj.pausado, "dispositivos": len(sim.base.dispositivos), "silenciados": sorted(sim.base.silenciados),
            "escenario": sim.escenario, "enviados": sim.red.enviados, "errores": sim.red.errores, "base_activa": sim.base.activo}


@app.post("/reloj")
async def reloj() -> dict:
    await sim.sincronizar()
    return {"ok": True}


@app.post("/escenarios/{eid}/ejecutar")
async def ejecutar_escenario(eid: str, body: dict | None = None) -> dict:
    if eid not in sim.escenarios:
        raise HTTPException(404, "Escenario no encontrado")
    inicio = datetime.fromisoformat(body["inicio"]) if body and body.get("inicio") else None
    await sim.iniciar_escenario(eid, inicio)
    return {"ok": True}


@app.post("/escenarios/detener")
async def detener() -> dict:
    await sim.detener_escenario()
    return {"ok": True}


@app.post("/base")
async def base(body: dict) -> dict:
    sim.base.activo = bool(body.get("activo", True))
    return {"activo": sim.base.activo}


def main() -> None:
    uvicorn.run(app, host=os.environ.get("SIM_HOST", "127.0.0.1"), port=int(os.environ.get("SIM_PORT", "8100")),
                log_level="warning")


if __name__ == "__main__":
    main()
