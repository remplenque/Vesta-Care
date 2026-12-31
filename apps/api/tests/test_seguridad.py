"""Defensas de acceso y transporte (D-067)."""

from __future__ import annotations

import asyncio
import contextlib

import jwt
import pytest
from sqlalchemy import select
from starlette.websockets import WebSocketDisconnect
from test_api import cliente, h, login  # noqa: F401  (fixture)
from vesta.core import auth, config
from vesta.core.auth import COOKIE, hash_password, leer_token, verificar_password
from vesta.core.intentos import POR_CUENTA_E_IP, intentos
from vesta.domain.models import Usuario, uid
from vesta.ingest import tcp
from vesta.live.estado import vivo

PAULA = "paula@losaromos.demo"
R01 = "860000000000101"
GOLPE = {"imei": R01, "type": "BATT", "ts": 1796828400, "data": {"pct": 80}}


@pytest.fixture(autouse=True)
def limpio():
    intentos.fallos.clear()
    yield
    intentos.fallos.clear()


@pytest.fixture
def ajustes(monkeypatch):
    """Cambia la configuración para una prueba y la deja como estaba."""
    def poner(**kv):
        for k, v in kv.items():
            monkeypatch.setattr(config.settings(), k, v)
        config.secreto_jwt.cache_clear()
    yield poner
    monkeypatch.undo()
    config.secreto_jwt.cache_clear()


def intento(c, clave="mala", email=PAULA):
    return c.post("/api/auth/demo-login", json={"email": email, "password": clave})


# --- secreto de las sesiones


def test_no_se_firma_con_un_valor_publicado(ajustes, tmp_path, monkeypatch):
    monkeypatch.setattr(config, "RAIZ", tmp_path)
    for publico in ("", *config.SECRETOS_PUBLICOS):
        ajustes(jwt_secret=publico)
        assert config.secreto_jwt() not in config.SECRETOS_PUBLICOS and len(config.secreto_jwt()) >= config.MIN_SECRETO
    primero = config.secreto_jwt()
    config.secreto_jwt.cache_clear()
    assert config.secreto_jwt() == primero  # reiniciar no saca a nadie
    assert (tmp_path / "var" / "jwt.secret").stat().st_mode & 0o077 == 0


def test_fuera_de_la_demo_exige_un_secreto_propio(ajustes):
    for malo in ("", "corto", *config.SECRETOS_PUBLICOS):
        ajustes(demo_mode=False, jwt_secret=malo)
        with pytest.raises(RuntimeError, match="JWT_SECRET"):
            config.secreto_jwt()


def test_las_instancias_comparten_el_secreto(ajustes):
    ajustes(jwt_secret="", coordinar_instancias=True, database_url="postgresql://u:clave@h/b")
    a = config.secreto_jwt()
    config.secreto_jwt.cache_clear()
    assert config.secreto_jwt() == a and "clave" not in a


def test_token_forjado_o_sin_identificador(cliente):  # noqa: F811
    quien = str(uid("usuario", "u-paula"))
    for clave, datos in (("vesta-demo-no-usar-en-produccion", {"sub": quien, "exp": 4102444800, "jti": "x"}),
                         (config.secreto_jwt(), {"sub": quien, "exp": 4102444800}), (config.secreto_jwt(), {"sub": quien, "jti": "x"})):
        assert cliente.get("/api/me", headers=h(jwt.encode(datos, clave, algorithm="HS256"))).status_code == 401


# --- contraseñas e intentos


def test_hash_guarda_su_costo_y_acepta_los_antiguos():
    import base64
    import hashlib

    assert hash_password("clave").split("$")[1] == str(config.settings().pbkdf2_iteraciones)
    viejo = f"pbkdf2${base64.b64encode(b'sal').decode()}${base64.b64encode(hashlib.pbkdf2_hmac('sha256', b'clave', b'sal', 60_000)).decode()}"
    assert verificar_password("clave", viejo) and not verificar_password("otra", viejo)
    for roto in ("", "x", "pbkdf2$a$b$c", "otro$1$c2Fs$c2Fs"):
        assert not verificar_password("clave", roto)


async def test_entrar_mejora_un_hash_barato(listo, ajustes):
    import httpx
    from vesta.main import crear_app

    ajustes(pbkdf2_iteraciones=2000)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(crear_app()), base_url="http://t") as c:
        assert (await intento(c, "vesta1234")).status_code == 200
    async with listo.sessionmaker()() as s:
        u = (await s.execute(select(Usuario).where(Usuario.email == PAULA))).scalar_one()
        assert u.password_hash.split("$")[1] == "2000" and verificar_password("vesta1234", u.password_hash)


def test_limite_de_intentos(cliente):  # noqa: F811
    for _ in range(POR_CUENTA_E_IP):
        assert intento(cliente).status_code == 401
    r = intento(cliente, "vesta1234")  # ni con la clave buena: si no, el límite avisaría que acertó
    assert r.status_code == 429 and int(r.headers["retry-after"]) > 0 and "Espera" in r.json()["detail"]
    assert intento(cliente, "vesta1234", "jessica@losaromos.demo").status_code == 200  # las demás cuentas siguen entrando


def test_entrar_borra_los_errores_previos(cliente):  # noqa: F811
    for _ in range(3):
        for _ in range(POR_CUENTA_E_IP - 1):
            assert intento(cliente).status_code == 401
        assert intento(cliente, "vesta1234").status_code == 200


def test_cuenta_inexistente_no_se_distingue(cliente, monkeypatch):  # noqa: F811
    revisadas = []
    real = auth.verificar_password
    monkeypatch.setattr(auth, "verificar_password", lambda pw, g: revisadas.append(g) or real(pw, g))
    a, b = intento(cliente), intento(cliente, email="nadie@nada.cl")
    assert (a.status_code, a.json()) == (b.status_code, b.json()) and len(revisadas) == 2
    assert intento(cliente, "cuenta-que-no-existe", "nadie@nada.cl").status_code == 401  # la clave de relleno no abre nada


# --- cookie, salida y origen


def test_la_cookie_abre_la_sesion_y_salir_la_invalida(cliente):  # noqa: F811
    r = intento(cliente, "vesta1234")
    galleta = r.headers["set-cookie"].lower()
    assert "httponly" in galleta and "samesite=strict" in galleta and "secure" not in galleta
    copia = cliente.cookies[COOKIE]
    assert cliente.get("/api/me").json()["email"] == PAULA
    assert cliente.post("/api/auth/salir").status_code == 200
    assert COOKIE not in cliente.cookies and cliente.get("/api/me").status_code == 401
    assert cliente.get("/api/me", headers=h(copia)).status_code == 401  # una copia robada tampoco sirve
    with pytest.raises(WebSocketDisconnect) as e, cliente.websocket_connect("/ws/orgs/los-aromos", headers=h(copia)) as w:
        w.receive_json()
    assert e.value.code == 4401
    assert cliente.post("/api/auth/salir", headers=h("basura")).status_code == 200


def test_cookie_segura_con_https(cliente):  # noqa: F811
    r = cliente.post("/api/auth/demo-login", json={"email": PAULA, "password": "vesta1234"}, headers={"x-forwarded-proto": "https"})
    assert "secure" in r.headers["set-cookie"].lower()


AJENOS = [{"origin": "https://malo.cl"}, {"origin": "null"}, {"origin": "http://testserver", "sec-fetch-site": "cross-site"}]
PROPIOS = [{}, {"origin": "http://testserver:3001"}, {"origin": "http://localhost:3000"},
           {"origin": "https://vesta.cl", "x-forwarded-host": "vesta.cl"}, {"origin": "https://vesta.cl", "sec-fetch-site": "same-origin"}]


def test_otra_pagina_no_puede_actuar_con_la_sesion(cliente):  # noqa: F811
    login(cliente, PAULA)
    for hs in AJENOS:
        assert cliente.post("/api/notificaciones/leer", headers=hs).status_code == 403, hs
        assert cliente.post("/sim/pausar", headers=hs).status_code == 403, hs
        with pytest.raises(WebSocketDisconnect) as e, cliente.websocket_connect("/ws/orgs/los-aromos", headers=hs) as w:
            w.receive_json()
        assert e.value.code == 4403
    for hs in PROPIOS:
        assert cliente.post("/api/notificaciones/leer", headers=hs).status_code == 200, hs
        with cliente.websocket_connect("/ws/orgs/los-aromos", headers=hs) as w:
            assert w.receive_json()["t"] == "snapshot"


def test_el_token_ya_no_viaja_en_la_url(cliente):  # noqa: F811
    tok = login(cliente, PAULA)["token"]
    cliente.cookies.clear()
    with pytest.raises(WebSocketDisconnect) as e, cliente.websocket_connect(f"/ws/orgs/los-aromos?token={tok}") as w:
        w.receive_json()
    assert e.value.code == 4401


def test_el_socket_se_cierra_cuando_vence_la_sesion(cliente, monkeypatch):  # noqa: F811
    from datetime import timedelta

    tok = login(cliente, PAULA)["token"]
    cred = leer_token(tok)
    monkeypatch.setattr(auth, "leer_token", lambda _: auth.Credencial(cred.usuario_id, cred.jti, cred.vence - timedelta(hours=13)))
    with cliente.websocket_connect("/ws/orgs/los-aromos", headers=h(tok)) as w:
        assert w.receive_json()["t"] == "snapshot"
        with pytest.raises(WebSocketDisconnect) as e:
            w.receive_json()
    assert e.value.code == 4000


# --- encabezados y tamaño


def test_encabezados(cliente):  # noqa: F811
    for r in (cliente.get("/api/orgs"), cliente.get("/health"), cliente.get("/no-existe"), cliente.post("/sim/pausar", headers=AJENOS[0])):
        assert r.headers["x-content-type-options"] == "nosniff" and r.headers["cache-control"] == "no-store"
        assert "frame-ancestors 'none'" in r.headers["content-security-policy"] and r.headers["x-frame-options"] == "DENY"


def test_cuerpo_demasiado_grande(cliente):  # noqa: F811
    grande = b"x" * (config.settings().max_cuerpo + 1)
    assert cliente.post("/ingest/gcare_4g", content=grande).status_code == 413
    assert cliente.post("/ingest/gcare_4g", content=(grande[i:i + 65536] for i in range(0, len(grande), 65536))).status_code == 413
    assert intento(cliente, "x" * 201).status_code == 422


# --- relojes


def test_ingesta_con_clave(cliente, ajustes):  # noqa: F811
    assert cliente.post("/ingest/gcare_4g", json=GOLPE).status_code == 200  # la demo no la pide
    ajustes(ingest_key="k-secreta")
    assert cliente.post("/ingest/gcare_4g", json=GOLPE).status_code == 401
    assert cliente.post("/ingest/gcare_4g", json=GOLPE, headers={"X-Vesta-Key": "ñ".encode()}).status_code == 401
    assert cliente.post("/api/ingest/gcare_4g", json=GOLPE, headers={"X-Vesta-Key": "k-secreta"}).status_code == 200
    ajustes(ingest_key="", demo_mode=False)
    assert cliente.post("/ingest/gcare_4g", json=GOLPE).status_code == 401  # sin configurar se cierra, no se abre


async def test_una_conexion_tcp_es_un_solo_reloj(listo):
    srv = await tcp.iniciar("127.0.0.1", 0)
    r, w = await asyncio.open_connection(*srv.sockets[0].getsockname())
    w.write(b"[3G*860000000000205*0002*LK]")
    assert b"LK" in await asyncio.wait_for(r.read(100), 5)
    w.write(b"[3G*860000000000101*0002*LK]")
    assert await asyncio.wait_for(r.read(100), 5) == b""
    w.close()
    with contextlib.suppress(ConnectionError):
        await w.wait_closed()
    srv.close()


# --- permisos


async def test_dos_familiares_con_el_nombre_del_representante(listo):
    p = vivo.personas[uid("persona", "r02")]
    marta = next(v for v in vivo.vinculos if v.persona_id == p.id and vivo.usuarios[v.usuario_id] == p.representante)
    assert vivo.representa(marta.usuario_id, p)
    otra = next(u for u, n in vivo.usuarios.items() if n != p.representante)
    vivo.usuarios[otra] = p.representante.upper()
    assert not vivo.representa(otra, p)  # llamarse igual no basta: hay que estar en su familia
    import dataclasses

    vivo.vinculos.append(dataclasses.replace(marta, usuario_id=otra))
    assert not vivo.representa(otra, p) and not vivo.representa(marta.usuario_id, p)


def test_un_traslado_cerrado_no_muestra_datos_de_cuidado(cliente):  # noqa: F811
    caro = h(login(cliente, "carolina@familia.demo")["token"])
    marcelo = h(login(cliente, "marcelo@santaclara.demo")["token"])
    yo = cliente.get("/api/me", headers=caro).json()
    org = next(m["org"]["slug"] for m in yo["membresias"] if m["org"]["tipo"] == "FAMILIA")
    pid = cliente.get(f"/api/orgs/{org}/personas", headers=caro).json()[0]["id"]
    r = cliente.post(f"/api/personas/{pid}/traslado", headers=caro, json={"org_destino": "santa-clara", "nota": "Usa bastón"})
    assert r.status_code == 200, r.text
    ver = lambda: next(t for t in cliente.get("/api/orgs/santa-clara/traslados", headers=marcelo).json() if t["persona_id"] == pid)  # noqa: E731
    assert ver()["edad"] and ver()["nota"] == "Usa bastón"
    assert cliente.post(f"/api/traslados/{ver()['id']}/rechazar", headers=marcelo).status_code == 200
    t = ver()
    assert t["estado"] == "rechazado" and t["persona_nombre"]
    assert (t["edad"], t["movilidad"], t["flags"], t["nota"]) == (None, None, [], None)


def test_plano_con_limites(cliente):  # noqa: F811
    hs = h(login(cliente, PAULA)["token"])
    sid = cliente.get("/api/me", headers=hs).json()["membresias"][0]["org"]["sitio"]["id"]
    pl = cliente.get(f"/api/sitios/{sid}/plano", headers=hs).json()["plano"]
    z = pl["zonas"][0]
    for malo in ([{**z, "id": f"X{i}"} for i in range(401)], [{**z, "nombre": "a" * 61}], [{**z, "id": "a" * 17}], [{**z, "nombre": " "}]):
        assert cliente.put(f"/api/sitios/{sid}/plano", headers=hs, json={"plano": {**pl, "zonas": malo}}).status_code == 422
