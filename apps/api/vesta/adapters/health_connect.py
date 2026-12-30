# SUPUESTO: formato simulado, validar con proveedor
"""Adaptador `health_connect`: lote HTTP que enviaría la app acompañante Android (sección 6.3 c).

Registros soportados: HeartRateRecord (samples), OxygenSaturationRecord, StepsRecord, SleepSessionRecord,
más `phone_location` y, opcionalmente, `phone_battery` (SUPUESTO). Otros recordType se ignoran.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from ..domain.schemas import EventoCrudoNormalizable
from .base import AdaptadorError, a_datetime, leer_json, num, registrar


class HealthConnect:
    fuente = "health_connect"

    def parse(self, payload: bytes | dict, recibido_en: datetime) -> list[EventoCrudoNormalizable]:
        # SUPUESTO: formato simulado, validar con proveedor
        if isinstance(payload, bytes | bytearray):
            payload = leer_json(payload)
        if not isinstance(payload, dict):
            raise AdaptadorError("se esperaba un objeto JSON")
        dev = str(payload.get("device_id") or "").strip()
        if not dev:
            raise AdaptadorError("falta device_id")
        records = payload.get("records", [])
        if records is None:
            records = []
        if not isinstance(records, list):
            raise AdaptadorError("records debe ser una lista")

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

        for r in records:
            if not isinstance(r, dict):
                raise AdaptadorError("cada record debe ser un objeto")
            rt = r.get("recordType")
            if rt == "HeartRateRecord":
                samples = r.get("samples") or []
                if not isinstance(samples, list) or not all(isinstance(s, dict) for s in samples):
                    raise AdaptadorError("samples debe ser una lista de objetos")
                for s in samples:
                    ts = a_datetime(s.get("time"))
                    add("vital", "fc", ts, "HR", s, valor=num(s.get("beatsPerMinute"), "beatsPerMinute"), unidad="bpm")
            elif rt == "OxygenSaturationRecord":
                ts = a_datetime(r.get("time"))
                add("vital", "spo2", ts, "SPO2", r, valor=num(r.get("percentage"), "percentage"), unidad="%")
            elif rt == "StepsRecord":
                fin = a_datetime(r.get("endTime"))
                a_datetime(r.get("startTime"))
                add("actividad", "pasos", fin, "STEPS", r, valor=num(r.get("count"), "count"), unidad="pasos")
            elif rt == "SleepSessionRecord":
                ini, fin = a_datetime(r.get("startTime")), a_datetime(r.get("endTime"))
                if fin <= ini:
                    raise AdaptadorError("SleepSessionRecord con fin antes del inicio")
                minutos = round((fin - ini).total_seconds() / 60)
                add("vital", "sueno_min", fin, "SLEEP", r, valor=float(minutos), unidad="min")
            # otros recordType: se ignoran (la app acompañante puede mandar más de lo que usamos)

        loc = payload.get("phone_location")
        if isinstance(loc, dict) and loc.get("lat") is not None:
            ts = a_datetime(loc.get("time"))
            add(
                "ubicacion",
                "gps",
                ts,
                "LOC",
                loc,
                lat=num(loc["lat"], "lat"),
                lon=num(loc.get("lon"), "lon"),
                precision_m=num(loc["acc_m"], "acc_m") if loc.get("acc_m") is not None else None,
            )
        bat = payload.get("phone_battery")  # SUPUESTO
        if isinstance(bat, dict) and bat.get("pct") is not None:
            ts = a_datetime(bat.get("time") or payload.get("sent_at") or recibido_en)
            add("dispositivo", "bateria", ts, "BATT", bat, valor=num(bat["pct"], "pct"), unidad="%")
        return out


adaptador = registrar(HealthConnect())
