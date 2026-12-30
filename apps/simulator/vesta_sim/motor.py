"""Generador base en vivo (escenario S01 "Día normal" corriendo indefinidamente).

Cada reloj emite con la cadencia de su fuente (matriz 6.1). Las fuentes de consumo acumulan muestras y
las mandan en lote cada 15–45 min (Health Connect) o 5–30 min (HealthKit), así la latencia es real.
A velocidades altas se limita a un envío cada ~1,5 s reales por señal para no saturar la ingesta.
"""

from __future__ import annotations

import random
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from . import generador as gen
from . import geo
from . import payloads as pl
from .generador import Perfil

Enviar = Callable[[str, Any], Awaitable[None]]
MIN_REAL_S = 1.5


def perfil_desde_api(d: dict[str, Any], seed: int) -> Perfil:
    return Perfil(
        ref=d["ref"], org_tipo=d["org_tipo"], fuente=d["fuente"], dispositivo=d["dispositivo"], movilidad=d["movilidad"],
        flags=list(d.get("flags") or []), sitio_lat=d["sitio_lat"], sitio_lon=d["sitio_lon"], plano=d.get("plano"),
        habitacion=d.get("habitacion"), beacons=bool(d.get("beacons")), seed=seed,
        extra={"sin_senal": d.get("sin_senal", False), "org": d.get("org")},
    )


@dataclass
class EstadoDispositivo:
    perfil: Perfil
    proximo: dict[str, datetime] = field(default_factory=dict)
    lote: dict[str, list] = field(default_factory=dict)
    ultimo_lote: datetime | None = None
    proximo_lote: datetime | None = None
    cargando: bool | None = None
    zona: str | None = None
    rng: random.Random = field(default_factory=random.Random)


class GeneradorBase:
    def __init__(self, enviar: Enviar, seed: int = 42) -> None:
        self.enviar = enviar
        self.seed = seed
        self.dispositivos: dict[str, EstadoDispositivo] = {}
        self.silenciados: set[str] = set()
        self.activo = True

    def cargar_perfiles(self, perfiles: list[dict[str, Any]]) -> None:
        nuevos: dict[str, EstadoDispositivo] = {}
        for d in perfiles:
            p = perfil_desde_api(d, self.seed)
            previo = self.dispositivos.get(p.dispositivo)
            if previo is not None:
                previo.perfil = p
                nuevos[p.dispositivo] = previo
            else:
                nuevos[p.dispositivo] = EstadoDispositivo(p, rng=random.Random(f"{self.seed}:{p.ref}:lotes"))
        self.dispositivos = nuevos

    def reiniciar(self) -> None:
        """Tras un salto del reloj: no se recupera el atraso, se parte desde la hora nueva."""
        for e in self.dispositivos.values():
            e.proximo.clear()
            e.lote.clear()
            e.ultimo_lote = e.proximo_lote = None
            e.cargando = None

    async def paso(self, t: datetime, velocidad: int) -> int:
        if not self.activo:
            return 0
        n = 0
        piso = MIN_REAL_S * max(1, velocidad)
        for dev, e in self.dispositivos.items():
            if dev in self.silenciados or e.perfil.extra.get("sin_senal"):
                continue
            n += await self._dispositivo(e, t, piso)
        return n

    def _toca4g(self, e: EstadoDispositivo, clave: str, t: datetime, cada_s: float, piso: float) -> datetime | None:
        """Como `_toca`, pero el instante es "ahora menos la latencia de red del reloj" (1–5 s)."""
        if self._toca(e, clave, t, cada_s, piso) is None:
            return None
        return t - timedelta(seconds=e.rng.uniform(1, 5 if e.perfil.fuente == "gcare_4g" else 8))

    def _toca(self, e: EstadoDispositivo, clave: str, t: datetime, cada_s: float, piso: float) -> datetime | None:
        """Si corresponde emitir `clave` en t, devuelve el instante programado y agenda el siguiente."""
        cada = max(cada_s, piso)
        prox = e.proximo.get(clave)
        if prox is None:
            # desfase determinista por dispositivo para no emitir todos a la vez
            fase = random.Random(f"{e.perfil.ref}:{clave}").uniform(0, cada)
            e.proximo[clave] = t + timedelta(seconds=fase)
            return None
        if t < prox:
            return None
        if t - prox > timedelta(seconds=cada * 3):
            prox = t  # salto o pausa larga: no se recupera el atraso
        e.proximo[clave] = prox + timedelta(seconds=cada)
        return prox

    async def _dispositivo(self, e: EstadoDispositivo, t: datetime, piso: float) -> int:
        p = e.perfil
        c = gen.CADENCIA[p.fuente]
        n = 0
        if p.fuente == "gcare_4g":
            if (ts := self._toca4g(e, "fc", t, c["fc"], piso)) is not None:
                await self.enviar("gcare_4g", pl.gcare(p.dispositivo, "HR", ts, bpm=gen.fc(p, ts)))
                n += 1
            if (ts := self._toca4g(e, "spo2", t, c["spo2"], piso)) is not None:
                await self.enviar("gcare_4g", pl.gcare(p.dispositivo, "SPO2", ts, pct=gen.spo2(p, ts)))
                n += 1
            if (ts := self._toca4g(e, "loc", t, c["loc_quieto"], piso)) is not None:
                await self.enviar("gcare_4g", self._loc_gcare(e, ts))
                n += 1
            if (ts := self._toca4g(e, "pasos", t, c["pasos"], piso)) is not None:
                pasos = gen.pasos(p, ts - timedelta(seconds=c["pasos"]), ts)
                await self.enviar("gcare_4g", pl.gcare(p.dispositivo, "STEPS", ts, count=pasos))
                n += 1
            if (ts := self._toca4g(e, "bat", t, c["bateria"], piso)) is not None:
                await self.enviar("gcare_4g", pl.gcare(p.dispositivo, "BATT", ts, pct=gen.bateria(p, ts)))
                n += 1
            if (ts := self._toca4g(e, "hb", t, c["hb"], piso)) is not None:
                await self.enviar("gcare_4g", pl.gcare(p.dispositivo, "HB", ts))
                n += 1
            n += await self._muneca(e, t, lambda on, ts: self.enviar("gcare_4g", pl.gcare(p.dispositivo, "WEAR", ts, on=on)))
        elif p.fuente == "generic_4g":
            if (ts := self._toca4g(e, "fc", t, c["fc"], piso)) is not None:
                await self.enviar("generic_4g", pl.g4_fc(p.dispositivo, gen.fc(p, ts)).encode())
                n += 1
            if (ts := self._toca4g(e, "lk", t, c["lk"], piso)) is not None:
                medianoche = ts.astimezone(gen.TZ).replace(hour=0, minute=0, second=0, microsecond=0)
                acum = gen.pasos(p, medianoche, ts)
                await self.enviar("generic_4g", pl.g4_lk(p.dispositivo, acum, gen.bateria(p, ts)).encode())
                n += 1
            if (ts := self._toca4g(e, "loc", t, c["loc_quieto"], piso)) is not None:
                z = gen.zona_actual(p, ts)
                lat, lon = gen.posicion_en_zona(p, z, ts)
                await self.enviar("generic_4g", pl.g4_ud(p.dispositivo, ts, lat, lon, 10).encode())
                n += 1
        else:
            n += await self._consumo(e, t, piso)
        return n

    def _loc_gcare(self, e: EstadoDispositivo, ts: datetime) -> dict[str, Any]:
        p = e.perfil
        z = gen.zona_actual(p, ts)
        e.zona = z
        if p.beacons and (b := gen.beacon_de_zona(p, z)):
            return pl.gcare(p.dispositivo, "LOC", ts, beacon=b)
        lat, lon = gen.posicion_en_zona(p, z, ts)
        return pl.gcare(p.dispositivo, "LOC", ts, lat=lat, lon=lon, acc_m=8)

    async def _muneca(self, e: EstadoDispositivo, t: datetime, enviar) -> int:
        carga = gen.carga(e.perfil, t)
        if e.cargando is None:
            e.cargando = carga
            return 0
        if carga != e.cargando:
            e.cargando = carga
            await enviar(not carga, t)
            return 1
        return 0

    async def _consumo(self, e: EstadoDispositivo, t: datetime, piso: float) -> int:
        """Acumula muestras y envía el lote cuando toca (latencia real de 6.1)."""
        p = e.perfil
        c = gen.CADENCIA[p.fuente]
        lote = e.lote
        if (ts := self._toca(e, "fc", t, c["fc"], 0)) is not None:
            lote.setdefault("fc", []).append((ts, gen.fc(p, ts)))
        if (ts := self._toca(e, "spo2", t, c["spo2"], 0)) is not None:
            lote.setdefault("spo2", []).append((ts, gen.spo2(p, ts)))
        if (ts := self._toca(e, "pasos", t, 1800, 0)) is not None:
            lote.setdefault("pasos", []).append((ts - timedelta(minutes=30), ts, gen.pasos(p, ts - timedelta(minutes=30), ts)))
        if (ts := self._toca(e, "loc", t, c.get("loc", 600), 0)) is not None:
            lat, lon = gen.posicion_en_zona(p, "casa", ts)
            lote["ubicacion"] = [(ts, lat, lon)]
        _, fin_sueno, _ = gen.sueno_noche(p, t)
        if e.ultimo_lote and e.ultimo_lote < fin_sueno <= t:
            ini, fin, _ = gen.sueno_noche(p, t)
            lote["sueno"] = [(ini, fin)]  # se revisa en cada paso hasta que sale el lote: una noche, un registro
        if e.proximo_lote is None:
            e.ultimo_lote = t
            e.proximo_lote = t + timedelta(seconds=e.rng.uniform(c["lote_min"], c["lote_max"]))
            return 0
        if t < e.proximo_lote or not any(lote.values()):
            if t >= e.proximo_lote:
                e.proximo_lote = t + timedelta(seconds=max(piso, e.rng.uniform(c["lote_min"], c["lote_max"])))
            return 0
        ubic = lote.get("ubicacion", [None])[-1]
        if p.fuente == "health_connect":
            payload = pl.health_connect(p.dispositivo, t, fc=lote.get("fc"), spo2=lote.get("spo2"), pasos=lote.get("pasos"),
                                        sueno=lote.get("sueno"), ubicacion=(*ubic, 15.0) if ubic else None,
                                        bateria=gen.bateria(p, t))
        else:
            payload = pl.healthkit(p.dispositivo, fc=lote.get("fc"), spo2=lote.get("spo2"), pasos=lote.get("pasos"),
                                   sueno=lote.get("sueno"), ubicacion=ubic, bateria=gen.bateria(p, t),
                                   en_muneca=not gen.carga(p, t))
        await self.enviar(p.fuente, payload)
        e.lote = {}
        e.ultimo_lote = t
        e.proximo_lote = t + timedelta(seconds=max(piso, e.rng.uniform(c["lote_min"], c["lote_max"])))
        return 1


_ = geo
