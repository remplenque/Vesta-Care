"""Geometría simple: metros <-> lat/lon (equirectangular local), geocercas y plano.

Convención (DECISIONES.md D-007): el centro del rectángulo que envuelve el plano (zonas del primer piso +
exterior) coincide con la lat/lon del sitio. `x` crece hacia el este y `y` hacia el norte.
"""

from __future__ import annotations

import math
from typing import Any

M_POR_GRADO_LAT = 111_320.0


def offset_a_latlon(lat0: float, lon0: float, dx_m: float, dy_m: float) -> tuple[float, float]:
    lat = lat0 + dy_m / M_POR_GRADO_LAT
    lon = lon0 + dx_m / (M_POR_GRADO_LAT * math.cos(math.radians(lat0)))
    return round(lat, 6), round(lon, 6)


def latlon_a_offset(lat0: float, lon0: float, lat: float, lon: float) -> tuple[float, float]:
    dy = (lat - lat0) * M_POR_GRADO_LAT
    dx = (lon - lon0) * M_POR_GRADO_LAT * math.cos(math.radians(lat0))
    return dx, dy


def distancia_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _punto_en_poligono(x: float, y: float, puntos: list[tuple[float, float]]) -> bool:
    dentro = False
    j = len(puntos) - 1
    for i in range(len(puntos)):
        xi, yi = puntos[i]
        xj, yj = puntos[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi:
            dentro = not dentro
        j = i
    return dentro


def dentro_geocerca(geocerca: dict[str, Any], lat0: float, lon0: float, lat: float, lon: float) -> bool:
    if geocerca.get("tipo") == "poligono":
        pts = [(p[1], p[0]) for p in geocerca.get("puntos", [])]  # (lon, lat)
        return _punto_en_poligono(lon, lat, pts)
    return distancia_m(lat0, lon0, lat, lon) <= float(geocerca.get("radio_m", 50))


def piso_base(plano: dict[str, Any]) -> str:
    """El primer piso del plano: el del terreno. También con un plano sin pisos (a medio armar)."""
    return next((p["id"] for p in plano.get("pisos") or []), "P1")


def centro_plano(plano: dict[str, Any]) -> tuple[float, float]:
    base = piso_base(plano)
    rects = [z for z in plano.get("zonas") or [] if z.get("piso", "P1") == base]
    rects += list(plano.get("exterior") or [])
    if not rects:
        return 0.0, 0.0
    x0 = min(r["x"] for r in rects)
    y0 = min(r["y"] for r in rects)
    x1 = max(r["x"] + r["w"] for r in rects)
    y1 = max(r["y"] + r["h"] for r in rects)
    return (x0 + x1) / 2, (y0 + y1) / 2


def plano_a_latlon(lat0: float, lon0: float, plano: dict[str, Any], x: float, y: float) -> tuple[float, float]:
    cx, cy = centro_plano(plano)
    return offset_a_latlon(lat0, lon0, x - cx, y - cy)


def latlon_a_plano(lat0: float, lon0: float, plano: dict[str, Any], lat: float, lon: float) -> tuple[float, float]:
    cx, cy = centro_plano(plano)
    dx, dy = latlon_a_offset(lat0, lon0, lat, lon)
    return cx + dx, cy + dy


def zona_en_punto(plano: dict[str, Any], x: float, y: float, piso: str | None = None) -> str | None:
    """Zona (o exterior) que contiene el punto. Si hay varias, gana la más pequeña."""
    base = piso_base(plano)
    piso = piso or base
    candidatas = [z for z in plano.get("zonas") or [] if z.get("piso", "P1") == piso]
    if piso == base:  # el patio está en el suelo, no a la altura del segundo piso
        candidatas += [{**e, "tipo": "patio"} for e in plano.get("exterior") or []]
    dentro = [z for z in candidatas if z["x"] <= x <= z["x"] + z["w"] and z["y"] <= y <= z["y"] + z["h"]]
    if not dentro:
        return None
    return min(dentro, key=lambda z: z["w"] * z["h"])["id"]


def centro_zona(plano: dict[str, Any], zona_id: str) -> tuple[float, float, str] | None:
    for z in list(plano.get("zonas", [])) + list(plano.get("exterior", [])):
        if z["id"] == zona_id:
            return z["x"] + z["w"] / 2, z["y"] + z["h"] / 2, z.get("piso", "P1")
    return None


def zona_por_id(plano: dict[str, Any], zona_id: str) -> dict[str, Any] | None:
    for z in list(plano.get("zonas", [])) + list(plano.get("exterior", [])):
        if z["id"] == zona_id:
            return z
    return None
