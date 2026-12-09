"""Historial generado con el generador base del simulador (sección 6.4: `make seed` genera 24 h hacia atrás).

- 24 h finas con la cadencia de cada fuente.
- Días anteriores en grano grueso (FC horaria, pasos por hora, SpO2 cada 6 h y sueño por noche) para que
  las tendencias de 7 y 30 días no aparezcan vacías (DECISIONES.md D-008).
"""

from __future__ import annotations

import bisect
import math
import random
import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

from vesta_sim import generador as gen
from vesta_sim.generador import Perfil

Consent = Callable[[datetime, str], uuid.UUID | None]


def _tiempos(inicio: datetime, fin: datetime, cada_s: int) -> list[datetime]:
    t0 = math.ceil(inicio.timestamp() / cada_s) * cada_s
    out = []
    t = t0
    while t < fin.timestamp():
        out.append(datetime.fromtimestamp(t, tz=inicio.tzinfo))
        t += cada_s
    return out


class Historial:
    def __init__(
        self,
        p: Perfil,
        persona_id: uuid.UUID,
        dispositivo_id: uuid.UUID,
        consentimiento_en: Consent,
        ahora: datetime,
        habitacion: str | None,
    ) -> None:
        self.p = p
        self.persona_id = persona_id
        self.dispositivo_id = dispositivo_id
        self.consentimiento_en = consentimiento_en
        self.ahora = ahora
        self.habitacion = habitacion
        self.filas: list[dict[str, Any]] = []
        self.rng = random.Random(f"{p.seed}:{p.ref}:latencia")
        self.ultima_senal: datetime | None = None
        self.bateria: int | None = None
        self.en_muneca: bool | None = None
        self._noches: set[datetime] = set()
        self._lotes: list[datetime] | None = None

    # -------------------------------------------------------------- utilidades
    def _recibido(self, ts: datetime) -> datetime | None:
        """Cuándo llegó el dato. Los 4G llegan en segundos; los de consumo, en el próximo lote del teléfono.

        Devuelve None si a la hora del seed todavía no habría llegado (queda para el próximo lote).
        """
        f = self.p.fuente
        if f in ("gcare_4g", "generic_4g"):
            t = ts + timedelta(seconds=self.rng.uniform(1, 5 if f == "gcare_4g" else 10))
            return t if t <= self.ahora else None
        if self._lotes is None:
            c = gen.CADENCIA[f]
            r = random.Random(f"{self.p.seed}:{self.p.ref}:lotes")
            t, lotes = self.ahora - timedelta(days=40), []
            while t <= self.ahora:
                t += timedelta(seconds=r.uniform(c["lote_min"], c["lote_max"]))
                if t <= self.ahora:
                    lotes.append(t)
            self._lotes = lotes
        i = bisect.bisect_left(self._lotes, ts)
        return self._lotes[i] if i < len(self._lotes) else None

    def add(self, tipo: str, subtipo: str, ts: datetime, alcance: str, **kw: Any) -> dict[str, Any] | None:
        if gen.silencio(self.p, ts, self.ahora):
            return None
        cid = self.consentimiento_en(ts, alcance)
        if cid is None:
            return None
        recibido = self._recibido(ts)
        if recibido is None:
            return None
        fila = {
            "id": uuid.uuid4(),
            "persona_id": self.persona_id,
            "dispositivo_id": self.dispositivo_id,
            "fuente": self.p.fuente,
            "id_externo": f"seed:{self.p.ref}:{subtipo}:{int(ts.timestamp())}",
            "tipo": tipo,
            "subtipo": subtipo,
            "valor": kw.get("valor"),
            "unidad": kw.get("unidad"),
            "lat": kw.get("lat"),
            "lon": kw.get("lon"),
            "precision_m": kw.get("precision_m"),
            "zona": kw.get("zona"),
            "ts": ts,
            "recibido_en": recibido,
            "consentimiento_id": cid,
            "crudo": None,
        }
        self.filas.append(fila)
        if self.ultima_senal is None or recibido > self.ultima_senal:
            self.ultima_senal = recibido
        if subtipo == "bateria":
            self.bateria = int(kw["valor"])
        if subtipo in ("en_muneca", "fuera_muneca"):
            self.en_muneca = subtipo == "en_muneca"
        return fila

    def _zona_y_pos(self, t: datetime) -> tuple[str, float, float, str]:
        p = self.p
        if p.org_tipo == "ELEAM":
            z = gen.zona_eleam(p, t)
            lat, lon = gen.posicion_en_zona(p, z, t)
            exterior = {e["id"] for e in (p.plano or {}).get("exterior", [])}
            if p.beacons:
                return z, lat, lon, "zona_beacon"
            return (z if z in exterior else (self.habitacion or z)), lat, lon, "gps"
        lat, lon = gen.posicion_en_zona(p, "casa", t)
        return "casa", lat, lon, "gps"

    # -------------------------------------------------------------- grano fino
    def fino(self, horas: int) -> None:
        p, ini, fin = self.p, self.ahora - timedelta(hours=horas), self.ahora
        c = gen.CADENCIA[p.fuente]
        if p.fuente == "gcare_4g":
            for t in _tiempos(ini, fin, c["fc"]):
                self.add("vital", "fc", t, "vitales", valor=gen.fc(p, t), unidad="bpm")
            for t in _tiempos(ini, fin, c["spo2"]):
                self.add("vital", "spo2", t, "vitales", valor=gen.spo2(p, t), unidad="%")
            for t in _tiempos(ini, fin, c["loc_quieto"]):
                z, lat, lon, sub = self._zona_y_pos(t)
                self.add("ubicacion", sub, t, "ubicacion", lat=lat, lon=lon, precision_m=8.0, zona=z)
            for t in _tiempos(ini, fin, c["pasos"]):
                self.add("actividad", "pasos", t, "actividad", valor=gen.pasos(p, t - timedelta(seconds=c["pasos"]), t), unidad="pasos")
            for t in _tiempos(ini, fin, c["bateria"]):
                self.add("dispositivo", "bateria", t, "alertas", valor=gen.bateria(p, t), unidad="%")
            for t in _tiempos(ini, fin, c["hb"]):
                self.add("dispositivo", "heartbeat", t, "alertas")
            self._muneca(ini, fin)
        elif p.fuente == "generic_4g":
            for t in _tiempos(ini, fin, c["fc"]):
                self.add("vital", "fc", t, "vitales", valor=gen.fc(p, t), unidad="bpm")
            for t in _tiempos(ini, fin, c["lk"]):
                self.add("dispositivo", "heartbeat", t, "alertas")
                self.add("actividad", "pasos", t, "actividad", valor=gen.pasos(p, t - timedelta(seconds=c["lk"]), t), unidad="pasos")
                self.add("dispositivo", "bateria", t, "alertas", valor=gen.bateria(p, t), unidad="%")
            for t in _tiempos(ini, fin, c["loc_quieto"]):
                z, lat, lon, _ = self._zona_y_pos(t)
                self.add("ubicacion", "gps", t, "ubicacion", lat=lat, lon=lon, precision_m=10.0, zona=z)
        else:
            for t in _tiempos(ini, fin, c["fc"]):
                self.add("vital", "fc", t, "vitales", valor=gen.fc(p, t), unidad="bpm")
            for t in _tiempos(ini, fin, c["spo2"]):
                self.add("vital", "spo2", t, "vitales", valor=gen.spo2(p, t), unidad="%")
            for t in _tiempos(ini, fin, 3600):
                self.add("actividad", "pasos", t, "actividad", valor=gen.pasos(p, t - timedelta(hours=1), t), unidad="pasos")
            cada_loc = c.get("loc", 3 * 3600)
            for t in _tiempos(ini, fin, cada_loc):
                _, lat, lon, _ = self._zona_y_pos(t)
                self.add("ubicacion", "gps", t, "ubicacion", lat=lat, lon=lon, precision_m=15.0, zona="casa")
            for t in _tiempos(ini, fin, 1800):
                self.add("dispositivo", "bateria", t, "alertas", valor=gen.bateria(p, t), unidad="%")
            if p.fuente == "healthkit":
                self._muneca(ini, fin)
            # Rosa necesita sus N noches cortas aunque no se genere historial grueso (11.8 / S07).
            self._suenos(min(ini, fin - timedelta(days=p.noches_sueno_corto + 1)), fin)

    def _muneca(self, ini: datetime, fin: datetime) -> None:
        for t in _tiempos(ini, fin, 600):
            antes = gen.carga(self.p, t - timedelta(seconds=600))
            ahora = gen.carga(self.p, t)
            if antes != ahora:
                self.add("dispositivo", "fuera_muneca" if ahora else "en_muneca", t, "alertas")
        if self.en_muneca is None:
            self.en_muneca = not gen.carga(self.p, fin)

    def _suenos(self, ini: datetime, fin: datetime) -> None:
        dia = ini
        while dia < fin + timedelta(days=1):
            s_ini, s_fin, minutos = gen.sueno_noche(self.p, dia)
            if ini <= s_fin < fin and s_fin not in self._noches:
                self._noches.add(s_fin)
                self.add("vital", "sueno_min", s_fin, "vitales", valor=float(minutos), unidad="min")
            dia += timedelta(days=1)

    # -------------------------------------------------------------- grano grueso
    def grueso(self, desde_horas: int, dias: int) -> None:
        p = self.p
        fin = self.ahora - timedelta(hours=desde_horas)
        ini = self.ahora - timedelta(days=dias)
        if ini >= fin:
            return
        for t in _tiempos(ini, fin, 3600):
            self.add("vital", "fc", t, "vitales", valor=gen.fc(p, t), unidad="bpm")
            self.add("actividad", "pasos", t, "actividad", valor=gen.pasos(p, t - timedelta(hours=1), t), unidad="pasos")
        if p.fuente != "generic_4g":
            for t in _tiempos(ini, fin, 6 * 3600):
                self.add("vital", "spo2", t, "vitales", valor=gen.spo2(p, t), unidad="%")
        if p.fuente in ("health_connect", "healthkit"):
            self._suenos(ini, fin)
