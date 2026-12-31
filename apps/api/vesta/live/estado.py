"""Estado en vivo (sección 4.2): snapshot en memoria por organización y difusión por WebSocket.

Es la fuente de verdad "rápida" de la UI: última ubicación, signos, batería, alertas activas. Se arma desde
la base al iniciar (`cargar`) y se mantiene con cada evento aceptado. El filtrado por rol (sección 7) se
hace aquí, en el servidor, antes de enviar cualquier cosa.
"""

from __future__ import annotations

import asyncio
import contextlib
import dataclasses
import logging
import typing
import uuid
from collections import OrderedDict, deque
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from vesta_sim import geo

from ..core.config import plan as plan_cfg
from ..core.config import umbrales_default
from ..core.tiempo import ahora, tz_local
from ..domain.catalogo import (
    CAPACIDADES,
    FUENTE_INFO,
    FUENTES_4G,
    REGLAS,
    ROL_VINCULADO,
    ROLES_ELEAM,
    SEVERIDAD_ORDEN,
)
from ..domain.models import (
    Alerta,
    Consentimiento,
    Dispositivo,
    Evento,
    Membresia,
    Organizacion,
    PersonaMayor,
    Plano,
    Sitio,
    Usuario,
    VinculoFamiliar,
)

log = logging.getLogger("vesta.vivo")


def iso(t: datetime | None) -> str | None:
    return t.isoformat() if t else None


def _desde_en_org(p: PersonaMayor) -> datetime | None:
    """Desde cuándo vive donde vive. `vuelve_en` lo pone el escenario S10, que la devuelve a su casa sin tocar la historia."""
    h = next((h for h in p.historial_organizaciones or [] if h.get("hasta") is None), None)
    return datetime.fromisoformat(h.get("vuelve_en") or h["desde"]) if h else None


@dataclass
class OrgInfo:
    id: uuid.UUID
    slug: str
    tipo: str
    nombre: str
    plan: str
    sitio_id: uuid.UUID
    sitio_nombre: str
    comuna: str
    lat: float
    lon: float
    geocerca: dict[str, Any]
    plano: dict[str, Any] | None
    beacons: dict[str, str] = field(default_factory=dict)

    @property
    def es_eleam(self) -> bool:
        return self.tipo == "ELEAM"

    @property
    def usa_beacons(self) -> bool:
        return bool(plan_cfg(self.plan).get("beacons"))

    @property
    def tiempo_real(self) -> bool:
        """familia_gratis no recibe en vivo las alertas no críticas (D-011)."""
        return bool(plan_cfg(self.plan).get("alertas_tiempo_real", True))

    def resumen(self) -> dict[str, Any]:
        return {
            "id": str(self.id), "slug": self.slug, "tipo": self.tipo, "nombre": self.nombre, "plan": self.plan,
            "sitio": {"id": str(self.sitio_id), "nombre": self.sitio_nombre, "comuna": self.comuna, "lat": self.lat,
                      "lon": self.lon, "geocerca": self.geocerca},
        }


@dataclass
class Vinculo:
    usuario_id: uuid.UUID
    persona_id: uuid.UUID
    parentesco: str
    conexion_familia_activa: bool
    recibe_criticas: bool


@dataclass
class PersonaVivo:
    id: uuid.UUID
    org_id: uuid.UUID
    ref: str | None
    nombres: str
    apellidos: str
    edad: int
    habitacion: str | None
    cama: str | None
    movilidad: str
    flags: list[str]
    umbrales_override: dict[str, Any] | None
    iniciales: str
    # dispositivo
    dispositivo_id: uuid.UUID | None = None
    fuente: str | None = None
    id_externo: str | None = None
    modelo: str | None = None
    # consentimiento vigente
    consentimiento_id: uuid.UUID | None = None
    alcances: set[str] = field(default_factory=set)
    representante: str | None = None  # nombre de quien representa según la última versión, aunque esté revocada
    en_org_desde: datetime | None = None  # las posiciones de antes son de otro lugar: no dicen si está aquí
    # dinámico
    zona: str | None = None
    lat: float | None = None
    lon: float | None = None
    precision_m: float | None = None
    pos_ts: datetime | None = None
    en_sitio: bool | None = None
    afuera_desde: datetime | None = None
    fc: float | None = None
    fc_ts: datetime | None = None
    spo2: float | None = None
    spo2_ts: datetime | None = None
    pasos_hoy: int = 0
    pasos_dia: date | None = None
    sueno_min: float | None = None
    sueno_ts: datetime | None = None
    bateria: int | None = None
    bateria_ts: datetime | None = None
    en_muneca: bool | None = None
    muneca_ts: datetime | None = None
    ultima_senal: datetime | None = None  # recibido_en más reciente (¿el reloj habla?)
    ultimo_dato: datetime | None = None  # ts más reciente (¿de cuándo es lo último que sabemos?)
    latencia_s: float | None = None
    sin_datos: bool = False
    # memoria de reglas
    fc_alta_desde: datetime | None = None
    fc_baja_desde: datetime | None = None
    fc_evaluada: datetime | None = None  # ts de la última lectura que vio el motor
    spo2_bajas: int = 0
    fuera_muneca_desde: datetime | None = None
    r10_avisada: datetime | None = None  # episodio (inicio) que ya generó su R10
    r11_evaluado: date | None = None

    @property
    def monitoreado(self) -> bool:
        return self.dispositivo_id is not None and self.consentimiento_id is not None

    @property
    def esperando(self) -> bool:
        """El reloj ya está asignado pero todavía no manda nada: no sabemos si está bien."""
        return self.monitoreado and self.ultima_senal is None

    def pasos_de_hoy(self) -> int:
        """`pasos_hoy` se pone en cero con el primer reporte del día; antes de ese reporte todavía es lo de ayer."""
        return self.pasos_hoy if self.pasos_dia == ahora().astimezone(tz_local()).date() else 0

    @property
    def nombre_corto(self) -> str:
        return f"{self.nombres.split()[0]} {self.apellidos.split()[0]}"

    def umbral(self, clave: str) -> float:
        if self.umbrales_override and clave in self.umbrales_override:
            return float(self.umbrales_override[clave])
        return float(umbrales_default()[clave])


@dataclass
class Suscriptor:
    usuario_id: uuid.UUID
    org_id: uuid.UUID
    rol: str
    cola: asyncio.Queue
    personas: set[uuid.UUID] | None = None  # None = todas las de la org

    @property
    def vinculado(self) -> bool:
        return self.rol == ROL_VINCULADO


class EstadoVivo:
    def __init__(self) -> None:
        self.orgs: dict[uuid.UUID, OrgInfo] = {}
        self.org_por_slug: dict[str, uuid.UUID] = {}
        self.personas: dict[uuid.UUID, PersonaVivo] = {}
        self.dispositivos: dict[tuple[str, str], tuple[uuid.UUID, uuid.UUID | None]] = {}
        self.alertas: dict[uuid.UUID, dict[str, Any]] = {}  # activas (abierta | reconocida)
        self.vinculos: list[Vinculo] = []
        self.directores: dict[uuid.UUID, set[uuid.UUID]] = {}
        self.usuarios: dict[uuid.UUID, str] = {}
        self.suscriptores: list[Suscriptor] = []
        self.pendientes: list[tuple[uuid.UUID | None, dict[str, Any], uuid.UUID | None]] = []
        self.vistos: OrderedDict[tuple[str, str], None] = OrderedDict()
        self.log_crudo: deque[dict[str, Any]] = deque(maxlen=200)
        self.latencias: dict[str, deque[float]] = {}
        self.demo_subs: list[asyncio.Queue] = []
        self.cargado = False
        # Con varias instancias (vesta/coordinacion.py) recibe lo emitido aquí para repartirlo a las demás.
        self.publicador: Callable[[list[dict[str, Any]]], None] | None = None

    # ------------------------------------------------------------------ carga
    async def cargar(self, s: AsyncSession) -> None:
        """Rehace todo desde la base. Se arma aparte y se cambia de una vez: nadie ve un estado a medias."""
        nuevo = EstadoVivo()
        await nuevo._llenar(s)
        conservar = {k: getattr(self, k) for k in ("suscriptores", "demo_subs", "log_crudo", "latencias", "publicador")}
        self.__dict__.update(nuevo.__dict__)
        self.__dict__.update(conservar)

    async def _llenar(self, s: AsyncSession) -> None:
        planos = {p.sitio_id: p.json for p in (await s.execute(select(Plano))).scalars()}
        for o, si in (await s.execute(select(Organizacion, Sitio).join(Sitio, Sitio.organizacion_id == Organizacion.id))).all():
            plano = planos.get(si.id)
            beacons = {b["id"]: b["zona"] for b in (plano or {}).get("beacons", [])}
            self.orgs[o.id] = OrgInfo(o.id, o.slug, o.tipo, o.nombre, o.plan, si.id, si.nombre, si.comuna, si.lat, si.lon,
                                      si.geocerca, plano, beacons)
            self.org_por_slug[o.slug] = o.id
        self.usuarios = {u.id: u.nombre for u in (await s.execute(select(Usuario))).scalars()}
        for m in (await s.execute(select(Membresia).where(Membresia.rol == "director"))).scalars():
            self.directores.setdefault(m.organizacion_id, set()).add(m.usuario_id)
        self.vinculos = [
            Vinculo(v.usuario_id, v.persona_id, v.parentesco, v.conexion_familia_activa, v.recibe_criticas)
            for v in (await s.execute(select(VinculoFamiliar))).scalars()
        ]
        for p in (await s.execute(select(PersonaMayor))).scalars():
            self.personas[p.id] = PersonaVivo(
                id=p.id, org_id=p.organizacion_id, ref=p.ref_demo, nombres=p.nombres, apellidos=p.apellidos, edad=p.edad,
                habitacion=p.habitacion_id, cama=p.cama, movilidad=p.movilidad, flags=list(p.flags_cuidado or []),
                umbrales_override=p.umbrales_override, iniciales=p.foto_avatar,
                en_org_desde=_desde_en_org(p),
            )
        for d in (await s.execute(select(Dispositivo))).scalars():
            self.dispositivos[(d.fuente, d.id_externo)] = (d.id, d.persona_id)
            p = self.personas.get(d.persona_id) if d.persona_id else None
            if p:
                p.dispositivo_id, p.fuente, p.id_externo, p.modelo = d.id, d.fuente, d.id_externo, d.modelo_ficticio
                p.ultima_senal, p.bateria, p.en_muneca = d.ultima_senal, d.bateria, d.en_muneca
                p.sin_datos = d.estado == "sin_datos"
        for c in (await s.execute(select(Consentimiento).where(Consentimiento.reemplazado_en.is_(None),
                                                                Consentimiento.revocado_en.is_(None)))).scalars():
            p = self.personas.get(c.persona_id)
            if p:
                p.consentimiento_id, p.alcances = c.id, set(c.alcances)
        for pid, rep in (await s.execute(select(Consentimiento.persona_id, Consentimiento.representante)
                                         .order_by(Consentimiento.version))).all():
            if pid in self.personas:
                self.personas[pid].representante = (rep or {}).get("nombre")
        for p in self.personas.values():
            await self._cargar_dinamico(s, p)
        for a in (await s.execute(select(Alerta).where(Alerta.estado != "resuelta"))).scalars():
            self.alertas[a.id] = self.alerta_dict(a)
        self.cargado = True

    async def _ultimo(self, s: AsyncSession, pid: uuid.UUID, *subtipos: str, desde: datetime | None = None) -> Evento | None:
        q = select(Evento).where(Evento.persona_id == pid, Evento.subtipo.in_(subtipos)).order_by(Evento.ts.desc()).limit(1)
        if desde is not None:
            q = q.where(Evento.ts >= desde)
        return (await s.execute(q)).scalar_one_or_none()

    async def _cargar_dinamico(self, s: AsyncSession, p: PersonaVivo) -> None:
        if p.dispositivo_id is None:
            return
        if e := await self._ultimo(s, p.id, "fc"):
            p.fc, p.fc_ts = e.valor, e.ts
        if e := await self._ultimo(s, p.id, "spo2"):
            p.spo2, p.spo2_ts = e.valor, e.ts
        if e := await self._ultimo(s, p.id, "sueno_min"):
            p.sueno_min, p.sueno_ts = e.valor, e.ts
        if e := await self._ultimo(s, p.id, "gps", "zona_beacon", "entra_geocerca", "sale_geocerca", desde=p.en_org_desde):
            p.zona, p.lat, p.lon, p.precision_m, p.pos_ts = e.zona, e.lat, e.lon, e.precision_m, e.ts
            org = self.orgs[p.org_id]
            if e.lat is not None and e.lon is not None:
                p.en_sitio = geo.dentro_geocerca(org.geocerca, org.lat, org.lon, e.lat, e.lon)
            else:
                p.en_sitio = e.zona != "fuera"
            if p.en_sitio is False and (sale := await self._ultimo(s, p.id, "sale_geocerca")):
                p.afuera_desde = sale.ts
        if p.zona is None:
            p.zona = self._zona_por_defecto(p)
        if p.en_muneca is False and (e := await self._ultimo(s, p.id, "fuera_muneca")):
            p.fuera_muneca_desde = e.ts
        ult = (await s.execute(select(func.max(Evento.ts)).where(Evento.persona_id == p.id))).scalar_one_or_none()
        p.ultimo_dato = p.bateria_ts = p.muneca_ts = _aware(ult)
        if (e := await self._ultimo_evento(s, p.id)) is not None:
            ts_max = (await s.execute(select(func.max(Evento.ts)).where(
                Evento.persona_id == p.id, Evento.recibido_en == e.recibido_en))).scalar_one()
            p.latencia_s = max(0.0, (e.recibido_en - _aware(ts_max)).total_seconds())
        await self.recalcular_pasos(s, p)

    async def _ultimo_evento(self, s: AsyncSession, pid: uuid.UUID) -> Evento | None:
        q = select(Evento).where(Evento.persona_id == pid).order_by(Evento.recibido_en.desc()).limit(1)
        return (await s.execute(q)).scalar_one_or_none()

    async def recalcular_pasos(self, s: AsyncSession, p: PersonaVivo) -> None:
        hoy = ahora().astimezone(tz_local()).date()
        desde = inicio_dia_local(hoy)
        total = (await s.execute(select(func.coalesce(func.sum(Evento.valor), 0)).where(
            Evento.persona_id == p.id, Evento.subtipo == "pasos", Evento.ts >= desde))).scalar_one()
        p.pasos_hoy, p.pasos_dia = int(total or 0), hoy

    def _zona_por_defecto(self, p: PersonaVivo) -> str | None:
        org = self.orgs[p.org_id]
        if "ubicacion" not in p.alcances:
            return None
        return p.habitacion if org.es_eleam else "casa"

    async def recargar_persona(self, s: AsyncSession, pid: uuid.UUID) -> None:
        """Después de un traslado, cambio de dispositivo o consentimiento: rehace la persona desde la base."""
        p0 = await s.get(PersonaMayor, pid)
        if p0 is None:
            self.personas.pop(pid, None)
            return
        self.personas[pid] = PersonaVivo(
            id=p0.id, org_id=p0.organizacion_id, ref=p0.ref_demo, nombres=p0.nombres, apellidos=p0.apellidos,
            edad=p0.edad, habitacion=p0.habitacion_id, cama=p0.cama, movilidad=p0.movilidad,
            flags=list(p0.flags_cuidado or []), umbrales_override=p0.umbrales_override, iniciales=p0.foto_avatar,
            en_org_desde=_desde_en_org(p0), representante=self.personas[pid].representante if pid in self.personas else None,
        )
        p = self.personas[pid]
        self.dispositivos = {k: v for k, v in self.dispositivos.items() if v[1] != pid}
        for d in (await s.execute(select(Dispositivo).where(Dispositivo.persona_id == pid))).scalars():
            self.dispositivos[(d.fuente, d.id_externo)] = (d.id, pid)
            p.dispositivo_id, p.fuente, p.id_externo, p.modelo = d.id, d.fuente, d.id_externo, d.modelo_ficticio
            p.ultima_senal, p.bateria, p.en_muneca, p.sin_datos = d.ultima_senal, d.bateria, d.en_muneca, d.estado == "sin_datos"
        c = (await s.execute(select(Consentimiento).where(Consentimiento.persona_id == pid, Consentimiento.reemplazado_en.is_(None),
                                                           Consentimiento.revocado_en.is_(None)))).scalar_one_or_none()
        if c:
            p.consentimiento_id, p.alcances = c.id, set(c.alcances)
        await self._cargar_dinamico(s, p)
        if "ubicacion" not in p.alcances:
            self.limpiar_ubicacion(p)
        self.vinculos = [
            Vinculo(v.usuario_id, v.persona_id, v.parentesco, v.conexion_familia_activa, v.recibe_criticas)
            for v in (await s.execute(select(VinculoFamiliar))).scalars()
        ]
        for a in list(self.alertas.values()):
            if a["persona_id"] == str(pid):
                a["organizacion_id"], a["habitacion"] = str(p.org_id), p.habitacion

    def limpiar_ubicacion(self, p: PersonaVivo) -> None:
        p.zona = p.lat = p.lon = p.precision_m = p.pos_ts = None
        p.en_sitio = None
        p.afuera_desde = None

    # ------------------------------------------------------------------ consultas
    def dispositivo(self, fuente: str, id_externo: str) -> tuple[uuid.UUID, uuid.UUID | None] | None:
        return self.dispositivos.get((fuente, id_externo))

    def personas_de(self, org_id: uuid.UUID) -> list[PersonaVivo]:
        return [p for p in self.personas.values() if p.org_id == org_id]

    def alertas_de_persona(self, pid: uuid.UUID) -> list[dict[str, Any]]:
        return [a for a in self.alertas.values() if a["persona_id"] == str(pid)]

    def alerta_activa(self, pid: uuid.UUID, regla: str) -> dict[str, Any] | None:
        for a in self.alertas.values():
            if a["persona_id"] == str(pid) and a["regla"] == regla:
                return a
        return None

    def vinculos_de(self, pid: uuid.UUID) -> list[Vinculo]:
        return [v for v in self.vinculos if v.persona_id == pid]

    def visto(self, fuente: str, id_externo: str) -> bool:
        return (fuente, id_externo) in self.vistos

    def marcar_visto(self, fuente: str, id_externo: str) -> None:
        self.vistos[(fuente, id_externo)] = None
        if len(self.vistos) > 20000:
            self.vistos.popitem(last=False)

    def estado(self, p: PersonaVivo) -> str:
        if not p.monitoreado:
            return "sin_monitoreo"
        sev = max((SEVERIDAD_ORDEN[a["severidad"]] for a in self.alertas_de_persona(p.id)), default=0)
        if sev >= 3:
            return "critica"
        if p.sin_datos or p.esperando:
            return "sin_datos"
        if sev == 2:
            return "atencion"
        return "ok"

    # ------------------------------------------------------------------ serialización
    def persona_dict(self, p: PersonaVivo, completo: bool = True) -> dict[str, Any]:
        org = self.orgs[p.org_id]
        ubic_ok = "ubicacion" in p.alcances
        # Retirar un permiso también deja de mostrar lo que ya se había medido (D-048).
        vit_ok, act_ok = "vitales" in p.alcances, "actividad" in p.alcances
        resumen = None
        if ubic_ok and p.en_sitio is not None:
            if org.es_eleam:
                resumen = "en_residencia" if p.en_sitio else "fuera"
            else:
                resumen = "en_casa" if p.en_sitio else "afuera"
        alertas = sorted(self.alertas_de_persona(p.id), key=lambda a: (-SEVERIDAD_ORDEN[a["severidad"]], a["abierta_en"]))
        d: dict[str, Any] = {
            "id": str(p.id), "organizacion_id": str(p.org_id), "org_slug": org.slug, "org_tipo": org.tipo,
            "org_nombre": org.nombre, "ref": p.ref, "nombres": p.nombres, "apellidos": p.apellidos,
            "nombre_corto": p.nombre_corto, "iniciales": p.iniciales, "edad": p.edad, "movilidad": p.movilidad,
            "flags": p.flags, "habitacion": p.habitacion, "cama": p.cama,
            "estado": self.estado(p), "monitoreado": p.monitoreado, "alcances": sorted(p.alcances),
            "ubicacion_autorizada": ubic_ok, "ubicacion_resumen": resumen, "afuera_desde": iso(p.afuera_desde),
            "zona": p.zona if ubic_ok else None, "lat": p.lat if ubic_ok else None, "lon": p.lon if ubic_ok else None,
            "precision_m": p.precision_m if ubic_ok else None, "pos_ts": iso(p.pos_ts) if ubic_ok else None,
            "fc": p.fc if vit_ok else None, "fc_ts": iso(p.fc_ts) if vit_ok else None,
            "spo2": p.spo2 if vit_ok else None, "spo2_ts": iso(p.spo2_ts) if vit_ok else None,
            "pasos_hoy": p.pasos_de_hoy() if act_ok else None,
            "sueno_min": p.sueno_min if vit_ok else None, "sueno_ts": iso(p.sueno_ts) if vit_ok else None,
            "bateria": p.bateria, "en_muneca": p.en_muneca, "ultima_senal": iso(p.ultima_senal),
            "ultimo_dato": iso(p.ultimo_dato), "latencia_s": p.latencia_s, "sin_datos": p.sin_datos or p.esperando,
            "datos_hasta": iso(p.ultima_senal - timedelta(seconds=p.latencia_s))
            if p.ultima_senal is not None and p.latencia_s is not None else None,
            "dispositivo": None if p.dispositivo_id is None else {
                "id": str(p.dispositivo_id), "fuente": p.fuente, "id_externo": p.id_externo, "modelo": p.modelo,
                "nombre_fuente": FUENTE_INFO[p.fuente]["nombre"] if p.fuente in FUENTE_INFO else p.fuente,
                "en_lote": p.fuente not in FUENTES_4G,
            },
            "alertas_activas": [a["id"] for a in alertas],
            "alerta_principal": alertas[0]["titulo"] if alertas else None,
        }
        if completo and p.fuente in CAPACIDADES:
            d["capacidades"] = CAPACIDADES[p.fuente]
        return d

    def alerta_dict(self, a: Alerta) -> dict[str, Any]:
        p = self.personas.get(a.persona_id)
        return {
            "id": str(a.id), "persona_id": str(a.persona_id), "organizacion_id": str(a.organizacion_id),
            "persona_nombre": p.nombre_corto if p else None, "iniciales": p.iniciales if p else None,
            # La pieza es de donde vive ahora: en el registro de una residencia anterior no corresponde.
            "habitacion": p.habitacion if p and p.org_id == a.organizacion_id else None,
            "regla": a.regla, "titulo": REGLAS.get(a.regla, {}).get("titulo", a.regla), "severidad": a.severidad,
            "estado": a.estado, "abierta_en": iso(a.abierta_en),
            # Desde cuándo espera respuesta: cambia si la alerta empeora o se repite después de reconocida (D-047).
            "pide_atencion_desde": (a.detalle or {}).get("pide_atencion_desde") or iso(a.abierta_en), "actualizada_en": iso(a.actualizada_en),
            "reconocida_por": str(a.reconocida_por) if a.reconocida_por else None,
            "reconocida_por_nombre": self.usuarios.get(a.reconocida_por) if a.reconocida_por else None,
            "reconocida_en": iso(a.reconocida_en),
            "resuelta_por": str(a.resuelta_por) if a.resuelta_por else None,
            "resuelta_por_nombre": self.usuarios.get(a.resuelta_por) if a.resuelta_por else None,
            "resuelta_en": iso(a.resuelta_en), "tipo_resolucion": a.tipo_resolucion, "nota_resolucion": a.nota_resolucion,
            "zona": a.zona, "escalada_en": iso(a.escalada_en), "repeticiones": a.repeticiones, "detalle": a.detalle or {},
            "evento_origen_id": str(a.evento_origen_id) if a.evento_origen_id else None,
        }

    # ------------------------------------------------------------------ filtrado por rol (sección 7)
    def visible_para_vinculado(self, usuario_id: uuid.UUID, p: PersonaVivo) -> str:
        """'ok' | 'sin_vinculo' | 'conexion_inactiva' | 'sin_permiso'."""
        v = next((v for v in self.vinculos if v.usuario_id == usuario_id and v.persona_id == p.id), None)
        if v is None:
            return "sin_vinculo"
        if not v.conexion_familia_activa:
            return "conexion_inactiva"
        if "compartir_familia" not in p.alcances:
            return "sin_permiso"
        return "ok"

    def representa(self, usuario_id: uuid.UUID, p: PersonaVivo) -> bool:
        """El consentimiento guarda el nombre de quien representa. Si dos familiares vinculados se llaman igual no hay
        cómo saber cuál es: ninguno decide, y lo resuelve la dirección (D-067)."""
        if not p.representante:
            return False
        nombre = p.representante.strip().lower()
        tocayos = {v.usuario_id for v in self.vinculos if v.persona_id == p.id
                   and self.usuarios.get(v.usuario_id, "").strip().lower() == nombre}
        return tocayos == {usuario_id}

    def puede_auditar(self, usuario_id: uuid.UUID, p: PersonaVivo) -> bool:
        """El familiar ve quién miró los datos si hoy se los comparten, o si representa a la persona (D-051)."""
        return self.visible_para_vinculado(usuario_id, p) == "ok" or self.representa(usuario_id, p)

    def persona_para(self, rol: str, usuario_id: uuid.UUID, p: PersonaVivo) -> dict[str, Any] | None:
        if rol != ROL_VINCULADO:
            return self.persona_dict(p)
        vis = self.visible_para_vinculado(usuario_id, p)
        if vis == "sin_vinculo":
            return None
        org = self.orgs[p.org_id]
        if vis != "ok":
            return {"id": str(p.id), "organizacion_id": str(p.org_id), "org_slug": org.slug, "org_tipo": org.tipo,
                    "org_nombre": org.nombre, "nombres": p.nombres, "apellidos": p.apellidos, "nombre_corto": p.nombre_corto,
                    "iniciales": p.iniciales, "edad": p.edad, "bloqueo": vis, "estado": None,
                    "es_representante": self.representa(usuario_id, p)}
        d = self.persona_dict(p)
        for k in ("zona", "lat", "lon", "precision_m", "pos_ts", "habitacion", "cama", "afuera_desde"):
            d[k] = None
        d["vista_vinculado"] = True
        d["alertas_activas"] = [a["id"] for a in self.alertas_de_persona(p.id) if a["severidad"] == "critica"]
        if not d["alertas_activas"]:
            d["alerta_principal"] = None  # las que no son críticas no se le muestran
        return d

    def alerta_para(self, rol: str, usuario_id: uuid.UUID, a: dict[str, Any]) -> dict[str, Any] | None:
        p = self.personas.get(uuid.UUID(a["persona_id"]))
        if rol != ROL_VINCULADO:
            # Sin permiso de ubicación tampoco se muestra la que quedó guardada en la alerta (D-048).
            return a if p is None or "ubicacion" in p.alcances else {**a, "zona": None, "detalle": _sin_posicion(a)}
        if p is None or self.visible_para_vinculado(usuario_id, p) != "ok" or a["severidad"] != "critica":
            return None
        return {**a, "zona": None, "habitacion": None, "detalle": _sin_posicion(a)}

    def evento_para(self, rol: str, usuario_id: uuid.UUID, ev: dict[str, Any]) -> dict[str, Any] | None:
        if rol != ROL_VINCULADO:
            return ev
        p = self.personas.get(uuid.UUID(ev["persona_id"]))
        if p is None or self.visible_para_vinculado(usuario_id, p) != "ok" or ev["tipo"] == "ubicacion":
            return None
        return {**ev, "lat": None, "lon": None, "zona": None, "precision_m": None, "crudo": None}

    def snapshot(self, org_id: uuid.UUID, rol: str, usuario_id: uuid.UUID) -> dict[str, Any]:
        org = self.orgs[org_id]
        personas = []
        for p in sorted(self.personas_de(org_id), key=lambda x: (x.habitacion or "", x.cama or "", x.apellidos)):
            if (d := self.persona_para(rol, usuario_id, p)) is not None:
                personas.append(d)
        visibles = {d["id"] for d in personas}
        alertas = [x for a in self.alertas.values() if a["organizacion_id"] == str(org_id) and a["persona_id"] in visibles
                   and (x := self.alerta_para(rol, usuario_id, a)) is not None]
        alertas.sort(key=lambda a: (-SEVERIDAD_ORDEN[a["severidad"]], a["estado"] != "abierta", a["abierta_en"]))
        plano = org.plano if rol in ROLES_ELEAM else None
        return {"t": "snapshot", "org": org.resumen(), "rol": rol, "ahora": ahora().isoformat(), "plano": plano,
                "personas": personas, "alertas_abiertas": alertas, "umbrales": umbrales_default()}

    # ------------------------------------------------------------------ difusión
    def encolar(self, org_id: uuid.UUID | None, msg: dict[str, Any], persona_id: uuid.UUID | None = None) -> None:
        self.pendientes.append((org_id, msg, persona_id))

    def encolar_persona(self, p: PersonaVivo) -> None:
        self.encolar(p.org_id, {"t": "persona_estado", "persona_id": str(p.id)}, p.id)

    async def emitir_pendientes(self, publicar: bool = True) -> None:
        pend, self.pendientes = self.pendientes, []
        if publicar and pend and self.publicador is not None:
            self.publicador(self.relevo(pend))
        if not self.suscriptores:
            return
        # Colapsa persona_estado repetidos: solo el último por persona, con el estado completo.
        vistos: set[uuid.UUID] = set()
        finales: list[tuple[uuid.UUID | None, dict[str, Any], uuid.UUID | None]] = []
        for org_id, msg, pid in reversed(pend):
            if msg["t"] == "persona_estado":
                if pid in vistos:
                    continue
                vistos.add(pid)  # type: ignore[arg-type]
            finales.append((org_id, msg, pid))
        finales.reverse()
        for org_id, msg, pid in finales:
            if msg["t"] == "_quitar_acceso":
                self._cerrar_conexiones(uuid.UUID(msg["usuario_id"]), org_id)
            if msg["t"].startswith("_"):  # mensajes internos entre instancias
                continue
            for sub in list(self.suscriptores):
                if org_id is not None and sub.org_id != org_id and msg["t"] != "notificacion":
                    continue
                out = self._filtrar(sub, msg, pid)
                if out is not None:
                    with contextlib.suppress(asyncio.QueueFull):
                        sub.cola.put_nowait(out)

    def _cerrar_conexiones(self, usuario_id: uuid.UUID, org_id: uuid.UUID | None) -> None:
        """A quien le quitan el acceso se le corta también lo que ya tenía abierto (ver routers/ws.py)."""
        for sub in list(self.suscriptores):
            if sub.usuario_id == usuario_id and sub.org_id == org_id:
                self.desuscribir(sub)
                with contextlib.suppress(asyncio.QueueFull):
                    sub.cola.put_nowait({"t": "_cerrar"})

    def _filtrar(self, sub: Suscriptor, msg: dict[str, Any], pid: uuid.UUID | None) -> dict[str, Any] | None:
        t = msg["t"]
        if t == "notificacion":
            return msg if msg.get("usuario_id") == str(sub.usuario_id) else None
        if t == "reset":
            return msg
        if pid is not None and sub.personas is not None and pid not in sub.personas:
            return None
        if t == "persona_estado":
            p = self.personas.get(pid) if pid else None
            if p is None:
                return None
            d = self.persona_para(sub.rol, sub.usuario_id, p)
            if d is None:
                return None
            return {"t": "persona_estado", "persona_id": d["id"], "estado": d["estado"], "zona": d.get("zona"), "persona": d}
        if t == "alerta":
            a = self.alerta_para(sub.rol, sub.usuario_id, msg["alerta"])
            if a is None:
                return None
            org = self.orgs.get(sub.org_id)
            if org and not org.tiempo_real and a["severidad"] != "critica" and msg["accion"] in ("abierta", "actualizada"):
                return None
            return {**msg, "alerta": a}
        if t == "evento":
            ev = self.evento_para(sub.rol, sub.usuario_id, msg["evento"])
            return None if ev is None else {**msg, "evento": ev}
        if t == "plano":
            return msg if sub.rol in ROLES_ELEAM else None
        return msg

    def suscribir(self, usuario_id: uuid.UUID, org_id: uuid.UUID, rol: str) -> Suscriptor:
        personas = None
        if rol == ROL_VINCULADO:
            personas = {v.persona_id for v in self.vinculos if v.usuario_id == usuario_id}
        sub = Suscriptor(usuario_id, org_id, rol, asyncio.Queue(maxsize=2000), personas)
        self.suscriptores.append(sub)
        return sub

    def desuscribir(self, sub: Suscriptor) -> None:
        with contextlib.suppress(ValueError):
            self.suscriptores.remove(sub)

    def notificar(self, usuario_id: uuid.UUID, notif: dict[str, Any]) -> None:
        self.encolar(None, {"t": "notificacion", "usuario_id": str(usuario_id), "notificacion": notif})

    # ------------------------------------------------------------------ relevo entre instancias
    def relevo(self, pend: list[tuple[uuid.UUID | None, dict[str, Any], uuid.UUID | None]]) -> list[dict[str, Any]]:
        """Lo emitido aquí, listo para otra instancia: cada `persona_estado` lleva la persona completa."""
        out: list[dict[str, Any]] = []
        vistos: set[uuid.UUID | None] = set()
        for org_id, msg, pid in reversed(pend):
            it: dict[str, Any] = {"o": str(org_id) if org_id else None, "p": str(pid) if pid else None, "m": msg}
            if msg["t"] == "persona_estado":
                if pid in vistos:
                    continue
                vistos.add(pid)
                if pid is not None and (p := self.personas.get(pid)) is not None:
                    it["pv"] = persona_a_json(p)
            out.append(it)
        out.reverse()
        return out

    def aplicar_relevo(self, items: list[dict[str, Any]]) -> tuple[bool, list[tuple[uuid.UUID | None, dict[str, Any],
                                                                                 uuid.UUID | None]]]:
        """Aplica lo que emitió otra instancia. Devuelve (hay que recargar todo, mensajes para los suscriptores)."""
        recargar = False
        mensajes: list[tuple[uuid.UUID | None, dict[str, Any], uuid.UUID | None]] = []
        for it in items:
            if it.get("t") == "_crudo":
                self.registrar_crudo_remoto(it["item"], it.get("latencias") or [])
                continue
            msg = it["m"]
            t = msg["t"]
            org_id = uuid.UUID(it["o"]) if it.get("o") else None
            pid = uuid.UUID(it["p"]) if it.get("p") else None
            if t == "persona_estado" and it.get("pv"):
                self.aplicar_persona(it["pv"])
            elif t == "alerta":
                a = msg["alerta"]
                if a["estado"] == "resuelta":
                    self.alertas.pop(uuid.UUID(a["id"]), None)
                else:
                    self.alertas[uuid.UUID(a["id"])] = a
            elif t == "plano" and org_id in self.orgs:
                org = self.orgs[org_id]
                org.plano = msg["plano"]
                org.beacons = {b["id"]: b["zona"] for b in (msg["plano"] or {}).get("beacons", [])}
            elif t in RECARGA_TOTAL:
                recargar = True
            mensajes.append((org_id, msg, pid))
        return recargar, mensajes

    def aplicar_persona(self, d: dict[str, Any]) -> None:
        p = persona_desde_json(d)
        self.personas[p.id] = p
        self.dispositivos = {k: v for k, v in self.dispositivos.items() if v[1] != p.id}
        if p.dispositivo_id is not None and p.fuente and p.id_externo:
            self.dispositivos[(p.fuente, p.id_externo)] = (p.dispositivo_id, p.id)

    # ------------------------------------------------------------------ observabilidad demo
    def registrar_crudo(self, fuente: str, payload: Any, recibido: datetime, resultado: dict[str, Any],
                        latencias: list[float]) -> None:
        if isinstance(payload, bytes | bytearray):
            payload = payload.decode("utf-8", errors="replace")
        item = {"fuente": fuente, "recibido_en": recibido.isoformat(), "payload": payload, "resultado": resultado,
                "latencia_s": round(sum(latencias) / len(latencias), 1) if latencias else None}
        if self.publicador is not None:
            self.publicador([{"t": "_crudo", "item": item, "latencias": latencias}])
        self.registrar_crudo_remoto(item, latencias)

    def registrar_crudo_remoto(self, item: dict[str, Any], latencias: list[float]) -> None:
        self.log_crudo.append(item)
        fuente = item["fuente"]
        lat = self.latencias.setdefault(fuente, deque(maxlen=200))
        lat.extend(latencias)
        for q in list(self.demo_subs):
            with contextlib.suppress(asyncio.QueueFull):
                q.put_nowait({"t": "crudo", **item})

    def resumen_latencias(self) -> dict[str, dict[str, float | int]]:
        out = {}
        for f, vals in self.latencias.items():
            if vals:
                orden = sorted(vals)
                out[f] = {"n": len(orden), "p50_s": round(orden[len(orden) // 2], 1),
                          "p95_s": round(orden[min(len(orden) - 1, int(len(orden) * 0.95))], 1),
                          "max_s": round(orden[-1], 1)}
        return out


def _sin_posicion(a: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in (a.get("detalle") or {}).items() if k not in ("lat", "lon", "zona", "precision_m")}


def _aware(t: datetime | None) -> datetime | None:
    from datetime import UTC

    if t is None:
        return None
    return t if t.tzinfo else t.replace(tzinfo=UTC)


def inicio_dia_local(d: date) -> datetime:
    from datetime import UTC

    return datetime(d.year, d.month, d.day, tzinfo=tz_local()).astimezone(UTC)


def hace(minutos: float) -> datetime:
    return ahora() - timedelta(minutes=minutos)


# Tipos que otra instancia no puede aplicar por partes: rehace el estado desde la base.
RECARGA_TOTAL = {"reset", "recargar", "traslado", "_recargar"}


def _tipos_persona() -> dict[str, str]:
    hints = typing.get_type_hints(PersonaVivo)
    out: dict[str, str] = {}
    for f in dataclasses.fields(PersonaVivo):
        h = str(hints[f.name])
        if "UUID" in h:
            out[f.name] = "uuid"
        elif "datetime.datetime" in h:
            out[f.name] = "dt"
        elif "datetime.date" in h:
            out[f.name] = "date"
        elif h.startswith("set"):
            out[f.name] = "set"
    return out


_TIPOS_PERSONA = _tipos_persona()


def persona_a_json(p: PersonaVivo) -> dict[str, Any]:
    d: dict[str, Any] = {}
    for f in dataclasses.fields(p):
        v = getattr(p, f.name)
        if isinstance(v, uuid.UUID):
            v = str(v)
        elif isinstance(v, date):  # también datetime
            v = v.isoformat()
        elif isinstance(v, set):
            v = sorted(v)
        d[f.name] = v
    return d


def persona_desde_json(d: dict[str, Any]) -> PersonaVivo:
    kw: dict[str, Any] = {}
    for k, v in d.items():
        tipo = _TIPOS_PERSONA.get(k)
        if v is not None and tipo == "uuid":
            v = uuid.UUID(v)
        elif v is not None and tipo == "dt":
            v = datetime.fromisoformat(v)
        elif v is not None and tipo == "date":
            v = date.fromisoformat(v)
        elif tipo == "set":
            v = set(v or [])
        kw[k] = v
    return PersonaVivo(**kw)


vivo = EstadoVivo()
