"""Defensas transversales de la API (D-067): origen de la petición, tamaño del cuerpo y encabezados."""

from __future__ import annotations

import os
from collections.abc import Mapping
from urllib.parse import urlsplit

from starlette.requests import HTTPConnection
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .config import settings

SEGUROS = {"GET", "HEAD", "OPTIONS"}
DOCS = ("/docs", "/redoc")
ENCABEZADOS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-site",
}
# La API entrega datos, nunca páginas: aunque alguien abra una respuesta como documento, no carga ni ejecuta nada.
CSP = "default-src 'none'; frame-ancestors 'none'"


def _host(valor: str) -> str:
    return (urlsplit(f"//{valor}").hostname or "").lower()


def origen_permitido(h: Mapping[str, str]) -> bool:
    """¿La petición nació en nuestra web? El navegador manda la cookie de sesión solo: hay que mirar quién la pidió.

    Sin `Origin` no viene de una página ajena (un reloj, el simulador, curl). El puerto no se compara porque las
    cookies tampoco lo distinguen (en desarrollo la web corre en :3000 y la API en :8000).
    """
    origen = h.get("origin")
    if not origen:
        return True
    if origen in settings().origenes:
        return True
    if (sitio := h.get("sec-fetch-site")) is not None:  # lo pone el navegador; una página no puede falsearlo
        return sitio != "cross-site"
    try:
        nombre = (urlsplit(origen).hostname or "").lower()
    except ValueError:
        return False
    return bool(nombre) and nombre in {_host(h.get("host", "")), _host(h.get("x-forwarded-host", ""))}


def ip_cliente(c: HTTPConnection) -> str:
    """IP para contar intentos. Los encabezados de proxy solo se creen en Vercel, que los sobrescribe siempre."""
    if os.environ.get("VERCEL") and (ip := c.headers.get("x-vercel-forwarded-for") or c.headers.get("x-real-ip")):
        return ip.split(",")[0].strip()
    return c.client.host if c.client else "?"


def es_https(c: HTTPConnection) -> bool:
    return c.url.scheme in ("https", "wss") or c.headers.get("x-forwarded-proto", "").split(",")[0].strip() == "https"


class Seguridad:
    """Middleware ASGI. Los WebSockets revisan su origen en `routers/ws.py`."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        con = HTTPConnection(scope)
        docs = scope["path"].startswith(DOCS)

        async def enviar(m: Message) -> None:
            if m["type"] == "http.response.start":
                hs = {k.decode().lower() for k, _ in m["headers"]}
                nuevos = dict(ENCABEZADOS)
                if not docs:  # la documentación carga su interfaz desde un CDN
                    nuevos["Content-Security-Policy"] = CSP
                if "cache-control" not in hs:  # datos de salud: ni el navegador ni un proxy los guardan
                    nuevos["Cache-Control"] = "no-store"
                m["headers"] = [*m["headers"], *((k.lower().encode(), v.encode()) for k, v in nuevos.items() if k.lower() not in hs)]
            await send(m)

        if scope["method"] not in SEGUROS:
            if not origen_permitido(con.headers):
                await JSONResponse({"detail": "Esta acción solo se puede hacer desde Vesta."}, 403)(scope, receive, enviar)
                return
            cuerpo = await _leer(con, receive, settings().max_cuerpo)
            if cuerpo is None:
                await JSONResponse({"detail": "El envío es demasiado grande."}, 413)(scope, receive, enviar)
                return
            receive = _repetir(cuerpo, receive)
        await self.app(scope, receive, enviar)


async def _leer(con: HTTPConnection, receive: Receive, maximo: int) -> bytes | None:
    """El cuerpo completo, o None si pasa del máximo (se corta sin terminar de leerlo)."""
    declarado = con.headers.get("content-length", "")
    if declarado.isdigit() and int(declarado) > maximo:
        return None
    partes, total = [], 0
    while True:
        m = await receive()
        if m["type"] != "http.request":
            return b"".join(partes)
        partes.append(m.get("body", b""))
        total += len(partes[-1])
        if total > maximo:
            return None
        if not m.get("more_body"):
            return b"".join(partes)


def _repetir(cuerpo: bytes, receive: Receive) -> Receive:
    entregado = False

    async def recibir() -> Message:
        nonlocal entregado
        if entregado:
            return await receive()
        entregado = True
        return {"type": "http.request", "body": cuerpo, "more_body": False}

    return recibir
