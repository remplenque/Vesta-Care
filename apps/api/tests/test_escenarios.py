"""Escenarios S01–S11 de punta a punta en el backend (adaptadores → reglas → estado en vivo).

El reloj avanza a pasos deterministas en vez de esperar tiempo real: cada paso del YAML se entrega en su
instante virtual exacto y el vigilante corre cada 30 s virtuales entre pasos.
"""

from __future__ import annotations

from datetime import datetime, timedelta

import pytest
from sqlalchemy import func, select
from vesta.core.tiempo import ahora, reloj, tz_local
from vesta.domain.models import Auditoria, Evento, Notificacion, uid
from vesta.ingest.pipeline import candado, ingerir
from vesta.live.estado import vivo
from vesta.rules import motor
from vesta.sim_control import control
from vesta_sim import generador as gen
from vesta_sim.escenarios import construir, offset_s
from vesta_sim.motor import GeneradorBase, perfil_desde_api


@pytest.fixture
async def sim(listo):
    control.cargar()
    yield listo
    await control.detener()


async def tick(db) -> None:
    async with candado:
        async with db.sessionmaker()() as s:
            await motor.tick(s)
            await s.commit()
        await vivo.emitir_pendientes()


async def avanzar_hasta(db, destino: datetime, paso_s: float = 30) -> None:
    while ahora() < destino:
        reloj().fijar(min(destino, ahora() + timedelta(seconds=paso_s)))
        await tick(db)


async def correr(db, eid: str, hasta: str | None = None, observar=None) -> datetime:
    esc = control.escenarios[eid]
    if esc.hora_virtual_inicio:
        await control.saltar(reloj().proxima_hora_local(esc.hora_virtual_inicio))
    inicio = ahora()
    sitios = control.sitios()
    for paso in sorted(esc.pasos, key=lambda p: offset_s(p.get("t", 0))):
        await avanzar_hasta(db, inicio + timedelta(seconds=offset_s(paso.get("t", 0))))
        if "accion" in paso:
            await control.accion(paso)
        else:
            clave = str(paso.get("imei") or paso.get("device_id"))
            fuente, payload = construir(paso, ahora(), sitios[clave])
            await ingerir(fuente, payload)
        if observar:
            observar(paso, inicio)
    await avanzar_hasta(db, inicio + timedelta(seconds=offset_s(hasta) if hasta else esc.duracion_s))
    return inicio


def activa(ref: str, regla: str):
    return vivo.alerta_activa(uid("persona", ref), regla)


async def test_s01_dia_normal_sin_criticas(sim):
    """S01: el generador base corre 1 h virtual y no produce alertas críticas."""
    await control.saltar(reloj().proxima_hora_local("10:00"))
    criticas_antes = sum(a["severidad"] == "critica" for a in vivo.alertas.values())
    gen = GeneradorBase(lambda f, pl: ingerir(f, pl))
    gen.cargar_perfiles(control.perfiles())
    fin = ahora() + timedelta(hours=1)
    enviados = 0
    while ahora() < fin:
        reloj().fijar(ahora() + timedelta(seconds=20))
        enviados += await gen.paso(ahora(), 60)
        await tick(sim)
    assert enviados > 300
    assert sum(a["severidad"] == "critica" for a in vivo.alertas.values()) == criticas_antes
    estados = {vivo.estado(p) for p in vivo.personas.values() if vivo.orgs[p.org_id].slug == "los-aromos"}
    assert "critica" not in estados


async def test_s02_caida_nocturna_escala_y_avisa_a_claudia(sim):
    await correr(sim, "S02", hasta="+5m")
    a = activa("r08", "R02_CAIDA")
    assert a["severidad"] == "critica" and a["zona"] == "H4" and a["escalada_en"] is not None
    abierta = datetime.fromisoformat(a["abierta_en"])
    escalada = datetime.fromisoformat(a["escalada_en"])
    assert timedelta(minutes=3) <= escalada - abierta < timedelta(minutes=3, seconds=31)
    async with sim.sessionmaker()() as s:
        notifs = {(u, t) for u, t in (await s.execute(select(Notificacion.usuario_id, Notificacion.tipo))).all()}
        cuerpo = await s.scalar(select(Notificacion.cuerpo).where(
            Notificacion.usuario_id == uid("usuario", "claudia@familia.demo"), Notificacion.tipo == "familia"))
    assert (uid("usuario", "paula@losaromos.demo"), "escalamiento") in notifs
    assert (uid("usuario", "claudia@familia.demo"), "familia") in notifs
    # nadie la ha reconocido: el aviso no puede decir que ya la atienden
    assert a["estado"] == "abierta" and "atendiendo" not in cuerpo
    assert vivo.alerta_para("familiar_vinculado", uid("usuario", "claudia@familia.demo"), a) is not None


async def test_s03_fuga_por_el_patio(sim):
    await correr(sim, "S03")
    a = activa("r02", "R03_FUGA")
    assert a["severidad"] == "critica" and a["zona"] == "fuera"
    p = vivo.personas[uid("persona", "r02")]
    assert p.en_sitio is False and p.lat is not None  # última posición para el mini-mapa


async def test_s04_reloj_descargado(sim):
    await correr(sim, "S04")
    assert activa("r07", "R09_BATERIA")["severidad"] == "atencion"
    assert activa("r07", "R08_SIN_DATOS") is not None
    assert vivo.estado(vivo.personas[uid("persona", "r07")]) == "sin_datos"


async def test_s05_fc_alta_recien_a_los_10_min(sim):
    momentos: dict[str, bool] = {}

    def observar(paso, inicio):
        momentos[paso["t"]] = activa("r03", "R05_FC_ALTA") is not None

    await correr(sim, "S05", observar=observar)
    assert momentos["+8m"] is False and momentos["+10m"] is True
    assert activa("r03", "R05_FC_ALTA")["severidad"] == "atencion"


async def test_s06_consentimiento_revocado(sim):
    pid = uid("persona", "r10")
    inicio = await correr(sim, "S06")
    async with sim.sessionmaker()() as s:
        rechazos = (await s.execute(select(func.count()).select_from(Auditoria).where(
            Auditoria.persona_id == pid, Auditoria.accion == "evento_rechazado_consentimiento",
            Auditoria.ts >= inicio))).scalar_one()
        posiciones = (await s.execute(select(Evento.ts).where(Evento.persona_id == pid, Evento.tipo == "ubicacion",
                                                              Evento.ts >= inicio))).scalars().all()
    assert rechazos >= 2
    assert len(posiciones) == 1 and posiciones[0] < inicio + timedelta(seconds=60)  # solo la previa a revocar
    d = vivo.persona_dict(vivo.personas[pid])
    assert d["ubicacion_autorizada"] is False and d["zona"] is None and d["fc"] == 76


async def test_s07_lote_con_retraso(sim):
    await correr(sim, "S07")
    p = vivo.personas[uid("persona", "f01")]
    assert p.latencia_s == pytest.approx(25 * 60, abs=1)  # el lote llegó con 25 min de retraso
    d = vivo.persona_dict(p)
    edad = ahora() - datetime.fromisoformat(d["datos_hasta"])
    assert timedelta(minutes=25) <= edad <= timedelta(minutes=31)


async def test_s08_sale_y_vuelve(sim):
    estados = []

    def observar(paso, inicio):
        p = vivo.personas[uid("persona", "f02")]
        estados.append((p.en_sitio, p.afuera_desde))

    await correr(sim, "S08", observar=observar)
    salida = next(d for dentro, d in estados if dentro is False)
    assert salida.astimezone(tz_local()).strftime("%H:%M") == "10:42"
    p = vivo.personas[uid("persona", "f02")]
    assert p.en_sitio is True and vivo.persona_dict(p)["ubicacion_resumen"] == "en_casa"
    assert activa("f02", "R04_SALIDA") is None  # se cerró sola al volver


async def test_s09_sos_de_elena(sim):
    await correr(sim, "S09")
    a = activa("f03", "R01_SOS")
    assert a["severidad"] == "critica" and a["detalle"]["lat"] is not None
    assert a["escalada_en"] is None  # Familia: no escala a una dirección


async def test_s10_prepara_traslado(sim):
    await correr(sim, "S10", hasta="+1s")
    p = vivo.personas[uid("persona", "r01")]
    assert vivo.orgs[p.org_id].slug == "fam-araya" and p.habitacion is None
    assert vivo.vinculos_de(p.id) == []


async def test_s11_recorrido_con_beacons(sim):
    zonas: list[str] = []

    def observar(paso, inicio):
        if "beacon" in paso:
            zonas.append(vivo.personas[uid("persona", "s03")].zona)

    await correr(sim, "S11", observar=observar)
    assert zonas == ["S102", "PAS1", "COM", "PAS1", "S102"]


async def test_bateria_simulada_entre_0_y_100(sim):
    base = ahora()
    for d in control.perfiles():
        p = perfil_desde_api(d, 42)
        valores = [gen.bateria(p, base + timedelta(minutes=15 * i)) for i in range(4 * 24 * 7)]
        assert 0 <= min(valores) and max(valores) <= 100, p.ref
