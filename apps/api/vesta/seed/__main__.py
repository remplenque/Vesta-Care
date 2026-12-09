"""`python -m vesta.seed`: borra la base y carga el seed con la hora actual (sección 11)."""

from __future__ import annotations

import asyncio
import json

from ..core.db import borrar_tablas, cerrar, crear_tablas, sessionmaker
from .cargar import sembrar


async def main() -> None:
    await borrar_tablas()
    await crear_tablas()
    async with sessionmaker()() as s:
        resumen = await sembrar(s)
    await cerrar()
    print(json.dumps(resumen, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
