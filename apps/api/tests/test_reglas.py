"""F4: motor de reglas R01–R11, ventanas sostenidas, deduplicación, autocierre y escalamiento."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta

from conftest import AHORA
from sqlalchemy import delete, func, select
from vesta.core.tiempo import ahora, reloj, tz_local
from vesta.domain.models import Alerta, Evento, Notificacion, uid
from vesta.ingest.pipeline import ingerir
from vesta.live.estado import vivo
from vesta.rules import alertas as al
from vesta.rules import motor
from vesta_sim import geo

R03 = uid("persona", "r03")


def mover(delta: timedelta) -> datetime:
    reloj().fijar(AHORA + delta)
    return AHORA + delta


def local(h: int, m: int, dias: int = 0) -> datetime:
    base = AHORA.astimezone(tz_local()).replace(hour=h, minute=m, second=0, microsecond=0) + timedelta(days=dias)
    return base.astimezone(AHORA.tzinfo)


async def gc(imei: str, tipo: str, t: datetime, **data):
    """Lectura del reloj en `t`. Si `t` va adelante de la hora virtual, el tiempo avanza hasta ahí."""
    if t > ahora():
        reloj().fijar(t)
    return await ingerir("gcare_4g", {"imei": imei, "type": tipo, "ts": int(t.timestamp()), "data": data})


async def tick(db):
    async with db.sessionmaker()() as s:
        n = await motor.tick(s)
        await s.commit()
    await vivo.emitir_pendientes()
    return n


def activa(ref: str, regla: str):
    return vivo.alerta_activa(uid("persona", ref), regla)


async def test_r01_sos_y_r02_caida(listo):
    r = await gc("860000000000104", "SOS", AHORA)
    assert r.alertas == ["R01_SOS"] and activa("r04", "R01_SOS")["severidad"] == "critica"
    r = await gc("860000000000106", "FALL", AHORA)
    assert activa("r06", "R02_CAIDA")["severidad"] == "critica"
    assert vivo.persona_dict(vivo.personas[uid("persona", "r06")])["estado"] == "critica"


async def test_r02_healthkit_no_es_tiempo_real(listo):
    await ingerir("healthkit", {"device_id": "hk-hernan-perez", "samples": [
        {"type": "HKQuantityTypeIdentifierNumberOfTimesFallen", "value": 1,
         "startDate": local(0, 0).isoformat(), "endDate": AHORA.isoformat()}]})
    a = activa("f02", "R02_CAIDA")
    assert a["detalle"]["tiempo_real"] is False


async def test_r03_fuga_con_flag_o_de_noche(listo):
    lejos = geo.offset_a_latlon(-33.456, -70.597, -40, -70)
    await gc("860000000000102", "LOC", AHORA, lat=lejos[0], lon=lejos[1], acc_m=10)  # r02 riesgo_fuga, de día
    assert activa("r02", "R03_FUGA")["zona"] == "fuera"
    await gc("860000000000103", "LOC", AHORA, lat=lejos[0], lon=lejos[1], acc_m=10)  # r03 sin flag, de día
    assert activa("r03", "R03_FUGA") is None
    assert vivo.personas[R03].zona == "fuera"
    noche = mover(local(23, 30) - AHORA)
    await gc("860000000000104", "LOC", noche, lat=lejos[0], lon=lejos[1], acc_m=10)  # r04 de noche
    assert activa("r04", "R03_FUGA")["severidad"] == "critica"


async def test_r05_fc_alta_solo_tras_10_min_sostenidos(listo):
    for minuto, bpm in [(0, 128), (2, 131), (4, 127), (6, 133), (8, 129)]:
        r = await gc("860000000000103", "HR", AHORA + timedelta(minutes=minuto), bpm=bpm)
        assert r.alertas == [], f"no debe abrir antes de 10 min (min {minuto})"
    r = await gc("860000000000103", "HR", AHORA + timedelta(minutes=10), bpm=130)
    assert r.alertas == ["R05_FC_ALTA"]
    r = await gc("860000000000103", "HR", AHORA + timedelta(minutes=12), bpm=126)
    a = activa("r03", "R05_FC_ALTA")
    assert a["repeticiones"] == 2 and a["severidad"] == "atencion"  # deduplicada


async def test_r05_racha_se_corta_con_una_lectura_normal(listo):
    await gc("860000000000103", "HR", AHORA, bpm=128)
    await gc("860000000000103", "HR", AHORA + timedelta(minutes=5), bpm=80)
    r = await gc("860000000000103", "HR", AHORA + timedelta(minutes=11), bpm=128)
    assert r.alertas == []


async def test_r06_fc_baja(listo):
    await gc("860000000000109", "HR", AHORA, bpm=42)
    r = await gc("860000000000109", "HR", AHORA + timedelta(minutes=10), bpm=40)
    assert r.alertas == ["R06_FC_BAJA"]


async def test_r07_spo2_dos_lecturas_y_sube_a_critica(listo):
    assert (await gc("860000000000112", "SPO2", AHORA, pct=91)).alertas == []
    assert (await gc("860000000000112", "SPO2", AHORA + timedelta(minutes=30), pct=90)).alertas == ["R07_SPO2_BAJA"]
    assert activa("r12", "R07_SPO2_BAJA")["severidad"] == "atencion"
    await gc("860000000000112", "SPO2", AHORA + timedelta(minutes=60), pct=86)
    assert activa("r12", "R07_SPO2_BAJA")["severidad"] == "critica"


async def test_r09_bateria_info_atencion_y_autocierre(listo):
    await gc("860000000000107", "BATT", AHORA, pct=14)
    assert activa("r07", "R09_BATERIA")["severidad"] == "info"
    await gc("860000000000107", "BATT", AHORA + timedelta(minutes=8), pct=4)
    assert activa("r07", "R09_BATERIA")["severidad"] == "atencion"
    await gc("860000000000107", "BATT", AHORA + timedelta(minutes=50), pct=80)
    assert activa("r07", "R09_BATERIA") is None


async def test_r08_sin_datos_4g_y_vuelta(listo):
    p = vivo.personas[uid("persona", "r09")]
    await gc("860000000000109", "HB", AHORA)
    mover(timedelta(minutes=29))
    await tick(listo)
    assert activa("r09", "R08_SIN_DATOS") is None
    mover(timedelta(minutes=31))
    await tick(listo)
    assert activa("r09", "R08_SIN_DATOS")["severidad"] == "atencion"
    assert vivo.estado(p) == "sin_datos"
    await gc("860000000000109", "HB", AHORA + timedelta(minutes=32))
    assert activa("r09", "R08_SIN_DATOS") is None and vivo.estado(p) == "ok"


async def test_r08_consumo_tolera_3_horas(listo):
    p = vivo.personas[uid("persona", "f01")]
    p.ultima_senal = AHORA
    mover(timedelta(hours=2, minutes=50))
    await tick(listo)
    assert activa("f01", "R08_SIN_DATOS") is None
    mover(timedelta(hours=3, minutes=1))
    await tick(listo)
    assert activa("f01", "R08_SIN_DATOS") is not None


async def test_r10_fuera_de_la_muneca_de_noche(listo):
    t0 = mover(local(23, 0) - AHORA)
    await gc("860000000000112", "WEAR", t0, on=False)
    mover(local(23, 59) - AHORA)
    await tick(listo)
    assert activa("r12", "R10_FUERA_MUNECA_NOCHE") is None
    mover(local(0, 1, dias=1) - AHORA)
    await tick(listo)
    assert activa("r12", "R10_FUERA_MUNECA_NOCHE") is not None
    await gc("860000000000112", "WEAR", local(0, 5, dias=1), on=True)
    assert activa("r12", "R10_FUERA_MUNECA_NOCHE") is None


async def test_r11_sin_pasos_en_la_manana(listo):
    pid = uid("persona", "f02")
    async with listo.sessionmaker()() as s:
        await s.execute(delete(Evento).where(Evento.persona_id == pid, Evento.subtipo == "pasos"))
        await s.commit()
    for h in (9, 10, 11):
        await ingerir("healthkit", {"device_id": "hk-hernan-perez", "samples": [
            {"type": "HKQuantityTypeIdentifierStepCount", "value": 0, "startDate": local(h, 0).isoformat(),
             "endDate": local(h + 1, 0).isoformat()}]})
    vivo.personas[pid].r11_evaluado = None
    mover(local(13, 2) - AHORA)
    await tick(listo)
    assert activa("f02", "R11_INACTIVIDAD")["severidad"] == "info"
    # Rosa sí caminó (seed): no hay alerta
    assert activa("f01", "R11_INACTIVIDAD") is None


async def test_escalamiento_a_los_3_min_y_aviso_a_la_familia(listo):
    await gc("860000000000108", "FALL", AHORA)
    paula, claudia = uid("usuario", "paula@losaromos.demo"), uid("usuario", "claudia@familia.demo")
    async with listo.sessionmaker()() as s:
        notifs = (await s.execute(select(Notificacion.usuario_id, Notificacion.tipo))).all()
    assert (claudia, "familia") in notifs and all(u != paula for u, _ in notifs)
    mover(timedelta(minutes=2, seconds=50))
    await tick(listo)
    assert activa("r08", "R02_CAIDA")["escalada_en"] is None
    mover(timedelta(minutes=3, seconds=1))
    await tick(listo)
    assert activa("r08", "R02_CAIDA")["escalada_en"] is not None
    async with listo.sessionmaker()() as s:
        notifs = (await s.execute(select(Notificacion.usuario_id, Notificacion.tipo))).all()
        assert (paula, "escalamiento") in notifs
        # no se escala dos veces
        await tick(listo)
        assert len((await s.execute(select(Notificacion).where(Notificacion.tipo == "escalamiento"))).all()) == 1


async def test_modo_familia_no_escala(listo):
    await ingerir("generic_4g", b"[3G*860000000000511*0000*AL,091226,145959,A,36.827,S,73.0503,W,SOS]")
    mover(timedelta(minutes=10))
    await tick(listo)
    a = activa("f03", "R01_SOS")
    assert a["severidad"] == "critica" and a["escalada_en"] is None


async def test_reconocida_no_escala_y_resolver_cierra(listo):
    from vesta.rules import alertas as al

    await gc("860000000000108", "SOS", AHORA)
    aid = activa("r08", "R01_SOS")["id"]
    async with listo.sessionmaker()() as s:
        a = await s.get(Alerta, __import__("uuid").UUID(aid))
        await al.reconocer(s, a, uid("usuario", "jessica@losaromos.demo"), "Jessica Morales")
        await s.commit()
    assert activa("r08", "R01_SOS")["reconocida_por_nombre"] == "Jessica Morales"
    mover(timedelta(minutes=5))
    await tick(listo)
    assert activa("r08", "R01_SOS")["escalada_en"] is None
    async with listo.sessionmaker()() as s:
        a = await s.get(Alerta, __import__("uuid").UUID(aid))
        await al.resolver(s, a, uid("usuario", "jessica@losaromos.demo"), "Jessica Morales", "falsa_alarma",
                          "Apretó el botón sin querer")
        await s.commit()
    assert activa("r08", "R01_SOS") is None


async def reconocer(db, alerta: dict) -> None:
    async with db.sessionmaker()() as s:
        await al.reconocer(s, await s.get(Alerta, uuid.UUID(alerta["id"])), uid("usuario", "jessica@losaromos.demo"), "Jessica")
        await s.commit()


async def avisos(db, tipo: str) -> int:
    async with db.sessionmaker()() as s:
        return await s.scalar(select(func.count()).select_from(Notificacion).where(Notificacion.tipo == tipo))


async def test_segundo_sos_tras_reconocer_vuelve_a_pedir_atencion(listo):
    imei = "860000000000108"
    await gc(imei, "SOS", AHORA)
    await reconocer(listo, activa("r08", "R01_SOS"))
    familia = await avisos(listo, "familia")
    # un evento atrasado, de antes de reconocer, no la reabre
    await gc(imei, "SOS", AHORA - timedelta(minutes=1))
    assert activa("r08", "R01_SOS")["estado"] == "reconocida"
    t = mover(timedelta(minutes=30))
    await gc(imei, "SOS", t)
    a = activa("r08", "R01_SOS")
    assert a["estado"] == "abierta" and a["reconocida_por"] is None and a["reconocida_en"] is None
    assert await avisos(listo, "familia") == familia + 1
    mover(timedelta(minutes=32))
    await tick(listo)
    assert activa("r08", "R01_SOS")["escalada_en"] is None  # los 3 min corren desde el segundo SOS
    mover(timedelta(minutes=33))
    await tick(listo)
    assert activa("r08", "R01_SOS")["escalada_en"] is not None


async def test_oxigeno_que_empeora_avisa_y_da_3_min(listo):
    imei = "860000000000108"
    for i in range(3):
        await gc(imei, "SPO2", AHORA + timedelta(seconds=i), pct=89)
    assert activa("r08", "R07_SPO2_BAJA")["severidad"] == "atencion"
    assert await avisos(listo, "familia") == 0
    t = mover(timedelta(minutes=10))
    await gc(imei, "SPO2", t, pct=80)
    await tick(listo)
    a = activa("r08", "R07_SPO2_BAJA")
    assert a["severidad"] == "critica" and a["escalada_en"] is None
    assert await avisos(listo, "familia") == 1
    await reconocer(listo, a)
    t = mover(timedelta(minutes=11))
    await gc(imei, "SPO2", t, pct=80)  # otra lectura igual no la reabre
    assert activa("r08", "R07_SPO2_BAJA")["estado"] == "reconocida"
