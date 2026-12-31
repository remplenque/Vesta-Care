"""Configuración de la API (variables de entorno + archivos YAML de config/)."""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
import secrets
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml
from pydantic_settings import BaseSettings, SettingsConfigDict


def _raiz() -> Path:
    """Carpeta con `config/` y `seed/`: la raíz del repo, o la del servicio empaquetado en Vercel."""
    if r := os.environ.get("VESTA_ROOT"):
        return Path(r)
    padres = Path(__file__).resolve().parents
    for cand in padres:  # en el repo: apps/api/vesta/core/config.py → raíz
        if (cand / "apps" / "api").is_dir() and (cand / "config").is_dir():
            return cand
    for cand in padres:  # en Vercel: el servicio trae su copia (apps/api/scripts/preparar_vercel.py)
        if (cand / "config" / "reglas.yaml").is_file():
            return cand
    return Path.cwd()


RAIZ = _raiz()
log = logging.getLogger("vesta.config")

# Valores que están escritos en el repo: con ellos cualquiera podría firmar una sesión, así que cuentan como vacíos.
SECRETOS_PUBLICOS = {"vesta-demo-no-usar-en-produccion", "cambia-esto-fuera-de-la-demo"}
MIN_SECRETO = 32


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(RAIZ / ".env"), extra="ignore")

    # Base de datos: Postgres en docker compose; SQLite como respaldo local (ver DECISIONES.md D-001).
    database_url: str = f"sqlite+aiosqlite:///{RAIZ / 'var' / 'vesta.db'}"
    demo_mode: bool = True
    # Firma de las sesiones. Fuera de la demo es obligatorio (`secreto_jwt`).
    jwt_secret: str = ""
    # Costo de probar una contraseña (OWASP: 600.000 para PBKDF2-SHA256). Se guarda junto a cada hash.
    pbkdf2_iteraciones: int = 600_000
    # Clave que deben mandar los relojes por HTTP en `X-Vesta-Key`. Fuera de la demo es obligatoria.
    ingest_key: str = ""
    # Cuerpo máximo de una petición, en bytes.
    max_cuerpo: int = 1_000_000
    jwt_horas: int = 12
    sim_url: str = "http://127.0.0.1:8100"
    tcp_host: str = "127.0.0.1"
    tcp_port: int = 7700
    sim_seed: int = 42
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    zona_horaria: str = "America/Santiago"
    config_dir: Path = RAIZ / "config"
    seed_dir: Path = RAIZ / "seed"
    # Horas de historial fino generadas por el seed (la spec pide 24).
    seed_horas: int = 24
    # Si es false, el seed no genera el historial grueso de días anteriores (tests más rápidos).
    seed_historial_grueso: bool = True
    iniciar_vigilante: bool = True
    iniciar_tcp: bool = True
    # Neon (Vercel Marketplace) entrega además la conexión directa, sin pooler: LISTEN/NOTIFY la necesita.
    database_url_unpooled: str | None = None
    # Varias instancias de la API a la vez (Vercel Functions): estado de la demo en la base, una instancia
    # líder para el trabajo de fondo y relevo del estado en vivo por LISTEN/NOTIFY (vesta/coordinacion.py).
    coordinar_instancias: bool = False
    # El generador base del simulador corre dentro de la API (no hay proceso aparte en :8100).
    sim_en_proceso: bool = False
    # > 0: la API cierra cada WebSocket a los N s (código 4000) para que el cliente se reconecte antes de
    # que la plataforma lo corte (Vercel: duración máxima de la función).
    ws_max_s: int = 0

    @property
    def url_db(self) -> str:
        """URL para SQLAlchemy. Acepta las de Neon/Heroku (`postgres://…`) y prefiere la conexión directa."""
        url = self.database_url_unpooled or self.database_url
        for prefijo in ("postgres://", "postgresql://"):
            if url.startswith(prefijo):
                return "postgresql+psycopg://" + url[len(prefijo):]
        return url

    @property
    def origenes(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def es_sqlite(self) -> bool:
        return self.url_db.startswith("sqlite")


@lru_cache
def settings() -> Settings:
    return Settings()


@lru_cache
def secreto_jwt() -> str:
    """Secreto con que se firman las sesiones. Nunca es un valor conocido (D-067).

    Fuera de la demo tiene que venir en `JWT_SECRET`. En la demo, si falta: con varias instancias se deriva de la URL de
    la base (todas la comparten y trae la contraseña); con una sola se crea al azar y se guarda en `var/`.
    """
    cfg = settings()
    dado = "" if cfg.jwt_secret in SECRETOS_PUBLICOS else cfg.jwt_secret
    if not cfg.demo_mode and len(dado) < MIN_SECRETO:
        raise RuntimeError(f"Falta JWT_SECRET: fuera de la demo necesita al menos {MIN_SECRETO} caracteres al azar "
                           "(por ejemplo, `openssl rand -hex 32`).")
    if dado:
        return dado
    if cfg.coordinar_instancias and not cfg.es_sqlite:
        return hmac.new(cfg.url_db.encode(), b"vesta-jwt", hashlib.sha256).hexdigest()
    ruta = RAIZ / "var" / "jwt.secret"
    try:
        if ruta.is_file() and len(guardado := ruta.read_text().strip()) >= MIN_SECRETO:
            return guardado
        ruta.parent.mkdir(parents=True, exist_ok=True)
        nuevo = secrets.token_hex(32)
        with open(os.open(ruta, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
            f.write(nuevo)
        return nuevo
    except OSError:
        log.warning("Sin JWT_SECRET y sin dónde guardarlo: las sesiones se pierden al reiniciar.")
        return secrets.token_hex(32)


def _leer_yaml(nombre: str) -> dict[str, Any]:
    with open(settings().config_dir / nombre, encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


@lru_cache
def umbrales_default() -> dict[str, float]:
    return _leer_yaml("umbrales_default.yaml")


@lru_cache
def reglas_cfg() -> dict[str, Any]:
    return _leer_yaml("reglas.yaml")


@lru_cache
def planes_cfg() -> dict[str, dict[str, Any]]:
    return _leer_yaml("planes.yaml")["planes"]


def plan(nombre: str) -> dict[str, Any]:
    return planes_cfg().get(nombre, {})
