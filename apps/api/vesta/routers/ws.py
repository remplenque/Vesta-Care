"""WebSocket `/ws/orgs/{org}` (sección 13.3), con la cookie de sesión. Cada usuario recibe solo lo que su rol puede ver."""

from __future__ import annotations

import asyncio
import contextlib
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from ..core.auth import abrir_sesion, resolver_org
from ..core.config import settings
from ..core.db import sessionmaker
from ..core.seguridad import origen_permitido
from ..live.estado import vivo

router = APIRouter()
ENTRE_PEDIDOS_S = 0.25  # quien pide snapshots en ráfaga espera su turno: ninguno se pierde


async def _rechazar(ws: WebSocket, codigo: int) -> None:
    """Se acepta y se cierra: rechazar antes de aceptar llega al navegador como un 1006 sin motivo, igual que una caída
    de red, y el cliente reintentaría para siempre en vez de pedir que la persona entre de nuevo."""
    await ws.accept()
    await ws.close(code=codigo)


@router.websocket("/ws/orgs/{org}")
async def ws_org(ws: WebSocket, org: str) -> None:
    if not origen_permitido(ws.headers):  # otra página usando la cookie de quien la visita
        await ws.close(code=4403)
        return
    try:
        async with sessionmaker()() as s:
            ctx, cred = await abrir_sesion(s, ws)
            o = await resolver_org(s, org)
    except HTTPException as e:
        await _rechazar(ws, 4401 if e.status_code == 401 else 4404)
        return
    rol = ctx.rol(o.id)
    if rol is None:
        await _rechazar(ws, 4403)
        return
    await ws.accept()
    sub = vivo.suscribir(ctx.usuario_id, o.id, rol)
    try:
        await ws.send_json(vivo.snapshot(o.id, rol, ctx.usuario_id))

        async def recibir() -> None:
            # El cliente puede pedir un snapshot nuevo ({"t":"snapshot"}) o mandar pings.
            while True:
                msg = await ws.receive_json()
                if isinstance(msg, dict) and msg.get("t") == "ping":  # ¿sigue ahí? Una red caída no avisa por sí sola
                    await sub.cola.put({"t": "pong"})
                elif isinstance(msg, dict) and msg.get("t") == "snapshot":
                    await sub.cola.put(vivo.snapshot(o.id, rol, ctx.usuario_id))
                await asyncio.sleep(ENTRE_PEDIDOS_S)

        lector = asyncio.create_task(recibir())
        # Tope de la plataforma, o cuando vence la sesión: el cliente se reconecta y ahí se vuelve a revisar quién es.
        bucle = asyncio.get_running_loop()
        dura = (cred.vence - datetime.now(UTC)).total_seconds() + 1
        fin = bucle.time() + (min(dura, settings().ws_max_s) if settings().ws_max_s > 0 else dura)
        try:
            while True:
                getter = asyncio.create_task(sub.cola.get())
                espera = max(0.0, fin - bucle.time())
                hecho, _ = await asyncio.wait({getter, lector}, timeout=espera, return_when=asyncio.FIRST_COMPLETED)
                if not hecho:  # tiempo cumplido: el cliente se reconecta al tiro (y recibe un snapshot nuevo)
                    getter.cancel()
                    await ws.close(code=4000, reason="renovar")
                    break
                if lector in hecho:
                    getter.cancel()
                    break
                msg = getter.result()
                if msg["t"] == "_cerrar":  # le quitaron el acceso mientras miraba
                    await ws.close(code=4403)
                    break
                await ws.send_json(msg)
        finally:
            lector.cancel()
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        vivo.desuscribir(sub)
        with contextlib.suppress(Exception):
            await ws.close()
