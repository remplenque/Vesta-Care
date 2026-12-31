"""API de Vesta Care (FastAPI)."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, select

from .coordinacion import coordinador
from .core.config import secreto_jwt, settings
from .core.db import candado_global, crear_tablas, sessionmaker
from .core.seguridad import Seguridad
from .core.tiempo import ahora, reloj
from .domain.models import Organizacion
from .ingest import tcp
from .live.estado import vivo
from .routers import auth, ingesta, orgs, personas, sim, ws
from .sim_control import CANDADO_RESET, control

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("vesta")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    cfg = settings()
    secreto_jwt()  # fuera de la demo, sin un secreto propio no arranca
    if not cfg.demo_mode and not cfg.ingest_key:
        log.warning("Falta INGEST_KEY: la ingesta por HTTP va a rechazar todo.")
    # Con varias instancias arrancando a la vez (Vercel), solo una crea las tablas y carga el seed.
    async with candado_global(CANDADO_RESET):
        await crear_tablas()
        async with sessionmaker()() as s:
            hay = (await s.execute(select(func.count()).select_from(Organizacion))).scalar_one()
            if not hay:
                log.info("Base vacía: cargando seed…")
                from .seed.cargar import sembrar

                await sembrar(s, ahora=ahora())
    control.cargar()
    await coordinador.iniciar()  # con varias instancias: el reloj y el escenario vienen de la base
    async with sessionmaker()() as s:
        await vivo.cargar(s)
    # Reglas temporales, generador base (SIM_EN_PROCESO) y, con varias instancias, liderazgo y relevo.
    coordinador.arrancar()
    servidor = None
    if cfg.iniciar_tcp:
        try:
            servidor = await tcp.iniciar(cfg.tcp_host, cfg.tcp_port)
        except OSError as e:  # pragma: no cover
            log.warning("No se pudo abrir TCP :%s (%s)", cfg.tcp_port, e)
    log.info("Vesta API lista · demo=%s · reloj=%s", cfg.demo_mode, reloj().estado()["ahora_local"])
    yield
    await coordinador.detener()
    await control.detener(solo_local=coordinador.activo)
    if servidor:
        servidor.close()


def crear_app() -> FastAPI:
    demo = settings().demo_mode
    app = FastAPI(title="Vesta Care API", version="0.1.0", lifespan=lifespan,
                  docs_url="/docs" if demo else None, redoc_url=None, openapi_url="/openapi.json" if demo else None,
                  description="MVP de monitoreo de personas mayores con cualquier reloj. Datos 100 % ficticios.")
    app.add_middleware(CORSMiddleware, allow_origins=settings().origenes, allow_credentials=True,
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["authorization", "content-type"])
    app.add_middleware(Seguridad)

    @app.get("/health")
    @app.get("/api/health", include_in_schema=False)
    async def health() -> dict:
        return {"ok": True, "demo": settings().demo_mode, "ahora": ahora().isoformat(), "personas": len(vivo.personas),
                "suscriptores": len(vivo.suscriptores), **coordinador.estado()}

    for r in (auth.router, orgs.router, personas.router, ingesta.router, ws.router):
        app.include_router(r)
    app.include_router(sim.router)
    app.include_router(sim.ws_router)
    return app


app = crear_app()
