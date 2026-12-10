"""Reloj virtual compartido entre la API y el simulador.

La API es la dueña del reloj: guarda (base_real, base_virtual, velocidad, pausado) en memoria; el
simulador lo sincroniza con `GET /sim/estado` (y recibe los cambios al instante). La hora virtual es:

    virtual = base_virtual + (ahora_real - base_real) * velocidad     (si no está pausado)

Las ventanas de las reglas (10 min sostenidos, 30 min sin datos, 3 min de escalamiento) se miden en
hora virtual, así que a x60 una ventana de 10 min dura 10 s reales.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from .config import settings

VELOCIDADES_VALIDAS = (1, 10, 60, 360)


def tz_local() -> ZoneInfo:
    return ZoneInfo(settings().zona_horaria)


def utc_ahora_real() -> datetime:
    return datetime.now(UTC)


@dataclass
class RelojVirtual:
    base_real: float = field(default_factory=time.time)
    base_virtual: datetime = field(default_factory=utc_ahora_real)
    velocidad: int = 1
    pausado: bool = False
    version: int = 0  # cambia en cada ajuste; el simulador detecta saltos

    def ahora(self) -> datetime:
        if self.pausado:
            return self.base_virtual
        delta = (time.time() - self.base_real) * self.velocidad
        return self.base_virtual + timedelta(seconds=delta)

    def _rebase(self) -> None:
        self.base_virtual = self.ahora()
        self.base_real = time.time()
        self.version += 1

    def set_velocidad(self, x: int) -> None:
        if x not in VELOCIDADES_VALIDAS:
            raise ValueError(f"velocidad inválida: {x}")
        self._rebase()
        self.velocidad = x

    def pausar(self, pausado: bool = True) -> None:
        self._rebase()
        self.pausado = pausado

    def saltar_a(self, destino: datetime) -> None:
        """Mueve la hora virtual (solo hacia adelante; ver DECISIONES.md D-006)."""
        self._rebase()
        if destino > self.base_virtual:
            self.base_virtual = destino
            self.version += 1

    def fijar(self, destino: datetime) -> None:
        """Pone la hora virtual en `destino` (en cualquier sentido). Lo usan los tests y el reset."""
        self.base_real = time.time()
        self.base_virtual = destino
        self.version += 1

    def reiniciar(self) -> None:
        self.base_real = time.time()
        self.base_virtual = utc_ahora_real()
        self.velocidad = 1
        self.pausado = False
        self.version += 1

    def proxima_hora_local(self, hhmm: str) -> datetime:
        """Próxima ocurrencia futura (en hora virtual) de HH:MM en America/Santiago, en UTC."""
        h, m = (int(x) for x in hhmm.split(":"))
        ahora_local = self.ahora().astimezone(tz_local())
        cand = ahora_local.replace(hour=h, minute=m, second=0, microsecond=0)
        if cand <= ahora_local:
            cand = cand + timedelta(days=1)
        return cand.astimezone(UTC)

    def exportar(self) -> dict:
        """Lo mínimo para rehacer el reloj en otra instancia (ver vesta/coordinacion.py)."""
        return {"base_real": self.base_real, "base_virtual": self.base_virtual.isoformat(), "velocidad": self.velocidad,
                "pausado": self.pausado, "version": self.version}

    def importar(self, d: dict) -> None:
        self.base_real = float(d["base_real"])
        self.base_virtual = datetime.fromisoformat(d["base_virtual"])
        self.velocidad, self.pausado, self.version = int(d["velocidad"]), bool(d["pausado"]), int(d["version"])

    def estado(self) -> dict:
        ahora = self.ahora()
        return {
            "ahora": ahora.isoformat(),
            "ahora_local": ahora.astimezone(tz_local()).isoformat(),
            "velocidad": self.velocidad,
            "pausado": self.pausado,
            "version": self.version,
            "base_real": self.base_real,
            "base_virtual": self.base_virtual.isoformat(),
        }


_reloj = RelojVirtual()


def reloj() -> RelojVirtual:
    return _reloj


def ahora() -> datetime:
    """Hora virtual actual (UTC). En producción (DEMO_MODE=false) es la hora real."""
    if not settings().demo_mode:
        return utc_ahora_real()
    return _reloj.ahora()


def hora_local(dt: datetime) -> datetime:
    return dt.astimezone(tz_local())


def en_rango_horario(dt: datetime, desde: str, hasta: str) -> bool:
    """True si la hora local de `dt` cae en [desde, hasta). Soporta rangos que cruzan medianoche."""
    loc = hora_local(dt)
    minutos = loc.hour * 60 + loc.minute
    d_h, d_m = (int(x) for x in desde.split(":"))
    h_h, h_m = (int(x) for x in hasta.split(":"))
    d, h = d_h * 60 + d_m, h_h * 60 + h_m
    if d <= h:
        return d <= minutos < h
    return minutos >= d or minutos < h
