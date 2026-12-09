"""Normalizador (sección 4.2): dispositivo → persona, unidades, zona y transiciones de geocerca.

No decide alertas. Todo lo que hace es determinista dado el estado en vivo de la persona.
"""

from __future__ import annotations

from vesta_sim import geo

from ..domain.catalogo import UNIDADES
from ..domain.schemas import EventoCrudoNormalizable
from ..live.estado import OrgInfo, PersonaVivo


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

    Devuelve tuplas (evento, zona, dentro_de_la_geocerca).
    """
    if ev.valor is not None and ev.subtipo in UNIDADES:
        ev.unidad = UNIDADES[ev.subtipo]
    if ev.subtipo == "spo2" and ev.valor is not None and ev.valor <= 1.0:
        ev.valor = round(ev.valor * 100, 1)  # fracción → %
    zona, dentro = zona_para(org, p, ev)
    out: list[tuple[EventoCrudoNormalizable, str | None, bool | None]] = [
        (ev, zona if ev.tipo in ("ubicacion", "alerta") else None, dentro)
    ]
    if dentro is not None and p.en_sitio is not None and dentro != p.en_sitio:
        sub = "entra_geocerca" if dentro else "sale_geocerca"
        derivado = ev.model_copy(update={"tipo": "ubicacion", "subtipo": sub, "id_externo": f"{ev.id_externo}:{sub}",
                                         "valor": None, "unidad": None})
        out.append((derivado, zona, dentro))
    return out
