"""Construye payloads con el formato de cada proveedor (sección 6.3, todos SUPUESTO).

El simulador nunca habla `VestaEvento`: habla como hablaría cada reloj real, para que la ingesta pase por
los mismos adaptadores que usaría en producción.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

# --------------------------------------------------------------------------- gcare_4g (webhook JSON)


def gcare(imei: str, tipo: str, ts: datetime, **data: Any) -> dict[str, Any]:
    d = {k: v for k, v in data.items() if v is not None}
    return {"imei": imei, "type": tipo, "ts": int(ts.timestamp()), "data": d}


# --------------------------------------------------------------------------- generic_4g (tramas TCP)


def trama(imei: str, contenido: str, fabricante: str = "3G") -> str:
    return f"[{fabricante}*{imei}*{len(contenido.encode()):04X}*{contenido}]"


def _gps(ts: datetime, lat: float, lon: float) -> str:
    t = ts.astimezone(UTC)
    ns = "S" if lat < 0 else "N"
    ew = "W" if lon < 0 else "E"
    return f"{t:%d%m%y},{t:%H%M%S},A,{abs(lat):.6f},{ns},{abs(lon):.6f},{ew}"


def g4_ud(imei: str, ts: datetime, lat: float, lon: float, acc_m: float = 10) -> str:
    return trama(imei, f"UD,{_gps(ts, lat, lon)},0.0,0,{acc_m:g}")


def g4_al(imei: str, ts: datetime, lat: float | None, lon: float | None, alarma: str = "SOS") -> str:
    if lat is None or lon is None:
        t = ts.astimezone(UTC)
        return trama(imei, f"AL,{t:%d%m%y},{t:%H%M%S},V,0,S,0,W,{alarma}")
    return trama(imei, f"AL,{_gps(ts, lat, lon)},{alarma}")


def g4_lk(imei: str, pasos_acumulados: int | None = None, bateria: int | None = None) -> str:
    if pasos_acumulados is None and bateria is None:
        return trama(imei, "LK")
    return trama(imei, f"LK,{pasos_acumulados if pasos_acumulados is not None else ''},0,{bateria if bateria is not None else ''}")


def g4_fc(imei: str, bpm: float) -> str:
    return trama(imei, f"bphrt,{int(bpm)}")


# --------------------------------------------------------------------------- lotes de consumo


def _z(t: datetime) -> str:
    return t.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def health_connect(device_id: str, enviado: datetime, fc: list[tuple[datetime, float]] | None = None,
                   spo2: list[tuple[datetime, float]] | None = None,
                   pasos: list[tuple[datetime, datetime, int]] | None = None,
                   sueno: list[tuple[datetime, datetime]] | None = None,
                   ubicacion: tuple[datetime, float, float, float] | None = None,
                   bateria: int | None = None) -> dict[str, Any]:
    records: list[dict[str, Any]] = []
    if fc:
        records.append({"recordType": "HeartRateRecord",
                        "samples": [{"time": _z(t), "beatsPerMinute": round(v)} for t, v in fc]})
    for t, v in spo2 or []:
        records.append({"recordType": "OxygenSaturationRecord", "time": _z(t), "percentage": float(v)})
    for a, b, n in pasos or []:
        records.append({"recordType": "StepsRecord", "startTime": _z(a), "endTime": _z(b), "count": int(n)})
    for a, b in sueno or []:
        records.append({"recordType": "SleepSessionRecord", "startTime": _z(a), "endTime": _z(b)})
    out: dict[str, Any] = {"device_id": device_id, "sent_at": _z(enviado), "records": records}
    if ubicacion:
        t, lat, lon, acc = ubicacion
        out["phone_location"] = {"time": _z(t), "lat": lat, "lon": lon, "acc_m": acc}
    if bateria is not None:
        out["phone_battery"] = {"pct": bateria}
    return out


def healthkit(device_id: str, fc: list[tuple[datetime, float]] | None = None,
              spo2: list[tuple[datetime, float]] | None = None,
              pasos: list[tuple[datetime, datetime, int]] | None = None,
              sueno: list[tuple[datetime, datetime]] | None = None,
              ubicacion: tuple[datetime, float, float] | None = None,
              bateria: int | None = None, en_muneca: bool | None = None) -> dict[str, Any]:
    s: list[dict[str, Any]] = []
    for t, v in fc or []:
        s.append({"type": "HKQuantityTypeIdentifierHeartRate", "value": round(v), "unit": "count/min",
                  "startDate": _z(t), "endDate": _z(t)})
    for t, v in spo2 or []:
        s.append({"type": "HKQuantityTypeIdentifierOxygenSaturation", "value": round(v / 100, 2), "unit": "%",
                  "startDate": _z(t), "endDate": _z(t)})  # HealthKit manda fracción (0.97)
    for a, b, n in pasos or []:
        s.append({"type": "HKQuantityTypeIdentifierStepCount", "value": int(n), "unit": "count",
                  "startDate": _z(a), "endDate": _z(b)})
    for a, b in sueno or []:
        s.append({"type": "HKCategoryTypeIdentifierSleepAnalysis", "startDate": _z(a), "endDate": _z(b)})
    out: dict[str, Any] = {"device_id": device_id, "samples": s}
    if ubicacion:
        t, lat, lon = ubicacion
        out["location"] = {"ts": _z(t), "lat": lat, "lon": lon, "source": "iphone"}
    reloj: dict[str, Any] = {}
    if bateria is not None:
        reloj["battery_pct"] = bateria
    if en_muneca is not None:
        reloj["on_wrist"] = en_muneca
    if reloj:
        out["watch"] = reloj
    return out


def repartir(fin: datetime, ventana_min: float, n: int) -> list[datetime]:
    """n instantes repartidos en los `ventana_min` minutos que terminan en `fin`."""
    if n <= 1:
        return [fin]
    paso = ventana_min / (n - 1)
    return [fin - timedelta(minutes=ventana_min - i * paso) for i in range(n)]
