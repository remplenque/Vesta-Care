"""Lectura de los YAML de seed/ (organizaciones, personas, planos) y armado de perfiles del generador."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

from .generador import Perfil


@lru_cache
def cargar(seed_dir: str) -> dict[str, Any]:
    d = Path(seed_dir)
    orgs = yaml.safe_load((d / "organizaciones.yaml").read_text(encoding="utf-8"))["organizaciones"]
    personas = yaml.safe_load((d / "personas.yaml").read_text(encoding="utf-8"))["personas"]
    usuarios = yaml.safe_load((d / "usuarios.yaml").read_text(encoding="utf-8"))
    planos: dict[str, dict] = {}
    for o in orgs:
        nombre = o["sitio"].get("plano")
        if nombre:
            planos[o["id"]] = json.loads((d / "planos" / nombre).read_text(encoding="utf-8"))
    return {"organizaciones": orgs, "personas": personas, "usuarios": usuarios, "planos": planos}


def org_por_id(datos: dict[str, Any], org_id: str) -> dict[str, Any]:
    return next(o for o in datos["organizaciones"] if o["id"] == org_id)


def perfiles(seed_dir: str, seed: int = 42) -> dict[str, Perfil]:
    """Un perfil por persona con reloj (24 de 25)."""
    datos = cargar(str(seed_dir))
    out: dict[str, Perfil] = {}
    for p in datos["personas"]:
        disp = p.get("dispositivo")
        if not disp:
            continue
        org = org_por_id(datos, p["org"])
        sim = p.get("sim") or {}
        out[p["ref"]] = Perfil(
            ref=p["ref"],
            org_tipo=org["tipo"],
            fuente=disp["fuente"],
            dispositivo=str(disp["id_externo"]),
            movilidad=p.get("movilidad", "autovalente"),
            flags=list(p.get("flags") or []),
            sitio_lat=org["sitio"]["lat"],
            sitio_lon=org["sitio"]["lon"],
            plano=datos["planos"].get(p["org"]),
            habitacion=p.get("habitacion"),
            beacons=org.get("plan") == "eleam_pro",
            sin_senal_min=int(sim.get("sin_senal_min", 0)),
            noches_sueno_corto=int(sim.get("noches_sueno_corto", 0)),
            seed=seed,
            extra={"org": p["org"], "geocerca": org["sitio"]["geocerca"]},
        )
    return out
