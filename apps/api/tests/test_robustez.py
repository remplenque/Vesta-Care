"""Datos imposibles, atrasados o adelantados, y acciones que chocan entre sí (D-050 a D-053)."""

from __future__ import annotations

import csv
import io
import json
import uuid
from datetime import timedelta

import pytest
from conftest import AHORA
from test_api import cliente, h, login  # noqa: F401 (cliente es un fixture)
from test_reglas import activa, gc, local, mover, tick
from vesta.adapters.base import AdaptadorError
from vesta.domain.models import Alerta, uid
from vesta.ingest.pipeline import ingerir
from vesta.live.estado import vivo
from vesta.rules import alertas as al

R01, R08 = "860000000000101", "860000000000108"
MIN = timedelta(minutes=1)


async def del_futuro(tipo: str, delta: timedelta, **data):
    """Como `gc`, pero sin mover la hora virtual: el reloj de la persona va adelantado."""
    return await ingerir("gcare_4g", {"imei": R01, "type": tipo, "ts": int((AHORA + delta).timestamp()), "data": data})


def per(ref: str):
    return vivo.personas[uid("persona", ref)]


# --- lecturas imposibles


@pytest.mark.parametrize("tipo,data", [
    ("HR", {"bpm": 999}), ("HR", {"bpm": 0}), ("BATT", {"pct": 500}), ("SPO2", {"pct": -40}), ("STEPS", {"count": -5}),
    ("LOC", {"lat": 200, "lon": 0, "acc_m": 5}),
])
async def test_lectura_imposible_se_descarta(listo, tipo, data):
    antes = vivo.persona_dict(per("r01"))
    r = await gc(R01, tipo, AHORA, **data)
    assert (r.aceptados, r.descartados, r.alertas) == (0, 1, [])
    assert vivo.persona_dict(per("r01")) == antes


async def test_un_sos_con_posicion_imposible_igual_alerta(listo):
    await del_futuro("SOS", timedelta(days=3), lat=999, lon=0)
    assert activa("r01", "R01_SOS")


@pytest.mark.parametrize("valor", ["NaN", "Infinity", "1e999", '"nan"'])
async def test_numeros_no_finitos(listo, valor):
    crudo = f'{{"imei":"{R01}","type":"HR","ts":{int(AHORA.timestamp())},"data":{{"bpm":{valor}}}}}'
    with pytest.raises(AdaptadorError):
        await ingerir("gcare_4g", crudo.encode())
    json.dumps(vivo.persona_dict(per("r01")), allow_nan=False)


def test_fecha_enorme_es_422(cliente):  # noqa: F811
    r = cliente.post("/ingest/gcare_4g", json={"imei": R01, "type": "HR", "ts": 10**20, "data": {"bpm": 70}})
    assert r.status_code == 422


async def test_lectura_del_futuro_no_congela_el_pulso(listo):
    r = await del_futuro("HR", timedelta(days=1), bpm=80)
    assert r.descartados == 1
    await del_futuro("HR", MIN, bpm=91)  # un desfase chico entre relojes se tolera
    assert per("r01").fc == 91


# --- lecturas atrasadas


async def test_bateria_y_muneca_atrasadas_no_pisan_lo_nuevo(listo):
    await gc(R01, "BATT", AHORA, pct=90)
    await gc(R01, "BATT", AHORA - timedelta(hours=5), pct=8)
    await gc(R01, "WEAR", AHORA, on=True)
    await gc(R01, "WEAR", AHORA - timedelta(hours=5), on=False)
    p = per("r01")
    assert (p.bateria, p.en_muneca, p.fuera_muneca_desde) == (90, True, None)
    assert activa("r01", "R09_BATERIA") is None


async def test_ubicacion_atrasada_no_es_una_fuga(listo):
    p = per("r02")
    o = vivo.orgs[p.org_id]
    await gc(p.id_externo, "LOC", AHORA, lat=o.lat, lon=o.lon, acc_m=5)
    for i in range(3):
        await gc(p.id_externo, "LOC", AHORA - timedelta(hours=3) + i * MIN, lat=o.lat + 0.01, lon=o.lon, acc_m=5)
    assert p.en_sitio is True and activa("r02", "R03_FUGA") is None


async def test_dos_pulsos_altos_con_un_hueco_no_son_sostenidos(listo):
    await gc(R01, "HR", AHORA, bpm=170)
    t = mover(timedelta(hours=5))
    assert (await gc(R01, "HR", t, bpm=170)).alertas == []
    for i in (5, 10):
        await gc(R01, "HR", mover(timedelta(hours=5, minutes=i)), bpm=170)
    assert activa("r01", "R05_FC_ALTA")


async def test_pasos_de_ayer_que_llegan_tarde_no_cuentan_hoy(listo):
    antes = per("r01").pasos_hoy
    await gc(R01, "STEPS", AHORA - timedelta(days=1), count=6000)
    await gc(R01, "STEPS", AHORA, count=10)  # gcare informa incrementos, no el acumulado
    assert per("r01").pasos_hoy == antes + 10


async def test_r10_resuelta_no_se_reabre_la_misma_noche(listo):
    noche = mover(local(23, 30) - AHORA)
    p = per("r01")
    p.fuera_muneca_desde = noche - timedelta(hours=2)
    await tick(listo)
    a = activa("r01", "R10_FUERA_MUNECA_NOCHE")
    async with listo.sessionmaker()() as s:
        await al.resolver(s, await s.get(Alerta, uuid.UUID(a["id"])), uid("usuario", "jessica@losaromos.demo"), "Jessica", "atendida", "No quiso")
        await s.commit()
    mover(local(23, 31) - AHORA)
    await tick(listo)
    assert activa("r01", "R10_FUERA_MUNECA_NOCHE") is None
    p.r10_avisada = None  # como tras reiniciar la API
    await tick(listo)
    assert activa("r01", "R10_FUERA_MUNECA_NOCHE") is None
    mover(local(23, 31, dias=1) - AHORA)  # la noche siguiente sí avisa
    await tick(listo)
    assert activa("r01", "R10_FUERA_MUNECA_NOCHE")


# --- traslados


def _pedir(c) -> tuple[str, dict, dict]:
    c.post("/sim/acciones", json={"accion": "preparar_traslado", "persona": "r01"})
    rod, pau = (h(login(c, e)["token"]) for e in ("rodrigo@familia.demo", "paula@losaromos.demo"))
    c.post(f"/api/personas/{uid('persona', 'r01')}/traslado", headers=rod, json={"org_destino": "los-aromos"})
    t = next(x for x in c.get("/api/orgs/los-aromos/traslados", headers=pau).json() if x["estado"] == "pendiente")
    return t["id"], rod, pau


def test_traslado_solo_a_una_cama_libre(cliente):  # noqa: F811
    t, _, pau = _pedir(cliente)
    r08 = per("r08")
    for hab, cama in ((r08.habitacion, r08.cama), ("H99", "A"), (r08.habitacion, None)):
        r = cliente.post(f"/api/traslados/{t}/aceptar", headers=pau, json={"habitacion_id": hab, "cama": cama})
        assert r.status_code == 409, r.text
    libre = cliente.get("/api/orgs/los-aromos/camas-libres", headers=pau).json()[0]
    ok = cliente.post(f"/api/traslados/{t}/aceptar", headers=pau, json={"habitacion_id": libre["habitacion"], "cama": libre["cama"]})
    assert ok.status_code == 200
    assert cliente.post(f"/api/traslados/{t}/rechazar", headers=pau).status_code == 409


def test_rechazar_traslado_avisa_a_la_familia(cliente):  # noqa: F811
    t, rod, pau = _pedir(cliente)
    assert cliente.post(f"/api/traslados/{t}/rechazar", headers=pau).status_code == 200
    assert "no aceptó el ingreso" in cliente.get("/api/notificaciones", headers=rod).text
    assert cliente.post(f"/api/traslados/{t}/rechazar", headers=pau).status_code == 409


# --- consentimiento


def test_representante_puede_volver_a_otorgar(cliente):  # noqa: F811
    cla = h(login(cliente, "claudia@familia.demo")["token"])
    url = f"/api/personas/{uid('persona', 'r08')}"
    vig = cliente.get(f"{url}/consentimientos", headers=cla).json()["vigente"]
    assert cliente.post(f"/api/consentimientos/{vig['id']}/revocar", headers=cla).status_code == 200
    assert cliente.get(url, headers=cla).status_code == 403  # los datos siguen cerrados
    d = cliente.get(f"{url}/consentimientos", headers=cla)
    assert d.status_code == 200 and d.json()["puede_editar"] and d.json()["vigente"] is None
    r = cliente.post(f"{url}/consentimientos", headers=cla, json={
        "otorgado_por": "representante", "representante": vig["representante"], "alcances": vig["alcances"]})
    assert r.status_code in (200, 201), r.text
    assert cliente.get(url, headers=cla).status_code == 200
    otra = h(login(cliente, "marta@familia.demo")["token"])
    assert cliente.get(f"{url}/consentimientos", headers=otra).status_code == 403


# --- bitácora, invitaciones y plano


def test_csv_respeta_filtros_y_no_ejecuta_formulas(cliente):  # noqa: F811
    pau = h(login(cliente, "paula@losaromos.demo")["token"])
    for tipo, imei in (("SOS", R08), ("FALL", R01)):
        cliente.post("/ingest/gcare_4g", json={"imei": imei, "type": tipo, "ts": int(AHORA.timestamp()), "data": {}})
    a = activa("r08", "R01_SOS")
    cliente.post(f"/api/alertas/{a['id']}/resolver", headers=pau, json={"tipo": "atendida", "nota": "=1+1"})

    def filas(q=""):
        return list(csv.reader(io.StringIO(cliente.get(f"/api/orgs/los-aromos/bitacora.csv{q}", headers=pau).text), delimiter=";"))[1:]

    solo = filas("?regla=R01_SOS&estado=resuelta")
    json_ = cliente.get("/api/orgs/los-aromos/bitacora?regla=R01_SOS&estado=resuelta", headers=pau).json()
    assert 0 < len(solo) == json_["resumen"]["total"] < len(filas())
    assert any("'=1+1" in f for f in solo) and not any("=1+1" in f for f in solo)


def test_invitaciones_validas(cliente):  # noqa: F811
    pau = h(login(cliente, "paula@losaromos.demo")["token"])
    url = "/api/orgs/los-aromos/invitaciones"
    base = {"email": "ana@correo.cl", "nombre": "Ana", "rol": "familiar_vinculado", "persona_id": str(uid("persona", "r01"))}
    ajena = next(str(p.id) for p in vivo.personas.values() if vivo.orgs[p.org_id].slug == "santa-clara")
    assert cliente.post(url, headers=pau, json={**base, "email": "nocorreo"}).status_code == 422
    assert cliente.post(url, headers=pau, json={**base, "persona_id": ajena}).status_code == 422
    assert cliente.post(url, headers=pau, json=base).status_code in (200, 201)
    assert cliente.post(url, headers=pau, json={**base, "email": " ANA@correo.cl"}).status_code == 409


def test_las_invitaciones_pendientes_cuentan_en_el_plan(cliente):  # noqa: F811
    rod = h(login(cliente, "rodrigo@familia.demo")["token"])
    codigos = [cliente.post("/api/orgs/fam-araya/invitaciones", headers=rod,
                            json={"email": f"a{i}@correo.cl", "nombre": "A", "rol": "cuidador_secundario"}).status_code for i in range(8)]
    assert codigos[-1] == 402 and codigos[0] != 402


@pytest.mark.parametrize("cuerpo", [
    {"plano": None}, {"plano": []}, {"zonas": "x", "pisos": 3}, {"pisos": [1], "zonas": [None]},
    {"pisos": [{"id": ["P1"]}], "zonas": [{"id": {}, "tipo": [], "piso": {}}]},
])
def test_plano_mal_formado_es_422(cliente, cuerpo):  # noqa: F811
    pau = h(login(cliente, "paula@losaromos.demo")["token"])
    sid = cliente.get("/api/orgs/los-aromos/vivo", headers=pau).json()["org"]["sitio"]["id"]
    assert cliente.put(f"/api/sitios/{sid}/plano", headers=pau, json=cuerpo).status_code == 422


def test_no_se_borra_la_pieza_de_un_residente(cliente):  # noqa: F811
    pau = h(login(cliente, "paula@losaromos.demo")["token"])
    snap = cliente.get("/api/orgs/los-aromos/vivo", headers=pau).json()
    url, plano, p = f"/api/sitios/{snap['org']['sitio']['id']}/plano", snap["plano"], per("r08")
    sin = {**plano, "zonas": [z for z in plano["zonas"] if z["id"] != p.habitacion]}
    r = cliente.put(url, headers=pau, json={"plano": sin})
    assert r.status_code == 409 and any(p.nombre_corto in e for e in r.json()["detail"]["errores"])
    sin_cama = {**plano, "zonas": [{**z, "camas": []} if z["id"] == p.habitacion else z for z in plano["zonas"]]}
    assert cliente.put(url, headers=pau, json={"plano": sin_cama}).status_code == 409
    assert cliente.put(url, headers=pau, json={"plano": plano}).status_code == 200


# --- dónde está después de cambiar de casa


def test_al_cambiar_de_casa_no_aparece_afuera(cliente):  # noqa: F811
    t, _, pau = _pedir(cliente)
    p = per("r01")  # vuelve a su casa: la última posición era de la residencia
    assert (p.zona, p.en_sitio, p.afuera_desde) == ("casa", None, None)
    casa, resi = vivo.orgs[p.org_id], next(o for o in vivo.orgs.values() if o.slug == "los-aromos")

    def loc(minutos, lat, lon):
        cliente.post("/ingest/gcare_4g", json={"imei": R01, "type": "LOC", "ts": int((AHORA + minutos * MIN).timestamp()),
                                               "data": {"lat": lat, "lon": lon, "acc_m": 5}})

    loc(-30, resi.lat, resi.lon)  # atrasada, de cuando vivía en la residencia
    assert per("r01").zona == "casa"
    loc(1, casa.lat, casa.lon)
    libre = cliente.get("/api/orgs/los-aromos/camas-libres", headers=pau).json()[0]
    mover(2 * MIN)
    cliente.post(f"/api/traslados/{t}/aceptar", headers=pau, json={"habitacion_id": libre["habitacion"], "cama": libre["cama"]})
    p = per("r01")
    assert p.zona == libre["habitacion"] and p.en_sitio is None
    mover(3 * MIN)
    loc(3, resi.lat + 0.02, resi.lon)  # una posición nueva y lejos sí cuenta
    assert per("r01").zona == "fuera"


def test_el_bloqueo_dice_si_es_representante(cliente):  # noqa: F811
    cla = h(login(cliente, "claudia@familia.demo")["token"])
    vig = cliente.get(f"/api/personas/{uid('persona', 'r08')}/consentimientos", headers=cla).json()["vigente"]
    cliente.post(f"/api/consentimientos/{vig['id']}/revocar", headers=cla)
    p = cliente.get("/api/orgs/los-aromos/vivo", headers=cla).json()["personas"][0]
    assert p["bloqueo"] == "sin_permiso" and p["es_representante"] is True


def test_plano_avisa_si_otra_persona_guardo_antes(cliente):  # noqa: F811
    pau = h(login(cliente, "paula@losaromos.demo")["token"])
    snap = cliente.get("/api/orgs/los-aromos/vivo", headers=pau).json()
    url, plano = f"/api/sitios/{snap['org']['sitio']['id']}/plano", snap["plano"]
    base = plano.get("version") or 1
    uno = cliente.put(url, headers=pau, json={"plano": plano, "base": base})
    assert uno.status_code == 200 and uno.json()["version"] == base + 1
    tarde = cliente.put(url, headers=pau, json={"plano": plano, "base": base})
    assert tarde.status_code == 409 and "Otra persona" in tarde.json()["detail"]
    assert cliente.put(url, headers=pau, json={"plano": plano, "base": base + 1}).status_code == 200


def test_plano_rechaza_medidas_absurdas_y_exterior_roto(cliente):  # noqa: F811
    pau = h(login(cliente, "paula@losaromos.demo")["token"])
    snap = cliente.get("/api/orgs/los-aromos/vivo", headers=pau).json()
    url, plano = f"/api/sitios/{snap['org']['sitio']['id']}/plano", snap["plano"]
    z, *resto = plano["zonas"]
    patio = {"id": "patio", "nombre": "Patio", "x": 0, "y": 0, "w": 5, "h": 5}
    for malo in (
        {**plano, "zonas": [{**z, "w": 1e6}, *resto]},
        {**plano, "zonas": [{**z, "x": -9999}, *resto]},
        {**plano, "exterior": [{**patio, "h": 100000}]},
        {**plano, "exterior": [{"id": "patio"}]},
        {**plano, "exterior": "patio"},
    ):
        assert cliente.put(url, headers=pau, json={"plano": malo}).status_code == 422


# --- simulador y datos de ejemplo


async def test_un_paso_roto_no_deja_relojes_callados():
    from vesta_sim.escenarios import Escenario, ejecutar

    hechas = []

    class Tr:
        def ahora(self):
            return AHORA

        async def accion(self, paso):
            hechas.append((paso["accion"], paso.get("imei")))

        async def enviar(self, *_):
            raise RuntimeError("sin red")

    esc = Escenario("X", "", "eleam", "org-los-aromos", "", "", esperado=[], pasos=[
        {"t": 0, "accion": "silenciar", "imei": R01},
        {"t": 0, "fuente": "gcare_4g", "imei": R01, "type": "HR", "data": {"bpm": 70}},
    ])
    with pytest.raises(RuntimeError):
        await ejecutar(esc, Tr(), {R01: None})
    assert hechas == [("silenciar", R01), ("reanudar", R01)]


async def test_un_escenario_cancelado_no_ejecuta_mas_pasos():
    import asyncio

    from vesta_sim.escenarios import esperar_hasta

    class Tr:
        def ahora(self):
            return AHORA

    corte = asyncio.Event()
    corte.set()
    assert not await esperar_hasta(Tr(), AHORA - MIN, corte)


def test_bateria_sin_pasos_no_borra_los_pasos_del_dia():
    from vesta_sim.payloads import g4_lk

    assert "*LK,,0,50]" in g4_lk("8600000001", None, 50) and "*LK,0,0,]" in g4_lk("8600000001", 0, None)


@pytest.mark.parametrize("plano", [{}, {"pisos": [], "zonas": []}, {"pisos": None, "zonas": None, "exterior": None}])
def test_geometria_con_plano_a_medio_armar(plano):
    from vesta_sim import geo

    geo.centro_plano(plano)
