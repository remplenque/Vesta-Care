"""Generador base de señales plausibles (sección 6.4). Funciones puras y deterministas.

El valor de una señal en un instante depende solo de (SIM_SEED, persona, señal, bucket de tiempo), así que
el seed de 24 h y el simulador en vivo producen la misma "persona" sin importar el orden de las llamadas.

Patrones diarios: FC más baja de noche; pasos concentrados entre 9:00–12:00 y 15:00–18:00; en la ELEAM
los residentes están en su habitación de 22:00 a 7:00 y en el comedor a las 8:30, 13:00 y 19:00.
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from . import geo

TZ = ZoneInfo("America/Santiago")

COMIDAS = ((8 * 60 + 30, 9 * 60 + 15), (13 * 60, 13 * 60 + 45), (19 * 60, 19 * 60 + 45))

# Cadencias en segundos virtuales por fuente (matriz 6.1).
CADENCIA: dict[str, dict[str, int]] = {
    "gcare_4g": {"fc": 300, "spo2": 1800, "loc": 60, "loc_quieto": 300, "pasos": 900, "bateria": 1800, "hb": 600},
    "generic_4g": {"fc": 600, "loc": 60, "loc_quieto": 300, "lk": 600},
    "health_connect": {"lote_min": 900, "lote_max": 2700, "fc": 600, "spo2": 3600, "loc": 600},
    "healthkit": {"lote_min": 300, "lote_max": 1800, "fc": 300, "spo2": 3600},
}


@dataclass
class Perfil:
    ref: str
    org_tipo: str  # ELEAM | FAMILIA
    fuente: str
    dispositivo: str  # IMEI o device id
    movilidad: str
    flags: list[str]
    sitio_lat: float
    sitio_lon: float
    plano: dict[str, Any] | None = None
    habitacion: str | None = None
    beacons: bool = False
    sin_senal_min: int = 0
    noches_sueno_corto: int = 0
    seed: int = 42
    extra: dict[str, Any] = field(default_factory=dict)

    @property
    def piso_habitacion(self) -> str:
        if self.plano and self.habitacion:
            c = geo.centro_zona(self.plano, self.habitacion)
            if c:
                return c[2]
        return "P1"


def _rng(p: Perfil, clave: str, bucket: int | str) -> random.Random:
    return random.Random(f"{p.seed}:{p.ref}:{clave}:{bucket}")


def _u(p: Perfil, clave: str, bucket: int | str) -> float:
    """Ruido uniforme en [-1, 1]."""
    return _rng(p, clave, bucket).uniform(-1, 1)


def _base(p: Perfil, clave: str, lo: float, hi: float) -> float:
    return _rng(p, f"base:{clave}", 0).uniform(lo, hi)


def minutos_local(t: datetime) -> int:
    loc = t.astimezone(TZ)
    return loc.hour * 60 + loc.minute


def es_noche(t: datetime) -> bool:
    m = minutos_local(t)
    return m >= 22 * 60 or m < 7 * 60


# ------------------------------------------------------------------ vitales
def fc(p: Perfil, t: datetime) -> float:
    m = minutos_local(t)
    v = _base(p, "fc", 64, 80)
    if m < 6 * 60 or m >= 23 * 60:
        v -= 9
    elif 9 * 60 <= m < 12 * 60 or 15 * 60 <= m < 18 * 60:
        v += 6 if p.movilidad != "dependiente" else 2
    if any(a <= m < b for a, b in COMIDAS):
        v += 3
    v += 4 * _u(p, "fc", int(t.timestamp() // 300))
    return float(round(max(48, min(112, v))))


def spo2(p: Perfil, t: datetime) -> float:
    v = _base(p, "spo2", 95, 98) + 0.9 * _u(p, "spo2", int(t.timestamp() // 1800))
    return float(round(max(93, min(99, v))))


def tasa_pasos_hora(p: Perfil, t: datetime) -> float:
    m = minutos_local(t)
    if m < 7 * 60 or m >= 22 * 60:
        return 0.0
    tasa = 950.0 if (9 * 60 <= m < 12 * 60 or 15 * 60 <= m < 18 * 60) else 260.0
    factor = {"autovalente": 1.0, "semivalente": 0.45, "dependiente": 0.08}.get(p.movilidad, 0.5)
    return tasa * factor * _base(p, "pasos", 0.8, 1.2)


def pasos(p: Perfil, t0: datetime, t1: datetime) -> int:
    """Pasos dados en [t0, t1). Integra la tasa por tramos de 5 min con ruido."""
    total = 0.0
    t = t0
    while t < t1:
        paso = min(timedelta(minutes=5), t1 - t)
        tasa = tasa_pasos_hora(p, t) * (1 + 0.35 * _u(p, "pasos", int(t.timestamp() // 300)))
        total += max(0.0, tasa) * paso.total_seconds() / 3600
        t += paso
    return int(round(total))


def sueno_noche(p: Perfil, despertar: datetime) -> tuple[datetime, datetime, int]:
    """Sesión de sueño que termina la mañana de `despertar` (fecha local). Devuelve (inicio, fin, minutos).

    Las fechas de `p.extra["dias_sueno_corto"]` (las calcula el seed) tienen menos de 5 h de sueño.
    """
    dia = despertar.astimezone(TZ).date()
    corto = dia in p.extra.get("dias_sueno_corto", set())
    r = _rng(p, "sueno", dia.isoformat())
    minutos = int(r.uniform(255, 292) if corto else r.uniform(375, 470))
    fin_local = datetime(dia.year, dia.month, dia.day, 7, 0, tzinfo=TZ) + timedelta(
        minutes=int(40 * _u(p, "despierta", dia.isoformat()))
    )
    inicio_local = fin_local - timedelta(minutes=minutos)
    tz = despertar.tzinfo
    return inicio_local.astimezone(tz), fin_local.astimezone(tz), minutos


# ------------------------------------------------------------------ dispositivo
def carga(p: Perfil, t: datetime) -> bool:
    """¿Está cargando (y por lo tanto fuera de la muñeca)?"""
    m = minutos_local(t)
    if p.fuente in ("gcare_4g", "generic_4g"):
        return 14 * 60 <= m < 15 * 60  # se carga después de almuerzo, con la cuidadora
    if p.fuente == "healthkit":
        return 7 * 60 + 15 <= m < 8 * 60
    return False


def bateria(p: Perfil, t: datetime) -> int:
    m = minutos_local(t)
    if p.fuente in ("gcare_4g", "generic_4g"):
        inicio = 15 * 60
        if 14 * 60 <= m < 15 * 60:
            return int(min(100, 30 + (m - 14 * 60) * 1.2))
        horas = ((m - inicio) % (24 * 60)) / 60
        return int(min(100, max(18, 100 - horas * 3.4 + 2 * _u(p, "bat", int(t.timestamp() // 3600)))))
    if p.fuente == "healthkit":
        horas = ((m - 8 * 60) % (24 * 60)) / 60
        return int(max(20, 100 - horas * 3.2))
    horas = ((m - 7 * 60) % (24 * 60)) / 60  # teléfono Android: carga de noche
    return int(max(25, 100 - horas * 4.0))


# ------------------------------------------------------------------ ubicación
def zona_eleam(p: Perfil, t: datetime) -> str:
    if not p.plano or not p.habitacion:
        return p.habitacion or "casa"
    m = minutos_local(t)
    if es_noche(t):
        return p.habitacion
    if any(a <= m < b for a, b in COMIDAS) and p.movilidad != "dependiente":
        return "COM"
    if p.movilidad == "dependiente":
        return p.habitacion
    slot = int(t.timestamp() // 1800)
    r = _rng(p, "zona", slot).random()
    piso = p.piso_habitacion
    estar = "EST" if piso == "P1" else ("EST2" if geo.zona_por_id(p.plano, "EST2") else "EST")
    pasillo = next((z["id"] for z in p.plano["zonas"] if z["tipo"] == "pasillo" and z.get("piso") == piso), None)
    exterior = p.plano.get("exterior") or []
    if r < 0.5:
        return p.habitacion
    if r < 0.8:
        return estar
    if r < 0.9 and pasillo:
        return pasillo
    if exterior and p.movilidad == "autovalente" and "riesgo_fuga" not in p.flags and (10 * 60 <= m < 12 * 60 or 15 * 60 <= m < 18 * 60):
        return exterior[0]["id"]
    return p.habitacion


def posicion_en_zona(p: Perfil, zona: str, t: datetime) -> tuple[float, float]:
    if not p.plano:
        dx, dy = 3 * _u(p, "px", int(t.timestamp() // 300)), 3 * _u(p, "py", int(t.timestamp() // 300))
        return geo.offset_a_latlon(p.sitio_lat, p.sitio_lon, dx, dy)
    z = geo.zona_por_id(p.plano, zona)
    if z is None:
        return p.sitio_lat, p.sitio_lon
    b = int(t.timestamp() // 300)
    x = z["x"] + z["w"] / 2 + (z["w"] / 2 - 0.6) * 0.8 * _u(p, "px", b)
    y = z["y"] + z["h"] / 2 + (z["h"] / 2 - 0.6) * 0.8 * _u(p, "py", b)
    return geo.plano_a_latlon(p.sitio_lat, p.sitio_lon, p.plano, x, y)


def zona_actual(p: Perfil, t: datetime) -> str:
    return zona_eleam(p, t) if p.org_tipo == "ELEAM" else "casa"


def beacon_de_zona(p: Perfil, zona: str) -> str | None:
    if not p.beacons or not p.plano:
        return None
    for b in p.plano.get("beacons", []):
        if b["zona"] == zona:
            return b["id"]
    return None


def silencio(p: Perfil, t: datetime, ahora_seed: datetime | None = None) -> bool:
    """r05 tiene el reloj sin señal hace `sin_senal_min` minutos respecto del momento del seed."""
    if not p.sin_senal_min or ahora_seed is None:
        return False
    return t >= ahora_seed - timedelta(minutes=p.sin_senal_min)
