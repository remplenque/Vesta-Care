"""Ingesta HTTP (sección 13.2). El reloj genérico entra por TCP :7700 (ver ingest/tcp.py)."""

from __future__ import annotations

import hmac
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Request

from ..adapters.base import AdaptadorError
from ..core.config import settings
from ..domain.schemas import ResultadoIngesta
from ..ingest.pipeline import ingerir


def _reloj_autorizado(x_vesta_key: str = Header("")) -> None:
    """Sin esto, quien sepa un IMEI (viene impreso en el reloj) puede inventar una caída o tapar una real."""
    cfg = settings()
    if cfg.demo_mode and not cfg.ingest_key:
        return
    if not cfg.ingest_key or not hmac.compare_digest(x_vesta_key.encode(), cfg.ingest_key.encode()):
        raise HTTPException(401, "Falta la clave de ingesta o no es la correcta")


router = APIRouter(tags=["ingesta"], dependencies=[Depends(_reloj_autorizado)])


@router.post("/ingest/{fuente}", response_model=ResultadoIngesta)
@router.post("/api/ingest/{fuente}", response_model=ResultadoIngesta, include_in_schema=False)
async def ingest(fuente: Literal["gcare_4g", "health_connect", "healthkit", "generic_4g"], request: Request) -> ResultadoIngesta:
    cuerpo = await request.body()
    try:
        return await ingerir(fuente, cuerpo)
    except AdaptadorError as e:
        raise HTTPException(422, f"Payload no válido para {fuente}: {e}") from e
