"""Relevo del estado en vivo entre instancias de la API (vesta/coordinacion.py, D-046).

Sin Postgres a mano se prueba lo que no depende de LISTEN/NOTIFY: lo que una instancia publica se puede
aplicar en otra y deja el mismo estado, y los avisos caben en un NOTIFY.
"""

from __future__ import annotations

import asyncio
import json
from datetime import timedelta

from vesta.coordinacion import MAX_NOTIFY, Coordinador, _json
from vesta.core.tiempo import RelojVirtual
from vesta.live.estado import EstadoVivo, persona_a_json, persona_desde_json, vivo
from vesta.sim_control import control


async def test_persona_ida_y_vuelta(listo):
    for p in vivo.personas.values():
        d = json.loads(_json(persona_a_json(p)))
        assert persona_desde_json(d) == p


async def test_relevo_aplica_persona_alerta_y_plano(listo, ahora_fijo):
    p = next(x for x in vivo.personas.values() if x.dispositivo_id is not None)
    otra = EstadoVivo()
    async with listo.sessionmaker()() as s:
        await otra.cargar(s)

    # La instancia que ingiere cambia la persona y abre una alerta.
    p.fc, p.fc_ts, p.zona = 131.0, ahora_fijo, "comedor"
    p.alcances = p.alcances - {"ubicacion"}
    alerta = {"id": "6f1c2f0e-1111-4a3b-9c1d-000000000001", "persona_id": str(p.id), "organizacion_id": str(p.org_id),
              "severidad": "critica", "estado": "abierta", "abierta_en": ahora_fijo.isoformat(), "escalada_en": None,
              "regla": "R02_CAIDA", "titulo": "Posible caída"}
    pend = [(p.org_id, {"t": "persona_estado", "persona_id": str(p.id)}, p.id),
            (p.org_id, {"t": "persona_estado", "persona_id": str(p.id)}, p.id),
            (p.org_id, {"t": "alerta", "accion": "abierta", "alerta": alerta}, p.id)]
    items = json.loads(json.dumps(vivo.relevo(pend)))
    assert len(items) == 2  # persona_estado repetido se colapsa

    recargar, mensajes = otra.aplicar_relevo(items)
    assert not recargar
    assert len(mensajes) == 2
    q = otra.personas[p.id]
    assert (q.fc, q.fc_ts, q.zona, q.alcances) == (131.0, ahora_fijo, "comedor", p.alcances)
    assert otra.dispositivo(p.fuente, p.id_externo) == (p.dispositivo_id, p.id)
    assert str(p.id) in {a["persona_id"] for a in otra.alertas.values()}

    # Resolver la alerta en otra instancia la saca de las activas.
    resuelta = {**alerta, "estado": "resuelta"}
    otra.aplicar_relevo([{"o": str(p.org_id), "p": str(p.id), "m": {"t": "alerta", "accion": "resuelta",
                                                                      "alerta": resuelta}}])
    assert not any(a["id"] == alerta["id"] for a in otra.alertas.values())


async def test_mensajes_estructurales_piden_recarga(listo):
    for t in ("reset", "recargar", "traslado", "_recargar"):
        recargar, _ = EstadoVivo().aplicar_relevo([{"o": None, "p": None, "m": {"t": t}}])
        assert recargar, t


async def test_avisos_caben_en_un_notify(listo):
    """Muchas personas a la vez se reparten en varios NOTIFY de menos de 8000 bytes."""
    c = Coordinador()
    c.salida = asyncio.Queue()
    pend = [(p.org_id, {"t": "persona_estado", "persona_id": str(p.id)}, p.id) for p in vivo.personas.values()]
    crudo = {"t": "_crudo", "item": {"fuente": "health_connect", "payload": {"x": "y" * 20_000}}, "latencias": [1.0]}
    c._publicar([*vivo.relevo(pend), crudo])
    assert c.salida.qsize() > 1
    vistos = 0
    while not c.salida.empty():
        txt = c.salida.get_nowait()
        assert len(txt.encode()) < MAX_NOTIFY
        d = json.loads(txt)
        assert d["i"] == c.id
        vistos += len(d["k"])
    assert vistos == len(pend) + 1


def test_reloj_y_control_viajan_por_la_base(ahora_fijo):
    r = RelojVirtual()
    r.fijar(ahora_fijo)
    r.set_velocidad(60)
    copia = RelojVirtual()
    copia.importar(json.loads(json.dumps(r.exportar())))
    assert abs(copia.ahora() - r.ahora()) < timedelta(seconds=1)
    assert (copia.velocidad, copia.version) == (60, r.version)

    antes = control.exportar()
    try:
        control.silenciados = {"860000000000001"}
        control.activo = {"id": "S02", "inicio": ahora_fijo.isoformat(), "hechos": 3, "modo": "local"}
        d = json.loads(json.dumps(control.exportar()))
        control.silenciados, control.activo = set(), None
        control.importar(d)
        assert control.silenciados == {"860000000000001"}
        assert control.activo["hechos"] == 3
    finally:
        control.importar(antes)
