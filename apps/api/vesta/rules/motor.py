"""Motor de alertas R01–R11 (sección 9).

Dos entradas:
- `evaluar(evento)`: reglas que dispara un evento (SOS, caída, geocerca, FC/SpO2 sostenidas, batería).
- `tick()`: reglas que dependen del paso del tiempo (R08 sin datos, R10 fuera de la muñeca de noche,
  R11 sin pasos en la mañana) y el escalamiento de críticas. Lo llama el vigilante cada 0,5 s reales.

Los umbrales salen de `config/umbrales_default.yaml` (o del override de la persona) y las ventanas de
`config/reglas.yaml`. Todas las ventanas se miden en hora virtual.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import reglas_cfg
from ..core.tiempo import ahora, en_rango_horario, tz_local
from ..domain.catalogo import FUENTES_4G
from ..domain.models import Alerta, Dispositivo, Evento
from ..domain.schemas import VestaEvento
from ..live.estado import PersonaVivo, inicio_dia_local, vivo
from . import alertas as al


def _es_noche(t: datetime) -> bool:
    c = reglas_cfg()
    return en_rango_horario(t, c["noche_desde"], c["noche_hasta"])


async def evaluar(s: AsyncSession, p: PersonaVivo, ev: VestaEvento) -> list[str]:
    """Aplica las reglas de evento. Devuelve los ids de regla que abrieron o actualizaron una alerta."""
    org = vivo.orgs[p.org_id]
    c = reglas_cfg()
    out: list[str] = []
    zona = ev.zona or p.zona
    sub = ev.subtipo

    async def disparar(regla: str, sev: str, **detalle) -> None:
        await al.abrir_o_actualizar(s, p, regla, sev, ev.ts, ev.id, zona, detalle or None)
        out.append(regla)

    if sub == "sos":
        await disparar("R01_SOS", "critica", fuente=ev.fuente, lat=ev.lat, lon=ev.lon)
    elif sub == "caida":
        tiempo_real = (ev.crudo or {}).get("tiempo_real") is not False
        await disparar("R02_CAIDA", "critica", fuente=ev.fuente, tiempo_real=tiempo_real, lat=ev.lat, lon=ev.lon)
    elif sub == "sale_geocerca":
        if org.es_eleam:
            if "riesgo_fuga" in p.flags or _es_noche(ev.ts):
                await disparar("R03_FUGA", "critica", lat=ev.lat, lon=ev.lon, precision_m=ev.precision_m)
        else:
            await disparar("R04_SALIDA", "info", lat=ev.lat, lon=ev.lon)
    elif sub == "entra_geocerca":
        if not org.es_eleam:
            await al.auto_resolver(s, p, "R04_SALIDA", "Volvió a casa")
    elif sub == "fc" and ev.valor is not None:
        ventana = timedelta(minutes=c["ventana_fc_sostenida_min"])
        if p.fc_evaluada is not None and ev.ts - p.fc_evaluada > timedelta(minutes=c["fc_hueco_max_min"]):
            p.fc_alta_desde = p.fc_baja_desde = None  # sin lecturas entremedio no se sabe si se mantuvo
        p.fc_evaluada = ev.ts
        if ev.valor > p.umbral("fc_alta_bpm"):
            p.fc_alta_desde = p.fc_alta_desde or ev.ts
            if ev.ts - p.fc_alta_desde >= ventana:
                await disparar("R05_FC_ALTA", "atencion", valor=ev.valor, desde=p.fc_alta_desde.isoformat())
        else:
            p.fc_alta_desde = None
        if ev.valor < p.umbral("fc_baja_bpm"):
            p.fc_baja_desde = p.fc_baja_desde or ev.ts
            if ev.ts - p.fc_baja_desde >= ventana:
                await disparar("R06_FC_BAJA", "atencion", valor=ev.valor, desde=p.fc_baja_desde.isoformat())
        else:
            p.fc_baja_desde = None
    elif sub == "spo2" and ev.valor is not None:
        if ev.valor < p.umbral("spo2_atencion_pct"):
            p.spo2_bajas += 1
            if p.spo2_bajas >= c["lecturas_spo2_seguidas"]:
                sev = "critica" if ev.valor < p.umbral("spo2_critica_pct") else "atencion"
                await disparar("R07_SPO2_BAJA", sev, valor=ev.valor, lecturas=p.spo2_bajas)
        else:
            p.spo2_bajas = 0
    elif sub == "bateria" and ev.valor is not None:
        if ev.valor < p.umbral("bateria_atencion_pct"):
            await disparar("R09_BATERIA", "atencion", bateria=ev.valor)
        elif ev.valor < p.umbral("bateria_info_pct"):
            await disparar("R09_BATERIA", "info", bateria=ev.valor)
        elif ev.valor >= 30:
            await al.auto_resolver(s, p, "R09_BATERIA", "Batería recargada")
    elif sub == "en_muneca":
        p.fuera_muneca_desde = None
        await al.auto_resolver(s, p, "R10_FUERA_MUNECA_NOCHE", "Se volvió a poner el reloj")
    elif sub == "fuera_muneca":
        p.fuera_muneca_desde = p.fuera_muneca_desde or ev.ts
    return out


async def senal_recibida(s: AsyncSession, p: PersonaVivo) -> None:
    """Cualquier evento del reloj: si estaba sin datos, vuelve a activo y se cierra R08 sola."""
    if p.sin_datos:
        p.sin_datos = False
        if p.dispositivo_id:
            d = await s.get(Dispositivo, p.dispositivo_id)
            if d is not None:
                d.estado = "activo"
        await al.auto_resolver(s, p, "R08_SIN_DATOS", "El reloj volvió a enviar datos")
        vivo.encolar_persona(p)


# ---------------------------------------------------------------------- reglas temporales
def umbral_sin_datos_min(p: PersonaVivo) -> float:
    return p.umbral("sin_datos_min_4g") if p.fuente in FUENTES_4G else p.umbral("sin_datos_min_consumo")


async def tick(s: AsyncSession) -> int:
    """Evalúa R08, R10, R11 y el escalamiento. Devuelve cuántas alertas tocó."""
    t = ahora()
    c = reglas_cfg()
    n = 0
    for p in list(vivo.personas.values()):
        if not p.monitoreado or p.org_id not in vivo.orgs:
            continue
        org = vivo.orgs[p.org_id]
        # R08: el reloj no habla
        if p.ultima_senal is not None and not p.sin_datos:
            minutos = (t - p.ultima_senal).total_seconds() / 60
            if minutos > umbral_sin_datos_min(p):
                p.sin_datos = True
                d = await s.get(Dispositivo, p.dispositivo_id)
                if d is not None:
                    d.estado = "sin_datos"
                await al.abrir_o_actualizar(s, p, "R08_SIN_DATOS", "atencion", t, None, p.zona,
                                            {"minutos_sin_datos": int(minutos), "umbral_min": int(umbral_sin_datos_min(p))})
                n += 1
        # R10: fuera de la muñeca de noche (ELEAM)
        if org.es_eleam and p.fuera_muneca_desde is not None and _es_noche(t):
            desde = max(p.fuera_muneca_desde, _inicio_noche(t))
            if t - desde >= timedelta(minutes=c["fuera_muneca_noche_min"]) and p.r10_avisada != desde:
                # Una vez por episodio y noche: si el equipo ya la resolvió, sigue resuelta aunque no se ponga el reloj.
                p.r10_avisada = desde
                if not vivo.alerta_activa(p.id, "R10_FUERA_MUNECA_NOCHE") and not await _r10_atendida(s, p, desde):
                    await al.abrir_o_actualizar(s, p, "R10_FUERA_MUNECA_NOCHE", "atencion", t, None, p.zona,
                                                {"desde": p.fuera_muneca_desde.isoformat()})
                    n += 1
        # R11: sin pasos en la mañana (Familia, autovalente)
        if not org.es_eleam and p.movilidad == "autovalente" and "actividad" in p.alcances:
            n += await _r11(s, p, t)
    # Escalamiento de críticas sin reconocer (ELEAM)
    limite = t - timedelta(minutes=c["escalamiento_min"])
    for a_d in list(vivo.alertas.values()):
        if a_d["severidad"] != "critica" or a_d["estado"] != "abierta" or a_d["escalada_en"]:
            continue
        org = vivo.orgs.get(uuid.UUID(a_d["organizacion_id"]))
        if org is None or not org.es_eleam:
            continue
        if datetime.fromisoformat(a_d["pide_atencion_desde"]) <= limite:
            a = await s.get(Alerta, uuid.UUID(a_d["id"]))
            if a is not None and a.estado == "abierta" and a.escalada_en is None:
                await al.escalar(s, a)
                n += 1
    return n


async def _r10_atendida(s: AsyncSession, p: PersonaVivo, desde: datetime) -> bool:
    """¿El equipo ya resolvió el R10 de este episodio? (la memoria se pierde al reiniciar la API)"""
    return (await s.execute(select(Alerta.id).where(
        Alerta.persona_id == p.id, Alerta.regla == "R10_FUERA_MUNECA_NOCHE", Alerta.estado == "resuelta",
        Alerta.abierta_en >= desde).limit(1))).first() is not None


def _inicio_noche(t: datetime) -> datetime:
    c = reglas_cfg()
    h, m = (int(x) for x in c["noche_desde"].split(":"))
    loc = t.astimezone(tz_local())
    ini = loc.replace(hour=h, minute=m, second=0, microsecond=0)
    if ini > loc:
        ini -= timedelta(days=1)
    return ini.astimezone(t.tzinfo)


async def _r11(s: AsyncSession, p: PersonaVivo, t: datetime) -> int:
    c = reglas_cfg()
    loc = t.astimezone(tz_local())
    hoy = loc.date()
    h, m = (int(x) for x in c["inactividad_hasta"].split(":"))
    if p.r11_evaluado == hoy or (loc.hour, loc.minute) < (h, m) or loc.hour >= h + 3:
        return 0
    p.r11_evaluado = hoy
    hd, md = (int(x) for x in c["inactividad_desde"].split(":"))
    base = inicio_dia_local(hoy)
    desde, hasta = base + timedelta(hours=hd, minutes=md), base + timedelta(hours=h, minutes=m)
    filas = (await s.execute(select(func.count(), func.coalesce(func.sum(Evento.valor), 0)).where(
        Evento.persona_id == p.id, Evento.subtipo == "pasos", Evento.ts >= desde, Evento.ts < hasta))).one()
    reportes, total = int(filas[0]), float(filas[1] or 0)
    # Sin reportes de pasos en la ventana no sabemos nada (lo cubre R08); con reportes en 0, es inactividad.
    if reportes > 0 and total == 0:
        await al.abrir_o_actualizar(s, p, "R11_INACTIVIDAD", "info", t, None, p.zona,
                                    {"desde": desde.isoformat(), "hasta": hasta.isoformat()})
        return 1
    return 0


def reiniciar_ventanas(delta: timedelta) -> None:
    """Tras un salto del reloj virtual: las rachas en curso se reinician y la última señal se corre.

    Sin esto, saltar de 10:00 a 03:10 dejaría todos los relojes "sin datos" (ver D-006).
    """
    t = ahora()
    for p in vivo.personas.values():
        p.fc_alta_desde = p.fc_baja_desde = None
        p.spo2_bajas = 0
        if p.fuera_muneca_desde is not None:
            p.fuera_muneca_desde = t
        if p.ultima_senal is not None and not p.sin_datos:
            p.ultima_senal = p.ultima_senal + delta
        p.r11_evaluado = t.astimezone(tz_local()).date()
