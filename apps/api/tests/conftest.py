from __future__ import annotations

import os
import shutil
from datetime import UTC, datetime
from pathlib import Path

import pytest

# Base de datos aislada por test (SQLite). El seed se genera una vez y se copia (rápido).
os.environ.setdefault("DEMO_MODE", "true")
os.environ["INICIAR_VIGILANTE"] = "false"
os.environ["INICIAR_TCP"] = "false"
os.environ["JWT_SECRET"] = "secreto-de-pruebas-con-largo-suficiente"
os.environ["PBKDF2_ITERACIONES"] = "1000"

AHORA = datetime(2026, 12, 9, 15, 0, tzinfo=UTC)  # 12:00 en Santiago (verano, UTC-3)
_plantilla: dict[str, object] = {}


@pytest.fixture
def ahora_fijo() -> datetime:
    return AHORA


async def _abrir(url: str):
    from vesta.core import config
    from vesta.core import db as dbmod

    os.environ["DATABASE_URL"] = url
    config.settings.cache_clear()
    await dbmod.cerrar()
    return dbmod


@pytest.fixture
async def db(tmp_path):
    """Base vacía con tablas creadas."""
    dbmod = await _abrir(f"sqlite+aiosqlite:///{tmp_path / 'test.db'}")
    await dbmod.crear_tablas()
    yield dbmod
    await dbmod.cerrar()


@pytest.fixture
async def sembrada(tmp_path, tmp_path_factory):
    """Base con el seed completo (24 h finas, sin historial grueso). Devuelve el módulo db."""
    if "ruta" not in _plantilla:
        ruta = Path(tmp_path_factory.mktemp("plantilla")) / "seed.db"
        dbmod = await _abrir(f"sqlite+aiosqlite:///{ruta}")
        await dbmod.crear_tablas()
        from vesta.seed.cargar import sembrar

        async with dbmod.sessionmaker()() as s:
            _plantilla["resumen"] = await sembrar(s, ahora=AHORA, horas=24, grueso=False)
        await dbmod.cerrar()
        _plantilla["ruta"] = ruta
    destino = tmp_path / "test.db"
    shutil.copy(_plantilla["ruta"], destino)  # type: ignore[arg-type]
    dbmod = await _abrir(f"sqlite+aiosqlite:///{destino}")
    dbmod.resumen_seed = _plantilla["resumen"]  # type: ignore[attr-defined]
    yield dbmod
    await dbmod.cerrar()


@pytest.fixture
async def listo(sembrada):
    """Seed + reloj virtual detenido en AHORA + estado en vivo cargado."""
    from vesta.core.tiempo import reloj
    from vesta.live.estado import vivo

    reloj().reiniciar()
    reloj().fijar(AHORA)
    reloj().pausar(True)
    async with sembrada.sessionmaker()() as s:
        await vivo.cargar(s)
    yield sembrada
    reloj().reiniciar()
