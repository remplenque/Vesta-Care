"""Ingesta HTTP (sección 13.2). El reloj genérico entra por TCP :7700 (ver ingest/tcp.py)."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, HTTPException, Request

from ..adapters.base import AdaptadorError
from ..domain.schemas import ResultadoIngesta
from ..ingest.pipeline import ingerir

router = APIRouter(tags=["ingesta"])


@router.post("/ingest/{fuente}", response_model=ResultadoIngesta)
@router.post("/api/ingest/{fuente}", response_model=ResultadoIngesta, include_in_schema=False)
async def ingest(fuente: Literal["gcare_4g", "health_connect", "healthkit", "generic_4g"], request: Request) -> ResultadoIngesta:
    cuerpo = await request.body()
    try:
        return await ingerir(fuente, cuerpo)
    except AdaptadorError as e:
        raise HTTPException(422, f"Payload no válido para {fuente}: {e}") from e
