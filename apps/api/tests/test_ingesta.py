"""F3: normalizador, deduplicación y guardia de consentimiento."""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import func, select
from vesta.domain.models import Auditoria, Evento, uid
from vesta.ingest.pipeline import ingerir
from vesta.live.estado import vivo
from vesta_sim import geo


def ts(t):
    return int(t.timestamp())


async def contar(db, *where):
    async with db.sessionmaker()() as s:
        q = select(func.count()).select_from(Evento)
        for w in where:
            q = q.where(w)
        return (await s.execute(q)).scalar_one()


async def test_evento_aceptado_y_deduplicado(listo, ahora_fijo):
    p = {"imei": "860000000000101", "type": "HR", "ts": ts(ahora_fijo), "data": {"bpm": 77}}
    r1 = await ingerir("gcare_4g", p)
    r2 = await ingerir("gcare_4g", p)
    assert (r1.aceptados, r1.duplicados) == (1, 0)
    assert (r2.aceptados, r2.duplicados) == (0, 1)
    assert await contar(listo, Evento.id_externo == f"860000000000101:HR:{ts(ahora_fijo)}") == 1
    assert vivo.personas[uid("persona", "r01")].fc == 77


async def test_dedupe_sobrevive_a_reinicio_de_memoria(listo, ahora_fijo):
    p = {"imei": "860000000000101", "type": "HR", "ts": ts(ahora_fijo) - 7, "data": {"bpm": 70}}
    await ingerir("gcare_4g", p)
    vivo.vistos.clear()  # p. ej. reinicio de la API
    r = await ingerir("gcare_4g", p)
    assert r.duplicados == 1


async def test_sin_alcance_no_se_guarda_y_se_audita(listo, ahora_fijo):
    """r10 revocó `ubicacion`: la posición no existe en la base y queda la auditoría sin el valor."""
    t = ahora_fijo - timedelta(seconds=30)
    lat, lon = geo.offset_a_latlon(-33.456, -70.597, 2, 5)
    trama = f"[3G*860000000000210*0000*UD,{t:%d%m%y},{t:%H%M%S},A,{abs(lat)},S,{abs(lon)},W,0.0,0,8]"
    r = await ingerir("generic_4g", trama.encode())
    assert r.rechazados_consentimiento == 1 and r.aceptados == 0
    pid = uid("persona", "r10")
    assert await contar(listo, Evento.persona_id == pid, Evento.tipo == "ubicacion") == 0
    async with listo.sessionmaker()() as s:
        a = (await s.execute(select(Auditoria).where(Auditoria.accion == "evento_rechazado_consentimiento",
                                                     Auditoria.persona_id == pid))).scalars().all()
    assert len(a) == 1
    assert a[0].detalle == {"fuente": "generic_4g", "tipo": "ubicacion", "subtipo": "gps", "alcance": "ubicacion"}
    assert "valor" not in a[0].detalle and "lat" not in a[0].detalle
    # los vitales sí entran
    r = await ingerir("generic_4g", b"[3G*860000000000210*0009*bphrt,76]")
    assert r.aceptados == 1


async def test_dispositivo_desconocido(listo, ahora_fijo):
    r = await ingerir("gcare_4g", {"imei": "999999999999999", "type": "HB", "ts": ts(ahora_fijo)})
    assert r.dispositivo_desconocido == 1 and r.aceptados == 0


async def test_geocerca_deriva_salida_y_entrada_familia(listo, ahora_fijo):
    """Hernán (f02, HealthKit): sale de la geocerca → R04 info; vuelve → se resuelve sola."""
    lat0, lon0 = -33.52271, -70.59862
    fuera = geo.offset_a_latlon(lat0, lon0, 180, 240)
    t1 = ahora_fijo - timedelta(minutes=10)
    lote = {"device_id": "hk-hernan-perez", "samples": [],
            "location": {"ts": t1.isoformat(), "lat": fuera[0], "lon": fuera[1]}}
    r = await ingerir("healthkit", lote)
    assert r.aceptados == 2 and r.alertas == ["R04_SALIDA"]
    p = vivo.personas[uid("persona", "f02")]
    assert p.en_sitio is False and p.zona == "fuera" and p.afuera_desde == t1
    d = vivo.persona_dict(p)
    assert d["ubicacion_resumen"] == "afuera" and d["estado"] == "ok"
    lote["location"] = {"ts": (t1 + timedelta(minutes=5)).isoformat(), "lat": lat0, "lon": lon0}
    r = await ingerir("healthkit", lote)
    assert r.aceptados == 2
    assert p.en_sitio is True and p.afuera_desde is None
    assert vivo.alerta_activa(p.id, "R04_SALIDA") is None


async def test_spo2_fraccion_healthkit_y_beacon_pro(listo, ahora_fijo):
    t = (ahora_fijo - timedelta(minutes=1)).isoformat()
    await ingerir("healthkit", {"device_id": "hk-hernan-perez", "samples": [
        {"type": "HKQuantityTypeIdentifierOxygenSaturation", "value": 0.96, "startDate": t}]})
    assert vivo.personas[uid("persona", "f02")].spo2 == 96
    await ingerir("gcare_4g", {"imei": "860000000000303", "type": "LOC", "ts": ts(ahora_fijo), "data": {"beacon": "BCN-COM"}})
    assert vivo.personas[uid("persona", "s03")].zona == "COM"


async def test_eleam_base_ubica_en_habitacion(listo, ahora_fijo):
    """Los Aromos (Base): el GPS dentro de la geocerca se resume en la habitación asignada."""
    await ingerir("gcare_4g", {"imei": "860000000000108", "type": "FALL", "ts": ts(ahora_fijo),
                               "data": {"lat": -33.45604, "lon": -70.59698}})
    a = vivo.alerta_activa(uid("persona", "r08"), "R02_CAIDA")
    assert a is not None and a["zona"] == "H4" and a["severidad"] == "critica"
