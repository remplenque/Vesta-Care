"""Límite de intentos de acceso fallidos (D-067). En memoria: con varias instancias, cada una lleva su cuenta."""

from __future__ import annotations

import math
import time
from collections import OrderedDict

from fastapi import HTTPException

VENTANA_S = 15 * 60
POR_CUENTA_E_IP = 8  # alguien que no recuerda su clave tiene margen; quien prueba una lista, no
POR_CUENTA = 40  # la misma cuenta desde muchas direcciones
POR_IP = 60  # muchas cuentas desde la misma dirección (una residencia entera sale por una sola)
MAX_CLAVES = 20_000


class Intentos:
    def __init__(self) -> None:
        self.fallos: OrderedDict[tuple[str, ...], list[float]] = OrderedDict()

    def _claves(self, cuenta: str, ip: str) -> list[tuple[tuple[str, ...], int]]:
        return [(("ci", cuenta, ip), POR_CUENTA_E_IP), (("c", cuenta), POR_CUENTA), (("i", ip), POR_IP)]

    def reservar(self, cuenta: str, ip: str) -> float:
        """Anota el intento antes de revisar la clave: una ráfaga en paralelo tampoco pasa el límite."""
        t = time.monotonic()
        espera = 0.0
        for k, maximo in self._claves(cuenta, ip):
            vigentes = [x for x in self.fallos.get(k, ()) if t - x < VENTANA_S]
            if vigentes:
                self.fallos[k] = vigentes
            else:
                self.fallos.pop(k, None)
            if len(vigentes) >= maximo:
                espera = max(espera, VENTANA_S - (t - vigentes[-maximo]))
        if espera:
            mins = math.ceil(espera / 60)
            raise HTTPException(429, f"Hubo demasiados intentos. Espera {mins} minuto{'s' if mins != 1 else ''} y vuelve a probar.",
                                headers={"Retry-After": str(math.ceil(espera))})
        for k, _ in self._claves(cuenta, ip):
            self.fallos.setdefault(k, []).append(t)
            self.fallos.move_to_end(k)
        while len(self.fallos) > MAX_CLAVES:
            self.fallos.popitem(last=False)
        return t

    def acierto(self, cuenta: str, ip: str, t: float) -> None:
        """Entró: su intento no cuenta, y los errores previos de esa cuenta desde ahí se olvidan."""
        self.fallos.pop(("ci", cuenta, ip), None)
        for k in (("c", cuenta), ("i", ip)):
            if k in self.fallos and t in self.fallos[k]:
                self.fallos[k].remove(t)


intentos = Intentos()
