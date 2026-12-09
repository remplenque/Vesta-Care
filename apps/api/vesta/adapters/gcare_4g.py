# SUPUESTO: formato simulado, validar con proveedor
"""Adaptador `gcare_4g`: webhook JSON de un reloj SOS 4G tipo GCare (sección 6.3 a).

    {"imei": "860000000000101", "type": "FALL", "ts": 1765263120,
     "data": {"lat": -33.45612, "lon": -70.59688, "acc_m": 8, "beacon": "BCN-H4"}}

Tipos: HR {bpm}, SPO2 {pct}, LOC {lat,lon,acc_m,beacon?}, SOS {lat,lon}, FALL {lat,lon,beacon?},
BATT {pct}, WEAR {on}, STEPS {count}, HB {}.
"""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from ..domain.schemas import EventoCrudoNormalizable
from .base import AdaptadorError, a_datetime, num, registrar

# SUPUESTO: formato simulado, validar con proveedor
_MAPA: dict[str, tuple[str, str]] = {
    "HR": ("vital", "fc"),
    "SPO2": ("vital", "spo2"),
    "LOC": ("ubicacion", "gps"),
    "SOS": ("alerta", "sos"),
    "FALL": ("alerta", "caida"),
    "BATT": ("dispositivo", "bateria"),
    "WEAR": ("dispositivo", "en_muneca"),
    "STEPS": ("actividad", "pasos"),
    "HB": ("dispositivo", "heartbeat"),
}


class GCare4G:
    fuente = "gcare_4g"

    def parse(self, payload: bytes | dict, recibido_en: datetime) -> list[EventoCrudoNormalizable]:
        # SUPUESTO: formato simulado, validar con proveedor
        if isinstance(payload, bytes | bytearray):
            try:
                payload = json.loads(payload)
            except json.JSONDecodeError as e:
                raise AdaptadorError("JSON inválido") from e
        if isinstance(payload, list):
            out: list[EventoCrudoNormalizable] = []
            for p in payload:
                out.extend(self.parse(p, recibido_en))
            return out
        if not isinstance(payload, dict):
            raise AdaptadorError("se esperaba un objeto JSON")

        imei = str(payload.get("imei") or "").strip()
        tipo_crudo = str(payload.get("type") or "").upper()
        if not imei:
            raise AdaptadorError("falta imei")
        if tipo_crudo not in _MAPA:
            raise AdaptadorError(f"type desconocido: {tipo_crudo!r}")
        if "ts" not in payload:
            raise AdaptadorError("falta ts")
        ts = a_datetime(payload["ts"])
        data: dict[str, Any] = payload.get("data", {})
        if data is None:
            data = {}
        if not isinstance(data, dict):
            raise AdaptadorError("data debe ser un objeto")

        tipo, subtipo = _MAPA[tipo_crudo]
        ev: dict[str, Any] = {
            "fuente": self.fuente,
            "dispositivo_externo": imei,
            "id_externo": f"{imei}:{tipo_crudo}:{int(ts.timestamp())}",
            "tipo": tipo,
            "subtipo": subtipo,
            "ts": ts,
            "recibido_en": recibido_en,
            "crudo": payload,
        }

        if tipo_crudo == "HR":
            ev.update(valor=num(data.get("bpm"), "bpm"), unidad="bpm")
        elif tipo_crudo == "SPO2":
            ev.update(valor=num(data.get("pct"), "pct"), unidad="%")
        elif tipo_crudo == "BATT":
            ev.update(valor=num(data.get("pct"), "pct"), unidad="%")
        elif tipo_crudo == "STEPS":
            ev.update(valor=num(data.get("count"), "count"), unidad="pasos")
        elif tipo_crudo == "WEAR":
            if "on" not in data:
                raise AdaptadorError("WEAR sin campo on")
            ev["subtipo"] = "en_muneca" if bool(data["on"]) else "fuera_muneca"
        elif tipo_crudo in ("LOC", "SOS", "FALL"):
            if data.get("lat") is not None and data.get("lon") is not None:
                ev.update(lat=num(data["lat"], "lat"), lon=num(data["lon"], "lon"))
            elif tipo_crudo == "LOC" and not data.get("beacon"):
                raise AdaptadorError("LOC sin lat/lon ni beacon")
            if data.get("acc_m") is not None:
                ev["precision_m"] = num(data["acc_m"], "acc_m")
            if data.get("beacon"):
                ev["beacon"] = str(data["beacon"])
                if tipo_crudo == "LOC":
                    ev["subtipo"] = "zona_beacon"
        return [EventoCrudoNormalizable(**ev)]


adaptador = registrar(GCare4G())
