"""Build del servicio `api` en Vercel (vercel.json → services.api.buildCommand).

Vercel empaqueta solo la carpeta del servicio (apps/api). La API lee `config/` y `seed/` de la raíz del repo,
así que se copian aquí antes de empaquetar. Las copias no se versionan (.gitignore).
"""

from __future__ import annotations

import shutil
from pathlib import Path

SERVICIO = Path(__file__).resolve().parents[1]
RAIZ = SERVICIO.parents[1]

for nombre in ("config", "seed"):
    destino = SERVICIO / nombre
    if destino.exists():
        shutil.rmtree(destino)
    shutil.copytree(RAIZ / nombre, destino)
    print(f"copiado {nombre}/ → {destino.relative_to(RAIZ)}")
