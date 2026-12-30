"""Normalizador (sección 4.2): dispositivo → persona, unidades, zona y transiciones de geocerca.

No decide alertas. Todo lo que hace es determinista dado el estado en vivo de la persona.
"""

from __future__ import annotations

from datetime import datetime, timedelta

from vesta_sim import geo

from ..core.tiempo import reloj
from ..domain.catalogo import RANGOS_POSIBLES, UNIDADES
from ..domain.schemas import EventoCrudoNormalizable
from ..live.estado import OrgInfo, PersonaVivo


def limpiar(ev: EventoCrudoNormalizable) -> bool:
    """Falso si la lectura es imposible y hay que descartarla. Un SOS o una caída nunca se descartan: se corrigen."""
    if ev.lat is not None or ev.lon is not None:
        ok = ev.lat is not None and ev.lon is not None and abs(ev.lat) <= 90 and abs(ev.lon) <= 180
        if not ok:
            ev.lat = ev.lon = ev.precision_m = None
            if ev.tipo == "ubicacion" and not ev.beacon:
                return False
    # Tolera el desfase normal entre relojes (5 min; con la demo acelerada, en tiempo virtual).
    if ev.ts > ev.recibido_en + timedelta(minutes=5) * max(1, reloj().velocidad):
        if ev.tipo != "alerta":
            return False
        ev.ts = ev.recibido_en
    rango = RANGOS_POSIBLES.get(ev.subtipo)
    return ev.valor is None or rango is None or rango[0] <= ev.valor <= rango[1]


def es_atrasada(p: PersonaVivo, ts: datetime) -> bool:
    """¿La posición es más vieja que la última conocida, o de antes de que viviera aquí?"""
    return any(t is not None and ts < t for t in (p.pos_ts, p.en_org_desde))


def zona_para(org: OrgInfo, p: PersonaVivo, ev: EventoCrudoNormalizable) -> tuple[str | None, bool | None]:
    """Devuelve (zona, dentro_de_la_geocerca). `None` en dentro = el evento no trae posición."""
    if ev.beacon and org.usa_beacons:
        z = org.beacons.get(ev.beacon)
        if z is not None:
            return z, True
    if ev.lat is None or ev.lon is None:
        return None, None
    dentro = geo.dentro_geocerca(org.geocerca, org.lat, org.lon, ev.lat, ev.lon)
    if not dentro:
        return "fuera", False
    if not org.es_eleam:
        return "casa", True
    # ELEAM Base (2.5D): el GPS no distingue piezas; la persona se muestra en su habitación (10.1).
    # ELEAM Pro: conserva la última zona por beacon mientras siga dentro.
    if org.usa_beacons and p.zona and p.zona != "fuera":
        return p.zona, True
    return p.habitacion, True


def normalizar(org: OrgInfo, p: PersonaVivo,
               ev: EventoCrudoNormalizable) -> list[tuple[EventoCrudoNormalizable, str | None, bool | None]]:
    """Unidades, zona y, si cruza la geocerca, un evento derivado `entra_geocerca` / `sale_geocerca`.

    Devuelve tuplas (evento, zona, dentro_de_la_geocerca); ninguna si la lectura es imposible.
    """
    if ev.valor is not None and ev.subtipo in UNIDADES:
        ev.unidad = UNIDADES[ev.subtipo]
    if ev.subtipo == "spo2" and ev.valor is not None and 0 < ev.valor <= 1.0:
        ev.valor = round(ev.valor * 100, 1)  # fracción → %
    if not limpiar(ev):
        return []
    zona, dentro = zona_para(org, p, ev)
    out: list[tuple[EventoCrudoNormalizable, str | None, bool | None]] = [
        (ev, zona if ev.tipo in ("ubicacion", "alerta") else None, dentro)
    ]
    # Una posición atrasada no dice que la persona acabe de entrar o salir.
    atrasada = es_atrasada(p, ev.ts)
    if not atrasada and dentro is not None and p.en_sitio is not None and dentro != p.en_sitio:
        sub = "entra_geocerca" if dentro else "sale_geocerca"
        derivado = ev.model_copy(update={"tipo": "ubicacion", "subtipo": sub, "id_externo": f"{ev.id_externo}:{sub}",
                                         "valor": None, "unidad": None})
        out.append((derivado, zona, dentro))
    return out
