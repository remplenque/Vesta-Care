"""Catálogos del dominio: subtipos, alcances de consentimiento, capacidades por fuente y reglas."""

from __future__ import annotations

from typing import Literal

Fuente = Literal["gcare_4g", "generic_4g", "health_connect", "healthkit", "simulador"]
FUENTES: tuple[str, ...] = ("gcare_4g", "generic_4g", "health_connect", "healthkit")
FUENTES_4G = {"gcare_4g", "generic_4g"}
FUENTES_CONSUMO = {"health_connect", "healthkit"}

ALCANCES: tuple[str, ...] = ("vitales", "ubicacion", "alertas", "actividad", "compartir_familia")

# Tabla 5.3: tipo -> subtipos y alcance de consentimiento que exige.
SUBTIPOS: dict[str, tuple[str, ...]] = {
    "vital": ("fc", "spo2", "sueno_min"),
    "ubicacion": ("gps", "zona_beacon", "entra_geocerca", "sale_geocerca"),
    "alerta": ("sos", "caida"),
    "actividad": ("pasos", "inactividad"),
    "dispositivo": ("bateria", "en_muneca", "fuera_muneca", "heartbeat"),
}
ALCANCE_POR_TIPO: dict[str, str] = {
    "vital": "vitales",
    "ubicacion": "ubicacion",
    "alerta": "alertas",
    "actividad": "actividad",
    "dispositivo": "alertas",  # lo necesita la operación
}
# Fuera de esto no es una lectura rara: es un error del reloj (0 lpm = "sin lectura", 999, −40 %…). Se descarta.
RANGOS_POSIBLES: dict[str, tuple[float, float]] = {
    "fc": (20, 260), "spo2": (30, 100), "bateria": (0, 100), "pasos": (0, 100_000), "sueno_min": (0, 24 * 60),
}
UNIDADES: dict[str, str] = {"fc": "bpm", "spo2": "%", "pasos": "pasos", "sueno_min": "min", "bateria": "%"}


def tipo_de_subtipo(subtipo: str) -> str:
    for tipo, subs in SUBTIPOS.items():
        if subtipo in subs:
            return tipo
    raise ValueError(f"subtipo desconocido: {subtipo}")


# Matriz 6.1. Valores: "si" | "parcial" | "no". La UI usa esto para decir "No disponible con este reloj".
CAPACIDADES: dict[str, dict[str, dict[str, str]]] = {
    "gcare_4g": {
        "fc": {"nivel": "si", "nota": "Cada 5 min"},
        "spo2": {"nivel": "si", "nota": "Cada 30 min"},
        "sueno": {"nivel": "no", "nota": "Este reloj no mide el sueño"},
        "pasos": {"nivel": "si", "nota": "Conteo continuo"},
        "gps": {"nivel": "si", "nota": "Cada 60 s"},
        "beacon": {"nivel": "parcial", "nota": "Zona por beacon solo con ELEAM Pro (supuesto)"},
        "sos": {"nivel": "si", "nota": "Inmediato"},
        "caida": {"nivel": "si", "nota": "Inmediato"},
        "bateria": {"nivel": "si", "nota": "Batería y si está en la muñeca"},
    },
    "generic_4g": {
        "fc": {"nivel": "si", "nota": "Cada 10 min"},
        "spo2": {"nivel": "parcial", "nota": "Solo algunos modelos"},
        "sueno": {"nivel": "no", "nota": "Este reloj no mide el sueño"},
        "pasos": {"nivel": "si", "nota": "Llegan en el latido (heartbeat)"},
        "gps": {"nivel": "si", "nota": "Cada 60 s"},
        "beacon": {"nivel": "no", "nota": "No detecta beacons"},
        "sos": {"nivel": "si", "nota": "Inmediato"},
        "caida": {"nivel": "parcial", "nota": "Depende del modelo"},
        "bateria": {"nivel": "si", "nota": "Solo batería"},
    },
    "health_connect": {
        "fc": {"nivel": "si", "nota": "En lote desde el teléfono"},
        "spo2": {"nivel": "si", "nota": "En lote desde el teléfono"},
        "sueno": {"nivel": "si", "nota": "Sesiones de sueño"},
        "pasos": {"nivel": "si", "nota": "En lote"},
        "gps": {"nivel": "parcial", "nota": "Vía teléfono, cada 10 min"},
        "beacon": {"nivel": "no", "nota": "No detecta beacons"},
        "sos": {"nivel": "no", "nota": "Este reloj no envía SOS a Vesta"},
        "caida": {"nivel": "no", "nota": "Este reloj no informa caídas"},
        "bateria": {"nivel": "si", "nota": "Batería del teléfono"},
    },
    "healthkit": {
        "fc": {"nivel": "si", "nota": "En lote desde el iPhone"},
        "spo2": {"nivel": "si", "nota": "En lote desde el iPhone"},
        "sueno": {"nivel": "si", "nota": "Sesiones de sueño"},
        "pasos": {"nivel": "si", "nota": "En lote"},
        "gps": {"nivel": "parcial", "nota": "Vía iPhone, cuando cambia significativamente"},
        "beacon": {"nivel": "no", "nota": "No detecta beacons"},
        "sos": {"nivel": "no", "nota": "Este reloj no envía SOS a Vesta"},
        "caida": {"nivel": "parcial", "nota": "Conteo diario, sin tiempo real"},
        "bateria": {"nivel": "si", "nota": "Batería y si está en la muñeca"},
    },
}

FUENTE_INFO: dict[str, dict[str, str]] = {
    "gcare_4g": {
        "nombre": "Reloj SOS 4G",
        "representa": "Reloj SOS 4G tipo GCare",
        "transporte": "Webhook HTTP",
        "latencia": "1–5 s",
        "modelo": "Vigía 4G SOS (ficticio)",
    },
    "generic_4g": {
        "nombre": "Reloj 4G genérico",
        "representa": "Relojes 4G genéricos",
        "transporte": "Tramas TCP",
        "latencia": "1–10 s",
        "modelo": "Reloj 4G K7 (ficticio)",
    },
    "health_connect": {
        "nombre": "Reloj Android",
        "representa": "Galaxy, Pixel, Xiaomi y otros Android",
        "transporte": "Lote HTTP desde la app acompañante",
        "latencia": "15–45 min",
        "modelo": "Pulsera Android vía Health Connect (ficticio)",
    },
    "healthkit": {
        "nombre": "Apple Watch",
        "representa": "Apple Watch",
        "transporte": "Lote HTTP desde la app acompañante",
        "latencia": "5–30 min",
        "modelo": "Apple Watch vía HealthKit (ficticio)",
    },
}

# Reglas (sección 9.1). `titulo` es el hecho en lenguaje humano (ver design prompt §9).
REGLAS: dict[str, dict[str, str]] = {
    "R01_SOS": {"titulo": "Pidió ayuda (SOS)", "modo": "todos"},
    "R02_CAIDA": {"titulo": "Posible caída", "modo": "todos"},
    "R03_FUGA": {"titulo": "Salió de la residencia", "modo": "ELEAM"},
    "R04_SALIDA": {"titulo": "Salió de casa", "modo": "FAMILIA"},
    "R05_FC_ALTA": {"titulo": "Pulso alto sostenido", "modo": "todos"},
    "R06_FC_BAJA": {"titulo": "Pulso bajo sostenido", "modo": "todos"},
    "R07_SPO2_BAJA": {"titulo": "Oxígeno bajo", "modo": "todos"},
    "R08_SIN_DATOS": {"titulo": "Reloj sin señal", "modo": "todos"},
    "R09_BATERIA": {"titulo": "Batería baja", "modo": "todos"},
    "R10_FUERA_MUNECA_NOCHE": {"titulo": "Reloj fuera de la muñeca de noche", "modo": "ELEAM"},
    "R11_INACTIVIDAD": {"titulo": "Sin pasos en la mañana", "modo": "FAMILIA"},
}
SEVERIDAD_ORDEN = {"critica": 3, "atencion": 2, "info": 1}
TIPOS_RESOLUCION = ("falsa_alarma", "atendida", "derivada")

ROLES_ELEAM = {"director", "cuidador"}
ROLES_FAMILIA = {"cuidador_principal", "cuidador_secundario"}
ROL_VINCULADO = "familiar_vinculado"
