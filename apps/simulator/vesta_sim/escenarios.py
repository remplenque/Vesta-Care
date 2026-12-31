"""Intérprete de escenarios S01–S11 (`seed/escenarios/*.yaml`).

Un escenario es una lista de pasos con un desfase en hora virtual (`t: "+90s"`). Cada paso es un payload de
reloj (por fuente) o una acción (`silenciar`, `reanudar`, `consentimiento`, `preparar_traslado`). El
`Transporte` decide cómo se entrega: por red (proceso simulador) o en el mismo proceso (respaldo de la API).
"""

from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Protocol

import yaml

from . import geo
from . import payloads as pl

_OFFSET = re.compile(r"^\+?(\d+(?:\.\d+)?)\s*(s|m|h)$")


def offset_s(texto: str | int | float) -> float:
    if isinstance(texto, int | float):
        return float(texto)
    m = _OFFSET.match(str(texto).strip())
    if not m:
        raise ValueError(f"desfase inválido: {texto!r}")
    n, u = float(m[1]), m[2]
    return n * {"s": 1, "m": 60, "h": 3600}[u]


@dataclass
class Escenario:
    id: str
    nombre: str
    modo: str
    org: str
    descripcion: str
    criterio: str
    pasos: list[dict[str, Any]]
    esperado: list[dict[str, Any]]
    velocidad: int = 10
    duracion_s: float = 300
    hora_virtual_inicio: str | None = None
    interactivo: bool = False
    instrucciones: list[str] = field(default_factory=list)

    def resumen(self) -> dict[str, Any]:
        return {
            "id": self.id, "nombre": self.nombre, "modo": self.modo, "org": self.org, "descripcion": self.descripcion,
            "criterio": self.criterio, "velocidad": self.velocidad, "duracion_s": self.duracion_s,
            "hora_virtual_inicio": self.hora_virtual_inicio, "interactivo": self.interactivo,
            "instrucciones": self.instrucciones, "esperado": self.esperado, "n_pasos": len(self.pasos),
        }


def cargar_escenarios(directorio: str | Path) -> dict[str, Escenario]:
    out: dict[str, Escenario] = {}
    for f in sorted(Path(directorio).glob("S*.yaml")):
        d = yaml.safe_load(f.read_text(encoding="utf-8"))
        out[d["id"]] = Escenario(
            id=d["id"], nombre=d["nombre"], modo=d.get("modo", ""), org=d["org"], descripcion=d.get("descripcion", ""),
            criterio=d.get("criterio", ""), pasos=list(d.get("pasos") or []), esperado=list(d.get("esperado") or []),
            velocidad=int(d.get("velocidad", 10)), duracion_s=offset_s(d.get("duracion", "+5m")),
            hora_virtual_inicio=d.get("hora_virtual_inicio"), interactivo=bool(d.get("interactivo", False)),
            instrucciones=list(d.get("instrucciones") or []),
        )
    return out


class Transporte(Protocol):
    def ahora(self) -> datetime: ...

    async def enviar(self, fuente: str, payload: dict[str, Any] | bytes) -> None: ...

    async def accion(self, datos: dict[str, Any]) -> None: ...


@dataclass
class Sitio:
    lat: float
    lon: float


def construir(paso: dict[str, Any], ahora: datetime, sitio: Sitio) -> tuple[str, dict[str, Any] | bytes]:
    """Paso de escenario → (fuente, payload del proveedor)."""
    fuente = paso["fuente"]

    def pos(p: dict[str, Any] | list | None) -> tuple[float, float] | None:
        if p is None:
            return None
        dx, dy = p if isinstance(p, list) else p["pos_m"]
        return geo.offset_a_latlon(sitio.lat, sitio.lon, dx, dy)

    if fuente == "gcare_4g":
        # YAML 1.1 lee `on:` como True: se normaliza a texto.
        data = {("on" if k is True else "off" if k is False else str(k)): v for k, v in (paso.get("data") or {}).items()}
        if (ll := pos(paso.get("pos_m"))) is not None:
            data["lat"], data["lon"] = ll
        if "acc_m" in paso:
            data["acc_m"] = paso["acc_m"]
        if "beacon" in paso:
            data["beacon"] = paso["beacon"]
        return fuente, pl.gcare(str(paso["imei"]), paso["type"], ahora, **data)

    if fuente == "generic_4g":
        imei, cmd = str(paso["imei"]), paso["cmd"]
        ll = pos(paso.get("pos_m"))
        if cmd == "UD":
            assert ll is not None
            t = pl.g4_ud(imei, ahora, ll[0], ll[1], paso.get("acc_m", 10))
        elif cmd == "AL":
            t = pl.g4_al(imei, ahora, ll[0] if ll else None, ll[1] if ll else None, paso.get("alarma", "SOS"))
        elif cmd == "bphrt":
            t = pl.g4_fc(imei, paso["bpm"])
        elif cmd == "LK":
            t = pl.g4_lk(imei, paso.get("pasos"), paso.get("bateria"))
        else:
            t = pl.trama(imei, paso["contenido"])
        return fuente, t.encode()

    lote = paso.get("lote") or {}
    retraso = timedelta(minutes=float(paso.get("retraso_min", 0)))
    ventana = float(paso.get("ventana_min", 15))
    fin = ahora - retraso
    fc_val = lote.get("fc")
    fcs = fc_val if isinstance(fc_val, list) else ([fc_val] if fc_val is not None else [])
    fc = list(zip(pl.repartir(fin, ventana, len(fcs)), fcs, strict=True)) if fcs else None
    spo2 = [(fin, float(lote["spo2"]))] if "spo2" in lote else None
    pasos = [(fin - timedelta(minutes=ventana), fin, int(lote["pasos"]))] if "pasos" in lote else None
    ubic = lote.get("ubicacion")
    ll = None
    if ubic == "casa":
        ll = (sitio.lat, sitio.lon)
    elif isinstance(ubic, dict):
        ll = pos(ubic)
    did = str(paso["device_id"])
    if fuente == "health_connect":
        return fuente, pl.health_connect(did, ahora, fc=fc, spo2=spo2, pasos=pasos,
                                         ubicacion=(fin, ll[0], ll[1], 15.0) if ll else None)
    if fuente == "healthkit":
        return fuente, pl.healthkit(did, fc=fc, spo2=spo2, pasos=pasos, ubicacion=(fin, ll[0], ll[1]) if ll else None)
    raise ValueError(f"fuente desconocida: {fuente}")


async def esperar_hasta(tr: Transporte, destino: datetime, cancelado: asyncio.Event | None = None) -> bool:
    """Espera (en tiempo real) a que la hora virtual llegue a `destino`. Respeta pausas y cambios de velocidad."""
    while not (cancelado is not None and cancelado.is_set()):
        if tr.ahora() >= destino:
            return True
        await asyncio.sleep(0.05)
    return False


async def ejecutar(esc: Escenario, tr: Transporte, sitios: dict[str, Sitio], inicio: datetime | None = None,
                   cancelado: asyncio.Event | None = None, al_paso=None, omitir: int = 0) -> None:
    """Ejecuta los pasos en orden. `sitios` mapea IMEI / device_id → sitio (para convertir `pos_m`).

    `omitir` salta los primeros pasos (ya ejecutados por otra instancia de la API que se apagó a mitad).
    """
    inicio = inicio or tr.ahora()
    pasos = sorted(enumerate(esc.pasos), key=lambda x: (offset_s(x[1].get("t", 0)), x[0]))
    silenciados: list[dict[str, Any]] = []
    try:
        for n, (i, paso) in enumerate(pasos):
            if n < omitir:
                if paso.get("accion") == "silenciar":
                    silenciados.append(paso)
                continue
            if not await esperar_hasta(tr, inicio + timedelta(seconds=offset_s(paso.get("t", 0))), cancelado):
                break
            if "accion" in paso:
                await tr.accion(paso)
                if paso["accion"] == "silenciar":
                    silenciados.append(paso)
            else:
                clave = str(paso.get("imei") or paso.get("device_id"))
                fuente, payload = construir(paso, tr.ahora(), sitios[clave])
                await tr.enviar(fuente, payload)
            if al_paso:
                al_paso(i, paso)
    except Exception:
        # Un paso roto no puede dejar relojes callados: aparecerían "sin datos" para siempre.
        for s in silenciados:
            await tr.accion({**s, "accion": "reanudar"})
        raise
    if await esperar_hasta(tr, inicio + timedelta(seconds=esc.duracion_s), cancelado):
        for s in silenciados:
            await tr.accion({**s, "accion": "reanudar"})
