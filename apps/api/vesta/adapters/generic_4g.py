# SUPUESTO: formato simulado, validar con proveedor
"""Adaptador `generic_4g`: tramas de texto por TCP (sección 6.3 b), inspiradas en el protocolo común
de relojes 4G y simplificadas.

    [3G*860000000000205*0011*LK,4520,0,76]                                           heartbeat: pasos, -, batería
    [3G*860000000000205*004A*UD,091226,031205,A,-33.45601,S,-70.59702,W,0.0,0,8]     posición
    [3G*860000000000205*0036*AL,091226,031205,A,-33.45601,S,-70.59702,W,SOS]         alarma: SOS | FALL
    [3G*860000000000205*000C*bphrt,88]                                               FC

`LEN` son 4 dígitos hexadecimales con el largo del contenido. Los ejemplos de la spec no cuadran con su
contenido, así que el framer delimita por corchetes y trata LEN como informativo (DECISIONES.md D-004).
Las tramas pueden llegar fragmentadas o concatenadas en el mismo paquete TCP: `extraer_tramas` es puro
y devuelve el resto incompleto para el siguiente paquete.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from ..domain.schemas import EventoCrudoNormalizable
from .base import AdaptadorError, num, registrar

# SUPUESTO: formato simulado, validar con proveedor
_TRAMA = re.compile(r"\[(?P<fab>[0-9A-Za-z]{2})\*(?P<imei>\d{6,20})\*(?P<len>[0-9A-Fa-f]{4})\*(?P<contenido>[^\[\]]*)\]")
MAX_BUFFER = 64 * 1024


@dataclass(frozen=True)
class Trama:
    fabricante: str
    imei: str
    largo_declarado: int
    contenido: str

    @property
    def largo_ok(self) -> bool:
        return self.largo_declarado == len(self.contenido.encode())

    @property
    def texto(self) -> str:
        return f"[{self.fabricante}*{self.imei}*{self.largo_declarado:04X}*{self.contenido}]"


def construir_trama(imei: str, contenido: str, fabricante: str = "3G") -> str:
    """Arma una trama con LEN correcto (lo usa el simulador)."""
    return f"[{fabricante}*{imei}*{len(contenido.encode()):04X}*{contenido}]"


def extraer_tramas(buffer: bytes) -> tuple[list[Trama], bytes]:
    """Separa tramas completas del buffer. Devuelve (tramas, resto_incompleto). Función pura."""
    tramas: list[Trama] = []
    texto = buffer.decode("ascii", errors="replace")
    pos = 0
    while True:
        ini = texto.find("[", pos)
        if ini == -1:
            return tramas, b""  # basura sin inicio de trama: se descarta
        fin = texto.find("]", ini)
        if fin == -1:
            resto = texto[ini:].encode("ascii", errors="replace")
            if len(resto) > MAX_BUFFER:
                return tramas, b""
            return tramas, resto
        # Si hay un "[" antes del "]", la trama anterior venía rota: se reinicia desde ahí.
        otro = texto.find("[", ini + 1, fin)
        if otro != -1:
            pos = otro
            continue
        m = _TRAMA.fullmatch(texto[ini : fin + 1])
        if m:
            tramas.append(
                Trama(
                    fabricante=m["fab"],
                    imei=m["imei"],
                    largo_declarado=int(m["len"], 16),
                    contenido=m["contenido"],
                )
            )
        pos = fin + 1


def _fecha_hora(ddmmyy: str, hhmmss: str) -> datetime:
    # SUPUESTO: fecha y hora en UTC, formato DDMMYY y HHMMSS
    if not (re.fullmatch(r"\d{6}", ddmmyy) and re.fullmatch(r"\d{6}", hhmmss)):
        raise AdaptadorError(f"fecha/hora inválida: {ddmmyy} {hhmmss}")
    try:
        return datetime(
            2000 + int(ddmmyy[4:6]),
            int(ddmmyy[2:4]),
            int(ddmmyy[0:2]),
            int(hhmmss[0:2]),
            int(hhmmss[2:4]),
            int(hhmmss[4:6]),
            tzinfo=UTC,
        )
    except ValueError as e:
        raise AdaptadorError(f"fecha/hora inválida: {ddmmyy} {hhmmss}") from e


def _coord(valor: str, hemisferio: str, campo: str) -> float:
    v = abs(num(valor, campo))
    return -v if hemisferio.upper() in ("S", "W") else v


class Generic4G:
    fuente = "generic_4g"

    def parse(self, payload: bytes | dict, recibido_en: datetime) -> list[EventoCrudoNormalizable]:
        """Interpreta todas las tramas completas del payload (el resto incompleto se ignora)."""
        if isinstance(payload, dict):
            payload = str(payload.get("tramas", "")).encode()
        tramas, _ = extraer_tramas(bytes(payload))
        out: list[EventoCrudoNormalizable] = []
        for t in tramas:
            out.extend(self.parse_trama(t, recibido_en))
        return out

    def parse_trama(self, t: Trama, recibido_en: datetime) -> list[EventoCrudoNormalizable]:
        # SUPUESTO: formato simulado, validar con proveedor
        partes = t.contenido.split(",")
        cmd = partes[0]
        crudo: dict[str, Any] = {"trama": t.texto, "largo_ok": t.largo_ok}
        base: dict[str, Any] = {
            "fuente": self.fuente,
            "dispositivo_externo": t.imei,
            "recibido_en": recibido_en,
            "crudo": crudo,
        }
        clave = f"{t.imei}:{cmd}:{recibido_en.isoformat()}:{t.contenido}"

        def ev(tipo: str, subtipo: str, sufijo: str, **kw: Any) -> EventoCrudoNormalizable:
            datos = {**base, "tipo": tipo, "subtipo": subtipo, "id_externo": f"{clave}:{sufijo}", **kw}
            datos.setdefault("ts", recibido_en)
            return EventoCrudoNormalizable(**datos)

        if cmd == "LK":
            eventos = [ev("dispositivo", "heartbeat", "hb")]
            if len(partes) >= 2 and partes[1] != "":
                eventos.append(ev("actividad", "pasos", "pasos", valor=num(partes[1], "pasos"), unidad="pasos"))
            if len(partes) >= 4 and partes[3] != "":
                eventos.append(ev("dispositivo", "bateria", "bat", valor=num(partes[3], "bateria"), unidad="%"))
            return eventos
        if cmd in ("UD", "AL"):
            if len(partes) < 8:
                raise AdaptadorError(f"{cmd} incompleta: {t.contenido!r}")
            ts = _fecha_hora(partes[1], partes[2])
            valido = partes[3].upper() == "A"
            pos: dict[str, Any] = {}
            if valido:
                pos = {
                    "lat": _coord(partes[4], partes[5], "lat"),
                    "lon": _coord(partes[6], partes[7], "lon"),
                }
            clave_ts = f"{t.imei}:{cmd}:{ts.isoformat()}"
            if cmd == "UD":
                if not valido:
                    return []  # sin fix GPS: no hay posición que guardar
                if len(partes) >= 11 and partes[10] != "":
                    pos["precision_m"] = num(partes[10], "precision")
                return [
                    EventoCrudoNormalizable(
                        **base, tipo="ubicacion", subtipo="gps", id_externo=clave_ts, ts=ts, **pos
                    )
                ]
            alarma = partes[8].upper() if len(partes) >= 9 else ""
            if alarma not in ("SOS", "FALL"):
                raise AdaptadorError(f"alarma desconocida: {alarma!r}")
            subtipo = "sos" if alarma == "SOS" else "caida"
            return [
                EventoCrudoNormalizable(
                    **base, tipo="alerta", subtipo=subtipo, id_externo=f"{clave_ts}:{alarma}", ts=ts, **pos
                )
            ]
        if cmd == "bphrt":
            if len(partes) < 2:
                raise AdaptadorError("bphrt sin valor")
            return [ev("vital", "fc", "fc", valor=num(partes[1], "bpm"), unidad="bpm")]
        if cmd == "oxygen":  # SUPUESTO: solo algunos modelos informan SpO2
            if len(partes) < 2:
                raise AdaptadorError("oxygen sin valor")
            return [ev("vital", "spo2", "spo2", valor=num(partes[1], "spo2"), unidad="%")]
        # Comandos que no aportan datos al MVP (p. ej. CONFIG, TKQ): se ignoran sin error.
        return []


adaptador = registrar(Generic4G())
