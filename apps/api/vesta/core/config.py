"""Configuración de la API (variables de entorno + archivos YAML de config/)."""

from __future__ import annotations

import os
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


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(RAIZ / ".env"), extra="ignore")

    # Base de datos: Postgres en docker compose; SQLite como respaldo local (ver DECISIONES.md D-001).
    database_url: str = f"sqlite+aiosqlite:///{RAIZ / 'var' / 'vesta.db'}"
    demo_mode: bool = True
    jwt_secret: str = "vesta-demo-no-usar-en-produccion"
    jwt_horas: int = 12
    sim_url: str = "http://127.0.0.1:8100"
    tcp_host: str = "0.0.0.0"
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
    def es_sqlite(self) -> bool:
        return self.url_db.startswith("sqlite")


@lru_cache
def settings() -> Settings:
    return Settings()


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
