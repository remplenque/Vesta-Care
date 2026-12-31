"""F4/F9: REST + WebSocket con filtrado por rol (sección 7 y 13)."""

from __future__ import annotations

import uuid

import pytest
from fastapi.testclient import TestClient
from vesta.domain.models import uid


@pytest.fixture
def cliente(listo):
    from vesta.main import crear_app

    with TestClient(crear_app()) as c:
        yield c


def login(c: TestClient, email: str) -> dict:
    r = c.post("/api/auth/demo-login", json={"email": email, "password": "vesta1234"})
    assert r.status_code == 200, r.text
    return r.json()


def h(tok: str) -> dict:
    return {"Authorization": f"Bearer {tok}"}


def test_login_y_me(cliente):
    assert cliente.post("/api/auth/demo-login", json={"email": "paula@losaromos.demo", "password": "x"}).status_code == 401
    r = login(cliente, "paula@losaromos.demo")
    assert r["usuario"]["destino"] == "/eleam/los-aromos/turno"
    assert r["usuario"]["membresias"][0]["puede"]["editar_plano"] is True
    rod = login(cliente, "rodrigo@familia.demo")["usuario"]
    assert rod["destino"] == "/familia/fam-araya/hoy"
    assert rod["vinculos"][0]["persona_nombre"] == "Jorge Araya" and rod["vinculos"][0]["visibilidad"] == "ok"
    assert len(cliente.get("/api/demo/usuarios").json()) == 12


def test_snapshot_director_vs_vinculado(cliente):
    paula = login(cliente, "paula@losaromos.demo")["token"]
    snap = cliente.get("/api/orgs/los-aromos/vivo", headers=h(paula)).json()
    assert len(snap["personas"]) == 12 and snap["plano"] is not None
    r11 = next(p for p in snap["personas"] if p["ref"] == "r11")
    assert r11["estado"] == "sin_monitoreo"
    r05 = next(p for p in snap["personas"] if p["ref"] == "r05")
    assert r05["estado"] == "sin_datos"
    claudia = login(cliente, "claudia@familia.demo")["token"]
    snap = cliente.get("/api/orgs/los-aromos/vivo", headers=h(claudia)).json()
    assert [p["ref"] for p in snap["personas"]] == ["r08"]
    p = snap["personas"][0]
    assert p["zona"] is None and p["lat"] is None and p["habitacion"] is None and snap["plano"] is None
    assert p["ubicacion_resumen"] == "en_residencia"
    # Marta: Conexión Familia inactiva → ve la invitación, sin datos
    marta = login(cliente, "marta@familia.demo")["token"]
    p = cliente.get("/api/orgs/los-aromos/vivo", headers=h(marta)).json()["personas"][0]
    assert p["bloqueo"] == "conexion_inactiva" and "fc" not in p
    # Una familia no puede ver otra organización
    caro = login(cliente, "carolina@familia.demo")["token"]
    assert cliente.get("/api/orgs/los-aromos/vivo", headers=h(caro)).status_code == 403


def test_ficha_registra_ver_persona_y_respeta_permisos(cliente):
    paula = login(cliente, "paula@losaromos.demo")["token"]
    r08 = uid("persona", "r08")
    f = cliente.get(f"/api/personas/{r08}", headers=h(paula)).json()
    assert f["consentimiento"]["vigente"] and f["vinculos"][0]["nombre"] == "Claudia Lillo"
    claudia = login(cliente, "claudia@familia.demo")["token"]
    f = cliente.get(f"/api/personas/{r08}", headers=h(claudia)).json()
    assert f["vinculos"] == [] and f["puede"]["ver_ubicacion_exacta"] is False and f["lat"] is None
    marta = login(cliente, "marta@familia.demo")["token"]
    assert cliente.get(f"/api/personas/{uid('persona', 'r02')}", headers=h(marta)).status_code == 403
    aud = cliente.get("/api/orgs/los-aromos/auditoria?accion=ver_persona", headers=h(paula)).json()
    assert {a["actor_nombre"] for a in aud} >= {"Paula Riquelme", "Claudia Lillo"}


def test_tendencias_y_limite_de_plan(cliente):
    caro = login(cliente, "carolina@familia.demo")["token"]
    f01 = uid("persona", "f01")
    t = cliente.get(f"/api/personas/{f01}/tendencias?metrica=fc&rango=24h", headers=h(caro)).json()
    assert len(t["puntos"]) >= 20 and t["umbrales"]["alto"] == 120
    t = cliente.get(f"/api/personas/{f01}/tendencias?metrica=pasos&rango=30d", headers=h(caro)).json()
    assert t["limitado_por_plan"] is True and t["historial_dias"] == 7  # familia_gratis
    ins = cliente.get(f"/api/personas/{f01}/insights", headers=h(caro)).json()
    assert any("menos de 5 horas las últimas 3 noches" in i["texto"] for i in ins)


def test_ws_filtrado_por_rol(cliente):
    paula = login(cliente, "paula@losaromos.demo")["token"]
    claudia = login(cliente, "claudia@familia.demo")["token"]
    with cliente.websocket_connect("/ws/orgs/los-aromos", headers=h(paula)) as wp, \
            cliente.websocket_connect("/ws/orgs/los-aromos", headers=h(claudia)) as wc:
        sp, sc = wp.receive_json(), wc.receive_json()
        assert sp["t"] == sc["t"] == "snapshot"
        assert len(sp["personas"]) == 12 and len(sc["personas"]) == 1
        # Evento de ubicación de r08 + caída de r04: Paula ve todo; Claudia solo lo de r08 y sin ubicación
        cliente.post("/ingest/gcare_4g", json={"imei": "860000000000108", "type": "LOC", "ts": 1796828400,
                                               "data": {"lat": -33.456, "lon": -70.597}})
        cliente.post("/ingest/gcare_4g", json={"imei": "860000000000104", "type": "FALL", "ts": 1796828401, "data": {}})
        cliente.post("/ingest/gcare_4g", json={"imei": "860000000000108", "type": "SOS", "ts": 1796828402, "data": {}})
        tipos_p = [wp.receive_json() for _ in range(8)]
        assert {"evento", "alerta", "persona_estado"} <= {m["t"] for m in tipos_p}
        assert any(m["t"] == "evento" and m["evento"]["subtipo"] == "gps" for m in tipos_p)
        recibidos_c = []
        while True:
            m = wc.receive_json()
            recibidos_c.append(m)
            if m["t"] == "alerta":
                break
        assert all(m.get("persona_id") in (None, str(uid("persona", "r08"))) for m in recibidos_c if m["t"] != "alerta")
        assert not any(m["t"] == "evento" and m["evento"]["tipo"] == "ubicacion" for m in recibidos_c)
        alerta = recibidos_c[-1]["alerta"]
        assert alerta["regla"] == "R01_SOS" and alerta["zona"] is None
        assert all(m["persona"]["zona"] is None for m in recibidos_c if m["t"] == "persona_estado")


def test_ws_rechaza_token_y_org_ajena(cliente):
    from starlette.websockets import WebSocketDisconnect

    caro = login(cliente, "carolina@familia.demo")["token"]
    with pytest.raises(WebSocketDisconnect):
        with cliente.websocket_connect("/ws/orgs/los-aromos", headers=h(caro)) as w:
            w.receive_json()
    with pytest.raises(WebSocketDisconnect):
        with cliente.websocket_connect("/ws/orgs/los-aromos", headers=h("basura")) as w:
            w.receive_json()


def test_reconocer_resolver_y_bitacora_csv(cliente):
    jess = login(cliente, "jessica@losaromos.demo")["token"]
    cliente.post("/ingest/gcare_4g", json={"imei": "860000000000108", "type": "FALL", "ts": 1796828500, "data": {}})
    alertas = cliente.get("/api/orgs/los-aromos/alertas?estado=abierta", headers=h(jess)).json()
    caida = next(a for a in alertas if a["regla"] == "R02_CAIDA")
    r = cliente.post(f"/api/alertas/{caida['id']}/reconocer", headers=h(jess)).json()
    assert r["estado"] == "reconocida" and r["reconocida_por_nombre"] == "Jessica Morales"
    assert cliente.post(f"/api/alertas/{caida['id']}/resolver", headers=h(jess),
                        json={"tipo": "atendida", "nota": ""}).status_code == 422
    r = cliente.post(f"/api/alertas/{caida['id']}/resolver", headers=h(jess),
                     json={"tipo": "atendida", "nota": "Sin lesiones"}).json()
    assert r["estado"] == "resuelta"
    csv = cliente.get("/api/orgs/los-aromos/bitacora.csv", headers=h(jess))
    assert csv.status_code == 200 and "Posible caída" in csv.text and "Sin lesiones" in csv.text
    # familiar vinculado no puede resolver
    claudia = login(cliente, "claudia@familia.demo")["token"]
    cliente.post("/ingest/gcare_4g", json={"imei": "860000000000108", "type": "SOS", "ts": 1796828600, "data": {}})
    sos = next(a for a in cliente.get("/api/orgs/los-aromos/alertas?estado=abierta", headers=h(jess)).json()
               if a["regla"] == "R01_SOS")
    assert cliente.post(f"/api/alertas/{sos['id']}/reconocer", headers=h(claudia)).status_code == 403


def test_consentimiento_revocar_ubicacion_en_vivo(cliente):
    paula = login(cliente, "paula@losaromos.demo")["token"]
    r03 = uid("persona", "r03")
    antes = cliente.get(f"/api/personas/{r03}", headers=h(paula)).json()
    assert antes["ubicacion_autorizada"] and antes["zona"] == "H2" or antes["zona"]
    r = cliente.post(f"/api/personas/{r03}/consentimientos", headers=h(paula),
                     json={"otorgado_por": "persona", "alcances": ["vitales", "alertas", "actividad"]})
    assert r.status_code == 200 and r.json()["version"] == 2
    despues = cliente.get(f"/api/personas/{r03}", headers=h(paula)).json()
    assert despues["ubicacion_autorizada"] is False and despues["zona"] is None and despues["lat"] is None
    hist = cliente.get(f"/api/personas/{r03}/consentimientos", headers=h(paula)).json()
    assert [v["version"] for v in hist["versiones"]] == [2, 1] and hist["versiones"][1]["reemplazado_en"]
    # cuidadora no puede gestionar consentimiento
    jess = login(cliente, "jessica@losaromos.demo")["token"]
    assert cliente.post(f"/api/personas/{r03}/consentimientos", headers=h(jess),
                        json={"otorgado_por": "persona", "alcances": []}).status_code == 403
    # revocar todo → sin monitoreo
    cid = hist["vigente"]["id"]
    cliente.post(f"/api/consentimientos/{cid}/revocar", headers=h(paula))
    assert cliente.get(f"/api/personas/{r03}", headers=h(paula)).json()["estado"] == "sin_monitoreo"
    aud = cliente.get(f"/api/orgs/los-aromos/auditoria?persona={r03}", headers=h(paula)).json()
    assert {"revocar", "consentimiento_version", "ver_persona"} <= {a["accion"] for a in aud}


def test_traslado_s10_de_punta_a_punta(cliente):
    """S10: Rodrigo inicia, Paula acepta, historial previo visible, consentimiento reconfirmado, vínculo creado."""
    cliente.post("/sim/acciones", json={"accion": "preparar_traslado", "persona": "r01"})
    r01 = uid("persona", "r01")
    rod = login(cliente, "rodrigo@familia.demo")
    assert rod["usuario"]["vinculos"] == []
    tok = rod["token"]
    f = cliente.get(f"/api/personas/{r01}", headers=h(tok)).json()
    assert f["org_slug"] == "fam-araya" and f["rol"] == "cuidador_principal"
    r = cliente.post(f"/api/personas/{r01}/traslado", headers=h(tok), json={"org_destino": "los-aromos"})
    assert r.status_code == 200, r.text
    paula = login(cliente, "paula@losaromos.demo")["token"]
    pend = [t for t in cliente.get("/api/orgs/los-aromos/traslados", headers=h(paula)).json() if t["estado"] == "pendiente"]
    assert len(pend) == 1
    libres = cliente.get("/api/orgs/los-aromos/camas-libres", headers=h(paula)).json()
    assert {"habitacion": "H8", "nombre": "Habitación 8", "cama": "A"} in libres
    r = cliente.post(f"/api/traslados/{pend[0]['id']}/aceptar", headers=h(paula),
                     json={"habitacion_id": "H8", "cama": "A", "reconfirmar_consentimiento": True})
    assert r.status_code == 200, r.text
    f = cliente.get(f"/api/personas/{r01}", headers=h(paula)).json()
    assert f["org_slug"] == "los-aromos" and f["habitacion"] == "H8"
    assert [h_["nombre"] for h_ in f["historial_organizaciones"]] == ["Familia Araya", "Residencia Los Aromos"]
    assert "compartir_familia" in f["consentimiento"]["alcances"] and "Reconfirmado" in f["consentimiento"]["motivo"]
    rod = login(cliente, "rodrigo@familia.demo")["usuario"]
    assert rod["vinculos"][0]["org"]["slug"] == "los-aromos" and rod["vinculos"][0]["visibilidad"] == "ok"
    ev = cliente.get(f"/api/personas/{r01}/eventos?limite=2000", headers=h(paula)).json()
    assert len(ev) > 100  # el historial previo viaja con la persona


def test_plano_solo_director_y_validado(cliente):
    paula = login(cliente, "paula@losaromos.demo")
    sitio = paula["usuario"]["membresias"][0]["org"]["sitio"]["id"]
    tok = paula["token"]
    plano = cliente.get(f"/api/sitios/{sitio}/plano", headers=h(tok)).json()["plano"]
    malo = {**plano, "zonas": [{**plano["zonas"][0], "tipo": "piscina"}]}
    assert cliente.put(f"/api/sitios/{sitio}/plano", headers=h(tok), json={"plano": malo}).status_code == 422
    nuevo = {**plano, "zonas": plano["zonas"] + [{"id": "H9", "nombre": "Habitación 9", "tipo": "habitacion", "piso": "P1",
                                                   "x": 33, "y": 9, "w": 4, "h": 7, "camas": ["A"]}]}
    assert cliente.put(f"/api/sitios/{sitio}/plano", headers=h(tok), json={"plano": nuevo}).status_code == 200
    jess = login(cliente, "jessica@losaromos.demo")["token"]
    assert cliente.put(f"/api/sitios/{sitio}/plano", headers=h(jess), json={"plano": nuevo}).status_code == 403


def test_sim_estado_y_escenarios(cliente):
    e = cliente.get("/sim/estado").json()
    assert e["demo"] is True and "velocidad" in e
    lista = cliente.get("/sim/escenarios").json()
    assert [x["id"] for x in lista] == [f"S{i:02d}" for i in range(1, 12)]
    assert cliente.post("/sim/velocidad", json={"x": 7}).status_code == 422
    assert cliente.post("/sim/velocidad", json={"x": 60}).json()["velocidad"] == 60


_ = uuid


def test_no_se_puede_tomar_el_reloj_de_otra_organizacion(cliente):
    from vesta.live.estado import vivo

    marcelo = login(cliente, "marcelo@santaclara.demo")["token"]
    suyo = next(p for p in vivo.personas.values() if vivo.orgs[p.org_id].slug == "santa-clara")
    dueno = vivo.personas[uid("persona", "r01")]
    r = cliente.post("/api/dispositivos", headers=h(marcelo),
                     json={"fuente": dueno.fuente, "id_externo": dueno.id_externo, "persona_id": str(suyo.id)})
    assert r.status_code == 409
    assert vivo.dispositivo(dueno.fuente, dueno.id_externo)[1] == dueno.id


def test_reasignar_un_reloj_dentro_de_la_residencia(cliente):
    from vesta.live.estado import vivo

    paula = login(cliente, "paula@losaromos.demo")["token"]
    r01, r04 = uid("persona", "r01"), uid("persona", "r04")
    antes = vivo.personas[r01]
    r = cliente.post("/api/dispositivos", headers=h(paula),
                     json={"fuente": antes.fuente, "id_externo": antes.id_externo, "persona_id": str(r04)})
    assert r.status_code == 200
    assert vivo.personas[r04].id_externo == antes.id_externo
    assert vivo.personas[r01].id_externo is None  # quien lo tenía deja de mostrarlo
    assert vivo.dispositivo(antes.fuente, antes.id_externo)[1] == r04


def test_familiar_vinculado_no_ve_datos_del_equipo(cliente):
    claudia = login(cliente, "claudia@familia.demo")["token"]
    assert {o["tipo"] for o in cliente.get("/api/orgs", headers=h(claudia)).json()} == {"ELEAM"}
    assert cliente.get("/api/orgs?tipo=FAMILIA", headers=h(claudia)).json() == []
    for ruta in ("traslados", "camas-libres", "plan"):
        assert cliente.get(f"/api/orgs/los-aromos/{ruta}", headers=h(claudia)).status_code == 403, ruta
    jessica = login(cliente, "jessica@losaromos.demo")["token"]
    for ruta in ("traslados", "camas-libres", "plan"):
        assert cliente.get(f"/api/orgs/los-aromos/{ruta}", headers=h(jessica)).status_code == 200, ruta
    carolina = login(cliente, "carolina@familia.demo")["token"]
    propias = [o["slug"] for o in cliente.get("/api/orgs", headers=h(carolina)).json() if o["tipo"] == "FAMILIA"]
    assert propias == ["fam-gonzalez"]


def test_retirar_permisos_oculta_lo_ya_medido(cliente):
    paula = h(login(cliente, "paula@losaromos.demo")["token"])
    r01 = uid("persona", "r01")
    ruta = f"/api/personas/{r01}"
    vig = cliente.get(f"{ruta}/consentimientos", headers=paula).json()["vigente"]
    base = {"otorgado_por": vig["otorgado_por"], "representante": vig["representante"]}
    assert cliente.get(ruta, headers=paula).json()["fc"] is not None

    def dejar(alcances):
        assert cliente.post(f"{ruta}/consentimientos", headers=paula, json={**base, "alcances": alcances}).status_code == 200

    dejar([a for a in vig["alcances"] if a != "vitales"])
    p = cliente.get(ruta, headers=paula).json()
    assert p["fc"] is None and p["spo2"] is None and p["sueno_min"] is None and p["pasos_hoy"] is not None
    t = cliente.get(f"{ruta}/tendencias?metrica=fc", headers=paula).json()
    assert t["autorizado"] is False and t["puntos"] == [] and t["resumen"]["ultimo"] is None
    assert cliente.get(f"{ruta}/tendencias?metrica=pasos", headers=paula).json()["puntos"]
    tipos = {e["tipo"] for e in cliente.get(f"{ruta}/eventos?limite=2000", headers=paula).json()}
    assert "vital" not in tipos and "actividad" in tipos

    actual = cliente.get(f"{ruta}/consentimientos", headers=paula).json()["vigente"]
    cliente.post(f"/api/consentimientos/{actual['id']}/revocar", headers=paula)
    p = cliente.get(ruta, headers=paula).json()
    assert p["fc"] is None and p["pasos_hoy"] is None
    assert cliente.get(f"{ruta}/eventos", headers=paula).json() == []
    assert cliente.get(f"{ruta}/insights", headers=paula).json() == []

    dejar(vig["alcances"])  # vuelve a autorizar: reaparece
    assert cliente.get(ruta, headers=paula).json()["fc"] is not None
