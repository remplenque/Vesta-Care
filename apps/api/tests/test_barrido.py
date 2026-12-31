"""Barrido de diciembre: privacidad de las alertas, cambio de reloj, tendencias por día, círculo y traslados (D-056 a D-060 en DECISIONES.md)."""

from __future__ import annotations

from datetime import datetime, timedelta

import pytest
from conftest import AHORA
from sqlalchemy import select, update
from test_api import cliente, h, login  # noqa: F401 (cliente es un fixture)
from test_reglas import activa, gc, local, mover
from test_robustez import MIN, R01, R08, _pedir, per
from vesta.adapters.base import AdaptadorError
from vesta.adapters.health_connect import HealthConnect
from vesta.domain.models import Evento, uid
from vesta.live.estado import vivo
from vesta.sim_control import control
from vesta_sim.motor import GeneradorBase

R08_LAT = {"lat": -33.456, "lon": -70.597, "acc_m": 5}


def paula(c) -> dict:
    return h(login(c, "paula@losaromos.demo")["token"])


def sos(c, imei=R08) -> None:
    c.post("/ingest/gcare_4g", json={"imei": imei, "type": "SOS", "ts": int(AHORA.timestamp()), "data": R08_LAT})


# --- privacidad


def test_sin_permiso_de_ubicacion_la_alerta_no_dice_donde(cliente):  # noqa: F811
    pau, pid = paula(cliente), uid("persona", "r08")
    sos(cliente)
    antes = cliente.get(f"/api/personas/{pid}", headers=pau).json()["alertas_recientes"][0]
    assert antes["detalle"]["lat"] and antes["zona"]
    cliente.post(f"/api/personas/{pid}/consentimientos", headers=pau, json={"otorgado_por": "persona", "alcances": ["vitales", "alertas"]})
    snap = cliente.get("/api/orgs/los-aromos/vivo", headers=pau).json()["alertas_abiertas"]
    bit = cliente.get("/api/orgs/los-aromos/bitacora?regla=R01_SOS&estado=activas", headers=pau).json()["alertas"]
    rec = cliente.post(f"/api/alertas/{antes['id']}/reconocer", headers=pau).json()
    for a in (next(x for x in snap if x["id"] == antes["id"]), next(x for x in bit if x["id"] == antes["id"]), rec):
        assert a["zona"] is None and "lat" not in a["detalle"] and "precision_m" not in a["detalle"]
    fila = next(x for x in cliente.get("/api/orgs/los-aromos/bitacora.csv?regla=R01_SOS&estado=reconocida", headers=pau).text.splitlines()
                if "Botón" in x or "SOS" in x and "R01" in x)
    assert fila.split(";")[7] == ""


def test_cambiar_permisos_refresca_lo_que_esta_en_pantalla(cliente):  # noqa: F811
    tok = login(cliente, "paula@losaromos.demo")["token"]
    with cliente.websocket_connect("/ws/orgs/los-aromos", headers=h(tok)) as w:
        w.receive_json()
        cliente.post(f"/api/personas/{uid('persona', 'r08')}/consentimientos", headers=h(tok), json={"otorgado_por": "persona", "alcances": ["vitales"]})
        assert "recargar" in [w.receive_json()["t"] for _ in range(2)]


def test_auditoria_cerrada_para_familiar_sin_conexion(cliente):  # noqa: F811
    marta = h(login(cliente, "marta@familia.demo")["token"])
    pid = uid("persona", "r02")
    per("r02").representante = "Otra Persona"
    assert cliente.get("/api/orgs/los-aromos/auditoria", headers=marta).json() == []
    assert cliente.get(f"/api/orgs/los-aromos/auditoria?persona={pid}", headers=marta).status_code == 403
    cla = h(login(cliente, "claudia@familia.demo")["token"])
    r08 = uid("persona", "r08")
    cliente.get(f"/api/personas/{r08}", headers=cla)
    assert cliente.get(f"/api/orgs/los-aromos/auditoria?persona={r08}", headers=cla).json()
    vig = cliente.get(f"/api/personas/{r08}/consentimientos", headers=cla).json()["vigente"]
    cliente.post(f"/api/consentimientos/{vig['id']}/revocar", headers=cla)  # la representa: sigue viendo quién miró
    assert cliente.get(f"/api/orgs/los-aromos/auditoria?persona={r08}", headers=cla).status_code == 200


def test_la_residencia_anterior_no_ve_la_pieza_nueva(cliente):  # noqa: F811
    pau, p = paula(cliente), per("r08")
    sos(cliente)
    d = vivo.alerta_activa(p.id, "R01_SOS")
    assert d["habitacion"] == p.habitacion
    otra = next(o.id for o in vivo.orgs.values() if o.slug == "santa-clara")
    p.org_id, p.habitacion = otra, "Z9"
    r = cliente.get("/api/orgs/los-aromos/bitacora?regla=R01_SOS&estado=activas", headers=pau).json()["alertas"]
    assert next(a for a in r if a["id"] == d["id"])["habitacion"] is None


# --- reloj


async def test_cambiar_el_reloj_cierra_sus_avisos(cliente):  # noqa: F811
    pau, p = paula(cliente), per("r08")
    await gc(R08, "BATT", AHORA, pct=8)
    assert activa("r08", "R09_BATERIA")
    r = cliente.post("/api/dispositivos", headers=pau, json={"fuente": "gcare_4g", "id_externo": " 860000000009999 ", "persona_id": str(p.id)})
    assert r.status_code == 200 and r.json()["id_externo"] == "860000000009999"
    assert activa("r08", "R09_BATERIA") is None
    d = cliente.get(f"/api/personas/{p.id}", headers=pau).json()
    assert (d["estado"], d["sin_datos"], d["ultima_senal"]) == ("sin_datos", True, None)
    await ingerir_a("860000000009999", "HR", bpm=72)
    assert cliente.get(f"/api/personas/{p.id}", headers=pau).json()["estado"] == "ok"


async def ingerir_a(imei: str, tipo: str, **data) -> None:
    await gc(imei, tipo, AHORA, **data)


async def test_un_reloj_que_cambia_de_persona_parte_de_cero(cliente):  # noqa: F811
    pau, p, q = paula(cliente), per("r08"), per("r11")
    await gc(R08, "BATT", AHORA, pct=8)
    cliente.post("/api/dispositivos", headers=pau, json={"fuente": "gcare_4g", "id_externo": R08, "persona_id": str(q.id)})
    assert activa("r08", "R09_BATERIA") is None
    q = per("r11")
    assert (q.id_externo, q.bateria, q.ultima_senal) == (R08, None, None)
    assert per("r08").dispositivo_id is None and p.id != q.id


async def test_retirar_el_consentimiento_cierra_los_avisos_del_reloj(cliente):  # noqa: F811
    pau, pid = paula(cliente), uid("persona", "r08")
    await gc(R08, "BATT", AHORA, pct=8)
    sos(cliente)
    vig = cliente.get(f"/api/personas/{pid}/consentimientos", headers=pau).json()["vigente"]
    cliente.post(f"/api/consentimientos/{vig['id']}/revocar", headers=pau)
    assert activa("r08", "R09_BATERIA") is None
    assert activa("r08", "R01_SOS"), "un SOS abierto sigue pidiendo respuesta"


def test_un_consentimiento_sin_permisos_no_se_guarda(cliente):  # noqa: F811
    r = cliente.post(f"/api/personas/{uid('persona', 'r08')}/consentimientos", headers=paula(cliente), json={"otorgado_por": "persona", "alcances": []})
    assert r.status_code == 422


# --- alertas


def test_resolver_dos_veces_no_pierde_la_segunda_nota_en_silencio(cliente):  # noqa: F811
    pau, jes = paula(cliente), h(login(cliente, "jessica@losaromos.demo")["token"])
    sos(cliente)
    url = f"/api/alertas/{activa('r08', 'R01_SOS')['id']}"
    assert cliente.post(f"{url}/resolver", headers=pau, json={"tipo": "atendida", "nota": "   "}).status_code == 422
    assert cliente.post(f"{url}/resolver", headers=pau, json={"tipo": "atendida", "nota": " Estaba bien "}).json()["nota_resolucion"] == "Estaba bien"
    r = cliente.post(f"{url}/resolver", headers=jes, json={"tipo": "derivada", "nota": "Va a urgencia"})
    assert r.status_code == 409 and "Paula Riquelme" in r.json()["detail"]
    assert cliente.post(f"{url}/reconocer", headers=jes).status_code == 409


@pytest.mark.parametrize("ruta", ["alertas", "auditoria"])
def test_limite_negativo_es_422(cliente, ruta):  # noqa: F811
    assert cliente.get(f"/api/orgs/los-aromos/{ruta}?limite=-1", headers=paula(cliente)).status_code == 422


# --- días y noches


async def test_los_pasos_de_ayer_no_son_los_de_hoy(listo):
    p = per("r01")
    await gc(R01, "STEPS", AHORA, count=50)
    assert vivo.persona_dict(p)["pasos_hoy"] >= 50
    mover(local(0, 10, dias=1) - AHORA)
    assert vivo.persona_dict(p)["pasos_hoy"] == 0


async def _evento(listo, ref: str, subtipo: str, ts: datetime, valor: float) -> None:
    async with listo.sessionmaker()() as s:
        base = (await s.execute(select(Evento).where(Evento.persona_id == uid("persona", ref), Evento.tipo != "alerta").limit(1))).scalar_one()
        s.add(Evento(persona_id=base.persona_id, dispositivo_id=base.dispositivo_id, fuente=base.fuente, id_externo=f"t:{subtipo}:{ts}",
                     tipo="actividad" if subtipo == "pasos" else "vital", subtipo=subtipo, valor=valor, ts=ts, recibido_en=ts,
                     consentimiento_id=base.consentimiento_id))
        await s.commit()


async def test_la_tendencia_de_7_dias_son_dias_completos(cliente, listo):  # noqa: F811
    for d in range(1, 9):
        for hora in (8, 20):
            await _evento(listo, "r01", "pasos", local(hora, 0, dias=-d), 1000)
    pau, url = paula(cliente), f"/api/personas/{uid('persona', 'r01')}/tendencias?metrica=pasos&rango="
    r = cliente.get(url + "7d", headers=pau).json()
    dias = [pt["t"][:10] for pt in r["puntos"]]
    assert len(dias) == 7 and dias[-1] == "2026-12-09"
    assert all(pt["valor"] >= 2000 for pt in r["puntos"][:-1])
    # Hoy va a la mitad: no baja el promedio diario.
    assert r["resumen"]["promedio"] == round(sum(pt["valor"] for pt in r["puntos"][:-1]) / 6, 1)
    assert len(cliente.get(url + "24h", headers=pau).json()["puntos"]) <= 24


async def test_anoche_es_anoche(cliente, listo):  # noqa: F811
    async with listo.sessionmaker()() as s:
        await s.execute(update(Evento).where(Evento.persona_id == uid("persona", "r01"), Evento.subtipo == "sueno_min")
                        .values(ts=AHORA - timedelta(days=4), valor=420))
        await s.commit()
    pau, url = paula(cliente), f"/api/personas/{uid('persona', 'r01')}/insights"
    assert not [i for i in cliente.get(url, headers=pau).json() if i["tipo"] == "sueno"]
    await _evento(listo, "r01", "sueno_min", local(7, 0), 400)
    assert "Anoche durmió 6 h 40 min." in [i["texto"] for i in cliente.get(url, headers=pau).json()]


# --- círculo


def test_cancelar_invitacion_libera_el_cupo(cliente):  # noqa: F811
    rod = h(login(cliente, "rodrigo@familia.demo")["token"])
    url = "/api/orgs/fam-araya/invitaciones"
    base = {"nombre": "Ana", "rol": "cuidador_secundario"}
    assert cliente.post(url, headers=rod, json={**base, "email": "x@y.cl", "rol": "cuidador"}).status_code == 422
    ids = []
    while (r := cliente.post(url, headers=rod, json={**base, "email": f"a{len(ids)}@correo.cl"})).status_code == 200:
        ids.append(r.json()["id"])
    assert r.status_code == 402 and ids
    assert cliente.delete(f"{url}/{ids[0]}", headers=paula(cliente)).status_code == 403
    assert cliente.delete(f"{url}/{ids[0]}", headers=rod).status_code == 200
    assert cliente.delete(f"{url}/{ids[0]}", headers=rod).status_code == 404
    pendientes = cliente.get("/api/orgs/fam-araya/miembros", headers=rod).json()["invitaciones"]
    assert ids[0] not in [i["id"] for i in pendientes]
    assert cliente.post(url, headers=rod, json={**base, "email": "otra@correo.cl"}).status_code == 200


def test_no_se_invita_a_quien_ya_tiene_acceso(cliente):  # noqa: F811
    caro = h(login(cliente, "carolina@familia.demo")["token"])
    r = cliente.post("/api/orgs/fam-gonzalez/invitaciones", headers=caro, json={"email": "Carolina@familia.demo", "rol": "cuidador_secundario"})
    assert r.status_code == 409 and "ya tiene acceso" in r.json()["detail"]
    r = cliente.post("/api/orgs/los-aromos/invitaciones", headers=paula(cliente), json={
        "email": "claudia@familia.demo", "rol": "familiar_vinculado", "persona_id": str(uid("persona", "r08"))})
    assert r.status_code == 409


def _secundario(c) -> tuple[str, str, str]:
    for u in c.get("/api/demo/usuarios").json():
        for r in u["roles"]:
            if r["rol"] == "cuidador_secundario":
                principal = next(v["email"] for v in c.get("/api/demo/usuarios").json()
                                 for q in v["roles"] if q["rol"] == "cuidador_principal" and q["org_slug"] == r["org_slug"])
                return u["email"], principal, r["org_slug"]
    raise AssertionError("el seed no tiene cuidador secundario")


def test_quitar_el_acceso_corta_lo_que_estaba_abierto(cliente):  # noqa: F811
    from starlette.websockets import WebSocketDisconnect

    sec, pri, org = _secundario(cliente)
    s, p = login(cliente, sec), login(cliente, pri)
    with cliente.websocket_connect(f"/ws/orgs/{org}", headers=h(s['token'])) as w:
        assert w.receive_json()["t"] == "snapshot"
        assert cliente.delete(f"/api/orgs/{org}/miembros/{p['usuario']['id']}", headers=h(s["token"])).status_code == 403
        assert cliente.delete(f"/api/orgs/{org}/miembros/{p['usuario']['id']}", headers=h(p["token"])).status_code == 422
        assert cliente.delete(f"/api/orgs/{org}/miembros/{s['usuario']['id']}", headers=h(p["token"])).status_code == 200
        with pytest.raises(WebSocketDisconnect) as e:
            w.receive_json()
        assert e.value.code == 4403
    assert cliente.get(f"/api/orgs/{org}/vivo", headers=h(s["token"])).status_code == 403


# --- traslado


def test_la_familia_puede_retirar_su_solicitud(cliente):  # noqa: F811
    t, rod, pau = _pedir(cliente)
    assert cliente.post(f"/api/traslados/{t}/retirar", headers=pau).status_code == 403
    assert cliente.post(f"/api/traslados/{t}/retirar", headers=rod).json()["estado"] == "retirado"
    r = cliente.post(f"/api/traslados/{t}/aceptar", headers=pau, json={})
    assert r.status_code == 409 and "retiró" in r.json()["detail"]
    assert "Ingreso cancelado" in cliente.get("/api/notificaciones", headers=pau).text
    assert cliente.post(f"/api/personas/{uid('persona', 'r01')}/traslado", headers=rod, json={"org_destino": "los-aromos"}).status_code == 200


# --- formas inesperadas


def test_beacon_en_una_zona_que_no_existe(cliente):  # noqa: F811
    pau = paula(cliente)
    snap = cliente.get("/api/orgs/los-aromos/vivo", headers=pau).json()
    plano = {**snap["plano"], "beacons": [{"id": "B1", "zona": "NO"}]}
    r = cliente.put(f"/api/sitios/{snap['org']['sitio']['id']}/plano", headers=pau, json={"plano": plano})
    assert r.status_code == 422 and "B1" in r.json()["detail"]["errores"][0]


@pytest.mark.parametrize("samples", [{"time": 1}, ["x"], "abc", 7])
def test_samples_con_otra_forma(samples):
    with pytest.raises(AdaptadorError):
        HealthConnect().parse({"device_id": "d", "records": [{"recordType": "HeartRateRecord", "samples": samples}]}, AHORA)


async def test_el_simulador_manda_cada_noche_una_vez(listo):
    perfil = next(p for p in control.perfiles() if p["fuente"] == "health_connect" and not p.get("sin_senal"))
    lotes: list[dict] = []

    async def enviar(_fuente, payload) -> None:
        lotes.append(payload)

    g = GeneradorBase(enviar)
    g.cargar_perfiles([perfil])
    for i in range(0, 12 * 60, 2):  # de 3:00 a 15:00
        await g.paso(local(3, 0) + i * MIN, 1)
    noches = [sum(r["recordType"] == "SleepSessionRecord" for r in x["records"]) for x in lotes]
    assert sum(noches) == 1
