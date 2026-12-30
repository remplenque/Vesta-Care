"""Interfaz común de adaptadores. Un reloj nuevo = un adaptador nuevo, nada más (principio "cualquier reloj").

Los adaptadores son funciones puras: traducen el payload de un proveedor a `EventoCrudoNormalizable`.
No acceden a la base de datos ni conocen reglas. El normalizador resuelve persona, consentimiento y zona.
"""

from __future__ import annotations

import json
import math
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any, Protocol

from ..domain.schemas import EventoCrudoNormalizable


class AdaptadorError(ValueError):
    """Payload que no se puede interpretar (responde 400 en la ingesta HTTP)."""


class Adaptador(Protocol):
    fuente: str

    def parse(self, payload: bytes | dict, recibido_en: datetime) -> list[EventoCrudoNormalizable]: ...


def a_datetime(valor: Any) -> datetime:
    """Acepta epoch (s), ISO 8601 con Z/offset o datetime. Devuelve UTC con tz."""
    if isinstance(valor, datetime):
        dt = valor
    elif isinstance(valor, int | float):
        try:
            dt = datetime.fromtimestamp(float(valor), tz=UTC)
        except (ValueError, OverflowError, OSError) as e:
            raise AdaptadorError(f"fecha inválida: {valor!r}") from e
    elif isinstance(valor, str):
        try:
            dt = datetime.fromisoformat(valor.replace("Z", "+00:00"))
        except ValueError as e:
            raise AdaptadorError(f"fecha inválida: {valor!r}") from e
    else:
        raise AdaptadorError(f"fecha inválida: {valor!r}")
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    try:
        return dt.astimezone(UTC)
    except OverflowError as e:
        raise AdaptadorError(f"fecha inválida: {valor!r}") from e


def _finito(texto: str) -> float:
    v = float(texto)  # json acepta NaN, Infinity y 1e999; un navegador no los puede leer de vuelta
    if not math.isfinite(v):
        raise AdaptadorError(f"número inválido: {texto}")
    return v


def leer_json(payload: bytes | bytearray) -> Any:
    try:
        return json.loads(payload, parse_constant=_finito, parse_float=_finito)
    except AdaptadorError:
        raise
    except ValueError as e:  # JSON mal formado o bytes que no son UTF-8
        raise AdaptadorError("JSON inválido") from e


def num(valor: Any, campo: str) -> float:
    try:
        v = float(valor)
    except (TypeError, ValueError, OverflowError) as e:
        raise AdaptadorError(f"{campo} no es numérico: {valor!r}") from e
    if not math.isfinite(v):
        raise AdaptadorError(f"{campo} no es numérico: {valor!r}")
    return v


_REGISTRO: dict[str, Adaptador] = {}


def registrar(adaptador: Adaptador) -> Adaptador:
    _REGISTRO[adaptador.fuente] = adaptador
    return adaptador


def adaptador_para(fuente: str) -> Adaptador:
    from . import gcare_4g, generic_4g, health_connect, healthkit  # noqa: F401  (registran)

    try:
        return _REGISTRO[fuente]
    except KeyError as e:
        raise AdaptadorError(f"fuente desconocida: {fuente}") from e


def fuentes_registradas() -> list[str]:
    adaptador_para("gcare_4g")
    return sorted(_REGISTRO)


Parser = Callable[[bytes | dict, datetime], list[EventoCrudoNormalizable]]
