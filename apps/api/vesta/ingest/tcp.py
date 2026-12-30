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


async def atender(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    buf = b""
    try:
        while data := await reader.read(4096):
            tramas, buf = extraer_tramas(buf + data)
            for t in tramas:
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
    except (ConnectionError, asyncio.IncompleteReadError):
        pass
    finally:
        writer.close()


async def iniciar(host: str, port: int) -> asyncio.Server:
    server = await asyncio.start_server(atender, host, port)
    log.info("TCP generic_4g escuchando en %s:%s", host, port)
    return server
