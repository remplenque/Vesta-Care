# SUPUESTO: formato simulado, validar con proveedor
"""Adaptador `healthkit`: lote HTTP que enviaría la app acompañante iOS (sección 6.3 d).

En HealthKit la SpO2 llega como fracción (0.97): el adaptador la convierte a 97 %.
`NumberOfTimesFallen` es un conteo diario sin tiempo real: si es > 0 se emite `alerta.caida` marcada
como `tiempo_real: false` (ver DECISIONES.md D-009).
"""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from ..domain.schemas import EventoCrudoNormalizable
from .base import AdaptadorError, a_datetime, num, registrar

# SUPUESTO: formato simulado, validar con proveedor
_HR = "HKQuantityTypeIdentifierHeartRate"
_SPO2 = "HKQuantityTypeIdentifierOxygenSaturation"
_STEPS = "HKQuantityTypeIdentifierStepCount"
_FALLS = "HKQuantityTypeIdentifierNumberOfTimesFallen"
_SLEEP = "HKCategoryTypeIdentifierSleepAnalysis"


class HealthKit:
    fuente = "healthkit"

    def parse(self, payload: bytes | dict, recibido_en: datetime) -> list[EventoCrudoNormalizable]:
        # SUPUESTO: formato simulado, validar con proveedor
        if isinstance(payload, bytes | bytearray):
            try:
                payload = json.loads(payload)
            except json.JSONDecodeError as e:
                raise AdaptadorError("JSON inválido") from e
        if not isinstance(payload, dict):
            raise AdaptadorError("se esperaba un objeto JSON")
        dev = str(payload.get("device_id") or "").strip()
        if not dev:
            raise AdaptadorError("falta device_id")
        samples = payload.get("samples", [])
        if samples is None:
            samples = []
        if not isinstance(samples, list):
            raise AdaptadorError("samples debe ser una lista")

        out: list[EventoCrudoNormalizable] = []

        def add(tipo: str, subtipo: str, ts: datetime, clave: str, crudo: dict[str, Any], **kw: Any) -> None:
            out.append(
                EventoCrudoNormalizable(
                    fuente=self.fuente,
                    dispositivo_externo=dev,
                    id_externo=f"{dev}:{clave}:{ts.isoformat()}",
                    tipo=tipo,
                    subtipo=subtipo,
                    ts=ts,
                    recibido_en=recibido_en,
                    crudo=crudo,
                    **kw,
                )
            )

        for s in samples:
            if not isinstance(s, dict):
                raise AdaptadorError("cada sample debe ser un objeto")
            t = s.get("type")
            if t == _HR:
                ts = a_datetime(s.get("startDate"))
                add("vital", "fc", ts, "HR", s, valor=num(s.get("value"), "value"), unidad="bpm")
            elif t == _SPO2:
                ts = a_datetime(s.get("startDate"))
                v = num(s.get("value"), "value")
                pct = round(v * 100, 1) if v <= 1.0 else v  # fracción -> %
                add("vital", "spo2", ts, "SPO2", s, valor=pct, unidad="%")
            elif t == _STEPS:
                fin = a_datetime(s.get("endDate"))
                add("actividad", "pasos", fin, "STEPS", s, valor=num(s.get("value"), "value"), unidad="pasos")
            elif t == _FALLS:
                conteo = num(s.get("value"), "value")
                if conteo > 0:
                    fin = a_datetime(s.get("endDate"))
                    add(
                        "alerta",
                        "caida",
                        fin,
                        f"FALLS{int(conteo)}",
                        {**s, "tiempo_real": False, "conteo_diario": int(conteo)},
                        valor=conteo,
                    )
            elif t == _SLEEP:
                ini, fin = a_datetime(s.get("startDate")), a_datetime(s.get("endDate"))
                if fin <= ini:
                    raise AdaptadorError("sueño con fin antes del inicio")
                add("vital", "sueno_min", fin, "SLEEP", s, valor=float(round((fin - ini).total_seconds() / 60)), unidad="min")
            # otros tipos: se ignoran

        loc = payload.get("location")
        if isinstance(loc, dict) and loc.get("lat") is not None:
            ts = a_datetime(loc.get("ts"))
            add("ubicacion", "gps", ts, "LOC", loc, lat=num(loc["lat"], "lat"), lon=num(loc.get("lon"), "lon"))
        watch = payload.get("watch")  # SUPUESTO: estado del reloj (batería y muñeca)
        if isinstance(watch, dict):
            ts = a_datetime(watch.get("ts") or recibido_en)
            if watch.get("battery_pct") is not None:
                add("dispositivo", "bateria", ts, "BATT", watch, valor=num(watch["battery_pct"], "battery_pct"), unidad="%")
            if watch.get("on_wrist") is not None:
                add("dispositivo", "en_muneca" if watch["on_wrist"] else "fuera_muneca", ts, "WEAR", watch)
        return out


adaptador = registrar(HealthKit())
