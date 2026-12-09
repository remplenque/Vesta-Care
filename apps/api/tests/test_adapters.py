"""F2: tests de adaptadores con los payloads de la sección 6.3."""

from __future__ import annotations

import json
from datetime import UTC, datetime

import pytest
from vesta.adapters.base import AdaptadorError, a_datetime, adaptador_para, fuentes_registradas, num
from vesta.adapters.gcare_4g import GCare4G
from vesta.adapters.generic_4g import Generic4G, construir_trama, extraer_tramas
from vesta.adapters.health_connect import HealthConnect
from vesta.adapters.healthkit import HealthKit

R = datetime(2026, 12, 9, 13, 30, tzinfo=UTC)


# ---------------------------------------------------------------- base
def test_registro_tiene_las_4_fuentes():
    assert fuentes_registradas() == ["gcare_4g", "generic_4g", "health_connect", "healthkit"]
    with pytest.raises(AdaptadorError):
        adaptador_para("fitbit_magico")


def test_a_datetime_variantes():
    assert a_datetime(1765263120) == datetime(2025, 12, 9, 6, 52, tzinfo=UTC)
    assert a_datetime("2026-12-09T13:02:00Z").tzinfo is not None
    assert a_datetime(datetime(2026, 1, 1)).tzinfo == UTC
    with pytest.raises(AdaptadorError):
        a_datetime("ayer")
    with pytest.raises(AdaptadorError):
        a_datetime(None)
    with pytest.raises(AdaptadorError):
        num("x", "campo")


# ---------------------------------------------------------------- gcare_4g
GC = GCare4G()


def test_gcare_fall_del_spec():
    p = {"imei": "860000000000101", "type": "FALL", "ts": 1765263120,
         "data": {"lat": -33.45612, "lon": -70.59688, "acc_m": 8, "beacon": "BCN-H4"}}
    [e] = GC.parse(p, R)
    assert (e.tipo, e.subtipo) == ("alerta", "caida")
    assert e.lat == -33.45612 and e.precision_m == 8 and e.beacon == "BCN-H4"
    assert e.dispositivo_externo == "860000000000101"
    assert e.id_externo == "860000000000101:FALL:1765263120"
    assert e.recibido_en == R and e.crudo == p


@pytest.mark.parametrize(
    "tipo,data,esperado",
    [
        ("HR", {"bpm": 88}, ("vital", "fc", 88.0, "bpm")),
        ("SPO2", {"pct": 96}, ("vital", "spo2", 96.0, "%")),
        ("BATT", {"pct": 14}, ("dispositivo", "bateria", 14.0, "%")),
        ("STEPS", {"count": 412}, ("actividad", "pasos", 412.0, "pasos")),
        ("HB", {}, ("dispositivo", "heartbeat", None, None)),
        ("SOS", {"lat": -33.4, "lon": -70.5}, ("alerta", "sos", None, None)),
    ],
)
def test_gcare_tipos(tipo, data, esperado):
    [e] = GC.parse({"imei": "1", "type": tipo, "ts": 1765263120, "data": data}, R)
    assert (e.tipo, e.subtipo, e.valor, e.unidad) == esperado


def test_gcare_wear_y_loc():
    [on] = GC.parse({"imei": "1", "type": "WEAR", "ts": 1, "data": {"on": True}}, R)
    [off] = GC.parse({"imei": "1", "type": "wear", "ts": 2, "data": {"on": False}}, R)
    assert on.subtipo == "en_muneca" and off.subtipo == "fuera_muneca"
    [gps] = GC.parse({"imei": "1", "type": "LOC", "ts": 3, "data": {"lat": 1, "lon": 2, "acc_m": 5}}, R)
    assert gps.subtipo == "gps" and gps.precision_m == 5
    [bcn] = GC.parse({"imei": "1", "type": "LOC", "ts": 4, "data": {"beacon": "BCN-COM"}}, R)
    assert bcn.subtipo == "zona_beacon" and bcn.lat is None and bcn.beacon == "BCN-COM"


def test_gcare_bytes_y_lista():
    raw = json.dumps([{"imei": "1", "type": "HB", "ts": 1}, {"imei": "1", "type": "HR", "ts": 2, "data": {"bpm": 70}}])
    assert len(GC.parse(raw.encode(), R)) == 2


@pytest.mark.parametrize(
    "payload",
    [
        b"{no es json",
        "texto",
        {"type": "HR", "ts": 1},
        {"imei": "1", "type": "TELEPORT", "ts": 1},
        {"imei": "1", "type": "HR"},
        {"imei": "1", "type": "HR", "ts": 1, "data": []},
        {"imei": "1", "type": "HR", "ts": 1, "data": {"bpm": "alto"}},
        {"imei": "1", "type": "WEAR", "ts": 1, "data": {}},
        {"imei": "1", "type": "LOC", "ts": 1, "data": {}},
    ],
)
def test_gcare_errores(payload):
    with pytest.raises(AdaptadorError):
        GC.parse(payload, R)


# ---------------------------------------------------------------- generic_4g
G4 = Generic4G()
SPEC_LK = "[3G*860000000000205*0011*LK,4520,0,76]"
SPEC_UD = "[3G*860000000000205*004A*UD,091226,031205,A,-33.45601,S,-70.59702,W,0.0,0,8]"
SPEC_AL = "[3G*860000000000205*0036*AL,091226,031205,A,-33.45601,S,-70.59702,W,SOS]"
SPEC_HR = "[3G*860000000000205*000C*bphrt,88]"


def test_generic_ejemplos_del_spec():
    evs = G4.parse((SPEC_LK + SPEC_UD + SPEC_AL + SPEC_HR).encode(), R)
    subtipos = [e.subtipo for e in evs]
    assert subtipos == ["heartbeat", "pasos", "bateria", "gps", "sos", "fc"]
    pasos, bat, gps, sos, fc = evs[1:]
    assert pasos.valor == 4520 and bat.valor == 76
    assert gps.lat == -33.45601 and gps.lon == -70.59702 and gps.precision_m == 8
    assert gps.ts == datetime(2026, 12, 9, 3, 12, 5, tzinfo=UTC)
    assert sos.tipo == "alerta" and sos.lat == -33.45601
    assert fc.valor == 88 and fc.ts == R
    # LEN de los ejemplos del spec no cuadra: se acepta y se marca
    assert evs[0].crudo["largo_ok"] is False


def test_generic_len_correcto_y_hemisferios():
    t = construir_trama("860000000000205", "UD,091226,031205,A,33.45601,S,70.59702,W,0.0,0,8")
    [e] = G4.parse(t.encode(), R)
    assert e.lat == -33.45601 and e.lon == -70.59702 and e.crudo["largo_ok"] is True
    t2 = construir_trama("860000000000999", "UD,091226,031205,A,10.5,N,20.25,E,0.0,0,")
    [e2] = G4.parse(t2.encode(), R)
    assert e2.lat == 10.5 and e2.lon == 20.25 and e2.precision_m is None


def test_generic_tramas_fragmentadas_y_concatenadas():
    stream = (SPEC_HR + SPEC_LK + SPEC_AL).encode()
    trozos = [stream[:7], stream[7:20], stream[20:55], stream[55:]]
    buf, tramas = b"", []
    for t in trozos:
        nuevas, buf = extraer_tramas(buf + t)
        tramas.extend(nuevas)
    assert [t.contenido.split(",")[0] for t in tramas] == ["bphrt", "LK", "AL"]
    assert buf == b""


def test_generic_basura_y_tramas_rotas():
    tramas, resto = extraer_tramas(b"ruido[3G*1*0004*rot[3G*860000000000205*000C*bphrt,91]xx[3G*1*0002*")
    assert [t.contenido for t in tramas] == ["bphrt,91"]
    assert resto == b"[3G*1*0002*"
    tramas, resto = extraer_tramas(b"sin inicio de trama")
    assert tramas == [] and resto == b""
    tramas, resto = extraer_tramas(b"[malformada]")
    assert tramas == [] and resto == b""
    tramas, resto = extraer_tramas(b"[" + b"x" * 70000)
    assert resto == b""


def test_generic_al_fall_oxygen_lk_corto_y_desconocido():
    t = construir_trama("860000000000999", "AL,091226,031205,A,-33.4,S,-70.5,W,FALL")
    [e] = G4.parse(t.encode(), R)
    assert e.subtipo == "caida"
    [o] = G4.parse(construir_trama("860000000000999", "oxygen,95").encode(), R)
    assert o.subtipo == "spo2" and o.valor == 95
    assert [e.subtipo for e in G4.parse(construir_trama("860000000000999", "LK").encode(), R)] == ["heartbeat"]
    assert G4.parse(construir_trama("860000000000999", "TKQ").encode(), R) == []
    # UD sin fix GPS (V) no guarda posición
    assert G4.parse(construir_trama("860000000000999", "UD,091226,031205,V,0,S,0,W,0,0,0").encode(), R) == []
    # AL sin fix igual alerta, sin posición
    [sin_fix] = G4.parse(construir_trama("860000000000999", "AL,091226,031205,V,0,S,0,W,SOS").encode(), R)
    assert sin_fix.subtipo == "sos" and sin_fix.lat is None
    assert G4.parse({"tramas": SPEC_HR}, R)[0].valor == 88


@pytest.mark.parametrize(
    "contenido",
    [
        "UD,091226,031205,A",
        "AL,091226,031205,A,-33.4,S,-70.5,W,BOOM",
        "UD,99x226,031205,A,1,S,1,W,0,0,0",
        "UD,321326,031205,A,1,S,1,W,0,0,0",
        "bphrt",
        "oxygen",
        "bphrt,abc",
    ],
)
def test_generic_errores(contenido):
    with pytest.raises(AdaptadorError):
        G4.parse(construir_trama("860000000000999", contenido).encode(), R)


# ---------------------------------------------------------------- health_connect
HC = HealthConnect()
SPEC_HC = {
    "device_id": "hc-rosa-gonzalez",
    "sent_at": "2026-12-09T13:30:00Z",
    "records": [
        {"recordType": "HeartRateRecord", "samples": [
            {"time": "2026-12-09T13:02:00Z", "beatsPerMinute": 74},
            {"time": "2026-12-09T13:07:00Z", "beatsPerMinute": 77}]},
        {"recordType": "OxygenSaturationRecord", "time": "2026-12-09T13:05:00Z", "percentage": 96.0},
        {"recordType": "StepsRecord", "startTime": "2026-12-09T12:00:00Z", "endTime": "2026-12-09T13:00:00Z", "count": 412},
        {"recordType": "SleepSessionRecord", "startTime": "2026-12-09T03:10:00Z", "endTime": "2026-12-09T09:40:00Z"},
        {"recordType": "ExerciseSessionRecord", "startTime": "2026-12-09T12:00:00Z"},
    ],
    "phone_location": {"time": "2026-12-09T13:20:00Z", "lat": -33.61172, "lon": -70.57581, "acc_m": 15},
}


def test_health_connect_del_spec():
    evs = HC.parse(SPEC_HC, R)
    assert [e.subtipo for e in evs] == ["fc", "fc", "spo2", "pasos", "sueno_min", "gps"]
    assert evs[0].valor == 74 and evs[1].valor == 77
    assert evs[3].ts == datetime(2026, 12, 9, 13, tzinfo=UTC) and evs[3].valor == 412
    assert evs[4].valor == 390  # 6 h 30 min
    assert evs[5].precision_m == 15
    assert len({e.id_externo for e in evs}) == len(evs)


def test_health_connect_bytes_bateria_y_sin_precision():
    p = {"device_id": "x", "records": [], "phone_location": {"time": "2026-12-09T13:20:00Z", "lat": 1, "lon": 2},
         "phone_battery": {"pct": 40}}
    evs = HC.parse(json.dumps(p).encode(), R)
    assert [e.subtipo for e in evs] == ["gps", "bateria"]
    assert evs[0].precision_m is None and evs[1].ts == R


@pytest.mark.parametrize(
    "payload",
    [
        b"nope",
        [1, 2],
        {"records": []},
        {"device_id": "x", "records": {}},
        {"device_id": "x", "records": ["texto"]},
        {"device_id": "x", "records": [{"recordType": "SleepSessionRecord", "startTime": "2026-12-09T09:00:00Z",
                                        "endTime": "2026-12-09T08:00:00Z"}]},
        {"device_id": "x", "records": [{"recordType": "OxygenSaturationRecord", "time": "mal", "percentage": 1}]},
    ],
)
def test_health_connect_errores(payload):
    with pytest.raises(AdaptadorError):
        HC.parse(payload, R)


# ---------------------------------------------------------------- healthkit
HK = HealthKit()
SPEC_HK = {
    "device_id": "hk-hernan-perez",
    "samples": [
        {"type": "HKQuantityTypeIdentifierHeartRate", "value": 71, "unit": "count/min",
         "startDate": "2026-12-09T13:00:00Z", "endDate": "2026-12-09T13:00:00Z"},
        {"type": "HKQuantityTypeIdentifierOxygenSaturation", "value": 0.97, "unit": "%",
         "startDate": "2026-12-09T13:00:00Z", "endDate": "2026-12-09T13:00:00Z"},
        {"type": "HKQuantityTypeIdentifierStepCount", "value": 380, "unit": "count",
         "startDate": "2026-12-09T12:00:00Z", "endDate": "2026-12-09T13:00:00Z"},
        {"type": "HKQuantityTypeIdentifierNumberOfTimesFallen", "value": 0, "unit": "count",
         "startDate": "2026-12-09T00:00:00Z", "endDate": "2026-12-09T13:00:00Z"},
    ],
    "location": {"ts": "2026-12-09T13:15:00Z", "lat": -33.52271, "lon": -70.59862, "source": "iphone"},
}


def test_healthkit_del_spec_convierte_spo2():
    evs = HK.parse(SPEC_HK, R)
    assert [e.subtipo for e in evs] == ["fc", "spo2", "pasos", "gps"]  # caídas = 0 no generan evento
    assert evs[1].valor == 97.0 and evs[1].unidad == "%"
    assert evs[2].ts == datetime(2026, 12, 9, 13, tzinfo=UTC)


def test_healthkit_caida_diaria_sueno_reloj_y_spo2_en_porcentaje():
    p = {
        "device_id": "hk",
        "samples": [
            {"type": "HKQuantityTypeIdentifierNumberOfTimesFallen", "value": 1,
             "startDate": "2026-12-09T00:00:00Z", "endDate": "2026-12-09T13:00:00Z"},
            {"type": "HKCategoryTypeIdentifierSleepAnalysis",
             "startDate": "2026-12-09T03:00:00Z", "endDate": "2026-12-09T07:30:00Z"},
            {"type": "HKQuantityTypeIdentifierOxygenSaturation", "value": 95, "startDate": "2026-12-09T13:00:00Z"},
            {"type": "HKQuantityTypeIdentifierBodyMass", "value": 70},
        ],
        "watch": {"battery_pct": 22, "on_wrist": False},
    }
    evs = HK.parse(json.dumps(p).encode(), R)
    assert [e.subtipo for e in evs] == ["caida", "sueno_min", "spo2", "bateria", "fuera_muneca"]
    assert evs[0].crudo["tiempo_real"] is False and evs[1].valor == 270 and evs[2].valor == 95
    on = HK.parse({"device_id": "hk", "samples": [], "watch": {"on_wrist": True}}, R)
    assert on[0].subtipo == "en_muneca"


@pytest.mark.parametrize(
    "payload",
    [
        b"{",
        "x",
        {"samples": []},
        {"device_id": "x", "samples": "no"},
        {"device_id": "x", "samples": [3]},
        {"device_id": "x", "samples": [{"type": "HKCategoryTypeIdentifierSleepAnalysis",
                                        "startDate": "2026-12-09T09:00:00Z", "endDate": "2026-12-09T08:00:00Z"}]},
        {"device_id": "x", "samples": [{"type": "HKQuantityTypeIdentifierHeartRate", "value": "?",
                                        "startDate": "2026-12-09T09:00:00Z"}]},
    ],
)
def test_healthkit_errores(payload):
    with pytest.raises(AdaptadorError):
        HK.parse(payload, R)


def test_ramas_restantes():
    with pytest.raises(AdaptadorError):
        GC.parse(123, R)  # type: ignore[arg-type]
    assert HC.parse({"device_id": "x", "records": None, "phone_location": {"lat": None}}, R) == []
    assert HK.parse({"device_id": "x", "samples": None}, R) == []
    evs = HK.parse({"device_id": "x", "samples": [], "watch": {"on_wrist": True}}, R)
    assert [e.subtipo for e in evs] == ["en_muneca"]
    assert [e.subtipo for e in HK.parse({"device_id": "x", "watch": {"battery_pct": 50}}, R)] == ["bateria"]
    assert GC.parse({"imei": "1", "type": "HB", "ts": 1, "data": None}, R)[0].subtipo == "heartbeat"
