"""Servidor TCP :7700 para relojes `generic_4g` (tramas `[3G*IMEI*LEN*CONTENIDO]`).

Cada conexión tiene su propio búfer: las tramas pueden llegar partidas en varios paquetes o varias en uno.
El servidor responde cada `LK` con un `LK` (como hacen estos relojes) para que el reloj no se reconecte.
"""

from __future__ import annotations

import asyncio
import logging

from ..adapters.base import AdaptadorError
from ..adapters.generic_4g import construir_trama, extraer_tramas
from .pipeline import ingerir

log = logging.getLogger("vesta.tcp")
SILENCIO_S = 20 * 60  # estos relojes mandan un LK cada pocos minutos
MAX_CONEXIONES = 1000
_abiertas = 0


async def atender(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    global _abiertas
    if _abiertas >= MAX_CONEXIONES:
        writer.close()
        return
    _abiertas += 1
    buf = b""
    imei: str | None = None
    try:
        while data := await asyncio.wait_for(reader.read(4096), SILENCIO_S):
            tramas, buf = extraer_tramas(buf + data)
            for t in tramas:
                imei = imei or t.imei
                if t.imei != imei:  # una conexión es un reloj: no puede hablar por otro
                    log.warning("trama con otro IMEI en la misma conexión: se corta")
                    return
                try:
                    await ingerir("generic_4g", t.texto.encode())
                except AdaptadorError as e:
                    log.info("trama descartada: %s", e)
                    continue
                except Exception:  # una trama mala no puede cortar la conexión del reloj
                    log.exception("no se pudo procesar una trama")
                    continue
                if t.contenido.split(",", 1)[0] == "LK":
                    writer.write(construir_trama(t.imei, "LK").encode())
            await writer.drain()
    except (ConnectionError, asyncio.IncompleteReadError, TimeoutError):
        pass
    finally:
        _abiertas -= 1
        writer.close()


async def iniciar(host: str, port: int) -> asyncio.Server:
    server = await asyncio.start_server(atender, host, port)
    log.info("TCP generic_4g escuchando en %s:%s", host, port)
    return server
