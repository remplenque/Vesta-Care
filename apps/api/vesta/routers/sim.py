"""Control del simulador (sección 13.4). Solo existe con DEMO_MODE=true."""

from __future__ import annotations

import asyncio
import contextlib
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

from ..core.config import settings
from ..core.tiempo import VELOCIDADES_VALIDAS
from ..live.estado import vivo
from ..sim_control import control, resembrar


def _solo_demo() -> None:
    if not settings().demo_mode:
        raise HTTPException(404)


router = APIRouter(tags=["simulador"], dependencies=[Depends(_solo_demo)])


class VelocidadIn(BaseModel):
    x: int


class PausaIn(BaseModel):
    pausado: bool | None = None


def _rutas(path: str):
    """Monta cada ruta en /sim/... (spec) y /api/sim/... (proxy de la web)."""

    def deco(fn):
        return fn

    return deco


@router.get("/sim/estado")
@router.get("/api/sim/estado", include_in_schema=False)
async def estado() -> dict:
    return control.estado()


@router.get("/sim/escenarios")
@router.get("/api/sim/escenarios", include_in_schema=False)
async def escenarios() -> list[dict]:
    return [e.resumen() for e in control.escenarios.values()]


@router.post("/sim/escenarios/{eid}/iniciar")
@router.post("/api/sim/escenarios/{eid}/iniciar", include_in_schema=False)
async def iniciar(eid: str) -> dict:
    if eid not in control.escenarios:
        raise HTTPException(404, "Escenario no encontrado")
    return await control.iniciar(eid)


@router.post("/sim/escenarios/detener")
@router.post("/api/sim/escenarios/detener", include_in_schema=False)
async def detener() -> dict:
    await control.detener()
    return control.estado()


@router.post("/sim/velocidad")
@router.post("/api/sim/velocidad", include_in_schema=False)
async def velocidad(body: VelocidadIn) -> dict:
    if body.x not in VELOCIDADES_VALIDAS:
        raise HTTPException(422, f"Velocidades válidas: {VELOCIDADES_VALIDAS}")
    await control.velocidad(body.x)
    return control.estado()


@router.post("/sim/pausar")
@router.post("/api/sim/pausar", include_in_schema=False)
async def pausar(body: PausaIn | None = None) -> dict:
    await control.pausar(body.pausado if body else None)
    return control.estado()


@router.post("/sim/reset")
@router.post("/api/sim/reset", include_in_schema=False)
async def reset() -> dict:
    resumen = await resembrar()
    return {**control.estado(), "seed": resumen}


@router.post("/sim/acciones")
async def acciones(body: dict[str, Any]) -> dict:
    """Acciones de los escenarios que no son payloads de reloj (consentimiento, preparar traslado)."""
    try:
        return await control.accion(body)
    except (KeyError, ValueError) as e:
        raise HTTPException(422, str(e)) from e


@router.get("/sim/perfiles")
async def perfiles() -> list[dict]:
    """Perfiles de dispositivo para el generador base del simulador (cambian con traslados y asignaciones)."""
    return control.perfiles()


@router.get("/sim/log")
@router.get("/api/sim/log", include_in_schema=False)
async def log() -> list[dict]:
    return list(vivo.log_crudo)[-100:]


ws_router = APIRouter()


@ws_router.websocket("/ws/demo")
async def ws_demo(ws: WebSocket) -> None:
    """Log en vivo de payloads crudos por fuente + estado del reloj (panel del simulador)."""
    if not settings().demo_mode:
        await ws.close(code=4404)
        return
    await ws.accept()
    q: asyncio.Queue = asyncio.Queue(maxsize=500)
    vivo.demo_subs.append(q)
    try:
        await ws.send_json({"t": "estado", **control.estado(), "log": list(vivo.log_crudo)[-50:]})

        async def reloj_periodico() -> None:
            while True:
                await asyncio.sleep(1)
                await q.put({"t": "estado", **control.estado()})

        tarea = asyncio.create_task(reloj_periodico())
        fin = time.monotonic() + settings().ws_max_s if settings().ws_max_s > 0 else None
        try:
            while True:
                if fin is None:
                    msg = await q.get()
                else:
                    try:
                        msg = await asyncio.wait_for(q.get(), timeout=max(0.0, fin - time.monotonic()))
                    except TimeoutError:
                        await ws.close(code=4000, reason="renovar")
                        break
                await ws.send_json(msg)
        finally:
            tarea.cancel()
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        with contextlib.suppress(ValueError):
            vivo.demo_subs.remove(q)


_ = _rutas
