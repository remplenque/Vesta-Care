"""WebSocket `/ws/orgs/{org}?token=` (sección 13.3). Cada usuario recibe solo lo que su rol puede ver."""

from __future__ import annotations

import asyncio
import contextlib
import time

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from ..core.auth import cargar_ctx, leer_token, resolver_org
from ..core.config import settings
from ..core.db import sessionmaker
from ..live.estado import vivo

router = APIRouter()


@router.websocket("/ws/orgs/{org}")
async def ws_org(ws: WebSocket, org: str, token: str = "") -> None:
    try:
        async with sessionmaker()() as s:
            ctx = await cargar_ctx(s, leer_token(token))
            o = await resolver_org(s, org)
    except HTTPException as e:
        await ws.close(code=4401 if e.status_code == 401 else 4404)
        return
    rol = ctx.rol(o.id)
    if rol is None:
        await ws.close(code=4403)
        return
    await ws.accept()
    sub = vivo.suscribir(ctx.usuario_id, o.id, rol)
    try:
        await ws.send_json(vivo.snapshot(o.id, rol, ctx.usuario_id))

        async def recibir() -> None:
            # El cliente puede pedir un snapshot nuevo ({"t":"snapshot"}) o mandar pings.
            while True:
                msg = await ws.receive_json()
                if isinstance(msg, dict) and msg.get("t") == "snapshot":
                    await sub.cola.put(vivo.snapshot(o.id, rol, ctx.usuario_id))

        lector = asyncio.create_task(recibir())
        fin = time.monotonic() + settings().ws_max_s if settings().ws_max_s > 0 else None
        try:
            while True:
                getter = asyncio.create_task(sub.cola.get())
                espera = None if fin is None else max(0.0, fin - time.monotonic())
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
