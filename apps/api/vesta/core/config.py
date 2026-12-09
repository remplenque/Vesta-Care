"""Configuración de la API (variables de entorno + archivos YAML de config/)."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml
from pydantic_settings import BaseSettings, SettingsConfigDict

RAIZ = Path(os.environ.get("VESTA_ROOT", Path(__file__).resolve().parents[4]))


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

    @property
    def es_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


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
