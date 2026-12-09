"""API de Vesta Care (FastAPI)."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, select

from .core.config import reglas_cfg, settings
from .core.db import crear_tablas, sessionmaker
from .core.tiempo import ahora, reloj
from .domain.models import Organizacion
from .ingest import tcp
from .ingest.pipeline import candado
from .live.estado import vivo
from .routers import auth, ingesta, orgs, personas, sim, ws
from .rules import motor
from .sim_control import control

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("vesta")


async def vigilante() -> None:
    """Reglas temporales (R08, R10, R11) y escalamiento, cada `tick_segundos_reales`."""
    while True:
        await asyncio.sleep(float(reglas_cfg()["tick_segundos_reales"]))
        try:
            async with candado:
                async with sessionmaker()() as s:
                    if await motor.tick(s):
                        await s.commit()
                await vivo.emitir_pendientes()
        except Exception:  # pragma: no cover - el vigilante nunca debe morir
            log.exception("vigilante")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    cfg = settings()
    await crear_tablas()
    async with sessionmaker()() as s:
        hay = (await s.execute(select(func.count()).select_from(Organizacion))).scalar_one()
        if not hay:
            log.info("Base vacía: cargando seed…")
            from .seed.cargar import sembrar

            await sembrar(s, ahora=ahora())
    async with sessionmaker()() as s:
        await vivo.cargar(s)
    control.cargar()
    tareas: list[asyncio.Task] = []
    servidor = None
    if cfg.iniciar_vigilante:
        tareas.append(asyncio.create_task(vigilante()))
    if cfg.iniciar_tcp:
        try:
            servidor = await tcp.iniciar(cfg.tcp_host, cfg.tcp_port)
        except OSError as e:  # pragma: no cover
            log.warning("No se pudo abrir TCP :%s (%s)", cfg.tcp_port, e)
    log.info("Vesta API lista · demo=%s · reloj=%s", cfg.demo_mode, reloj().estado()["ahora_local"])
    yield
    await control.detener()
    for t in tareas:
        t.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await t
    if servidor:
        servidor.close()


def crear_app() -> FastAPI:
    app = FastAPI(title="Vesta Care API", version="0.1.0", lifespan=lifespan,
                  description="MVP de monitoreo de personas mayores con cualquier reloj. Datos 100 % ficticios.")
    app.add_middleware(CORSMiddleware, allow_origins=settings().cors_origins.split(","), allow_credentials=True,
                       allow_methods=["*"], allow_headers=["*"])

    @app.get("/health")
    @app.get("/api/health", include_in_schema=False)
    async def health() -> dict:
        return {"ok": True, "demo": settings().demo_mode, "ahora": ahora().isoformat(), "personas": len(vivo.personas),
                "suscriptores": len(vivo.suscriptores)}

    for r in (auth.router, orgs.router, personas.router, ingesta.router, ws.router):
        app.include_router(r)
    app.include_router(sim.router)
    app.include_router(sim.ws_router)
    return app


app = crear_app()
