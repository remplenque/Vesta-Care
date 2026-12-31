"""`make seed`: carga los YAML de seed/ y genera 24 h de historial con el generador base (sección 11)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import insert
from sqlalchemy.ext.asyncio import AsyncSession
from vesta_sim import generador as gen
from vesta_sim import geo
from vesta_sim.semilla import cargar as cargar_yaml
from vesta_sim.semilla import perfiles

from ..core.auth import hash_demo
from ..core.config import settings
from ..core.tiempo import tz_local
from ..domain.catalogo import ALCANCES, FUENTE_INFO
from ..domain.models import (
    Alerta,
    Auditoria,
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
    uid,
)
from .historial import Historial

VERSION_TEXTO = "v2026.1"


def ultima_ocurrencia(ahora: datetime, hhmm: str, antes_de: datetime | None = None) -> datetime:
    """Última vez (antes de `antes_de` o de `ahora`) que fue HH:MM en America/Santiago."""
    limite = antes_de or ahora
    h, m = (int(x) for x in hhmm.split(":"))
    loc = limite.astimezone(tz_local())
    cand = loc.replace(hour=h, minute=m, second=0, microsecond=0)
    if cand >= loc:
        cand -= timedelta(days=1)
    return cand.astimezone(UTC)


def iniciales(nombres: str, apellidos: str) -> str:
    return (nombres.strip()[:1] + apellidos.strip()[:1]).upper()


async def sembrar(session: AsyncSession, ahora: datetime | None = None, horas: int | None = None,
                  grueso: bool | None = None) -> dict[str, Any]:
    cfg = settings()
    ahora = (ahora or datetime.now(UTC)).astimezone(UTC).replace(microsecond=0)
    horas = cfg.seed_horas if horas is None else horas
    grueso = cfg.seed_historial_grueso if grueso is None else grueso
    datos = cargar_yaml(str(cfg.seed_dir))
    perf = perfiles(str(cfg.seed_dir), cfg.sim_seed)
    hace = lambda **kw: ahora - timedelta(**kw)  # noqa: E731

    # ---------------------------------------------------------------- organizaciones, sitios, planos
    org_ids: dict[str, uuid.UUID] = {}
    org_tipo: dict[str, str] = {}
    sitio_ids: dict[str, uuid.UUID] = {}
    for o in datos["organizaciones"]:
        oid = uid("org", o["id"])
        org_ids[o["id"]] = oid
        org_tipo[o["id"]] = o["tipo"]
        session.add(Organizacion(id=oid, slug=o["id"].removeprefix("org-"), tipo=o["tipo"], nombre=o["nombre"],
                                 plan=o["plan"], creada_en=hace(days=400)))
        s = o["sitio"]
        sid = uid("sitio", o["id"])
        sitio_ids[o["id"]] = sid
        plano_id = uid("plano", o["id"]) if o["id"] in datos["planos"] else None
        session.add(Sitio(id=sid, organizacion_id=oid, nombre=s["nombre"], direccion_ficticia=s.get("direccion_ficticia", ""),
                          comuna=s["comuna"], lat=s["lat"], lon=s["lon"], geocerca=s["geocerca"], plano_id=plano_id))
    await session.flush()
    for o in datos["organizaciones"]:
        if o["id"] in datos["planos"]:
            session.add(Plano(id=uid("plano", o["id"]), sitio_id=sitio_ids[o["id"]], json=datos["planos"][o["id"]],
                              actualizado_en=hace(days=30)))
    await session.flush()

    # ---------------------------------------------------------------- usuarios
    pw = hash_demo(datos["usuarios"].get("password_demo", "vesta1234"))
    usuarios: dict[str, uuid.UUID] = {}
    for u in datos["usuarios"]["usuarios"]:
        usid = uid("usuario", u["email"])
        usuarios[u["nombre"]] = usid
        session.add(Usuario(id=usid, nombre=u["nombre"], email=u["email"], password_hash=pw, turno=u.get("turno")))
    await session.flush()
    for u in datos["usuarios"]["usuarios"]:
        usid = usuarios[u["nombre"]]
        if u["rol"] != "familiar_vinculado":
            session.add(Membresia(usuario_id=usid, organizacion_id=org_ids[u["org"]], rol=u["rol"]))
        if u.get("ademas"):
            session.add(Membresia(usuario_id=usid, organizacion_id=org_ids[u["ademas"]["org"]], rol=u["ademas"]["rol"]))

    # ---------------------------------------------------------------- personas, dispositivos, consentimientos
    persona_ids: dict[str, uuid.UUID] = {}
    eventos: list[dict[str, Any]] = []
    auditoria: list[Auditoria] = []
    for p in datos["personas"]:
        ref = p["ref"]
        pid = uid("persona", ref)
        persona_ids[ref] = pid
        oid = org_ids[p["org"]]
        historial_orgs = [
            {
                "organizacion_id": str(org_ids[h["org"]]),
                "desde": hace(days=-h["desde_dias"]).isoformat(),
                "hasta": hace(days=-h["hasta_dias"]).isoformat() if h.get("hasta_dias") is not None else None,
            }
            for h in p.get("historial", [])
        ] or [{"organizacion_id": str(oid), "desde": hace(days=400).isoformat(), "hasta": None}]
        session.add(PersonaMayor(
            id=pid, organizacion_id=oid, ref_demo=ref, nombres=p["nombres"], apellidos=p["apellidos"], edad=p["edad"],
            sitio_id=sitio_ids[p["org"]], habitacion_id=p.get("habitacion"), cama=p.get("cama"),
            movilidad=p["movilidad"], flags_cuidado=list(p.get("flags") or []), umbrales_override=None,
            foto_avatar=iniciales(p["nombres"], p["apellidos"]), historial_organizaciones=historial_orgs,
        ))
    await session.flush()

    for p in datos["personas"]:
        ref, pid, oid = p["ref"], persona_ids[p["ref"]], org_ids[p["org"]]
        versiones: list[Consentimiento] = []
        c = p.get("consentimiento")
        if c:
            v1 = Consentimiento(
                id=uid("consentimiento", f"{ref}:1"), persona_id=pid, version=1, otorgado_por=c["otorgado_por"],
                representante=c.get("representante"), alcances=list(c["alcances"]), vigente_desde=hace(days=400),
                version_texto=VERSION_TEXTO, creado_por="seed",
            )
            versiones.append(v1)
            c2 = p.get("consentimiento_v2")
            if c2:
                t2 = hace(hours=c2.get("hace_horas", 30))
                v1.reemplazado_en = t2
                versiones.append(Consentimiento(
                    id=uid("consentimiento", f"{ref}:2"), persona_id=pid, version=2, otorgado_por=c2["otorgado_por"],
                    representante=c2.get("representante"), alcances=list(c2["alcances"]), vigente_desde=t2,
                    version_texto=VERSION_TEXTO, creado_por="seed", motivo="La persona pidió no compartir su ubicación",
                ))
            for v in versiones:
                session.add(v)
                auditoria.append(Auditoria(ts=v.vigente_desde, actor="seed", accion="consentimiento_version", persona_id=pid,
                                           organizacion_id=oid, detalle={"version": v.version, "alcances": v.alcances}))
        if p.get("consentimiento_rechazado"):
            r = p["consentimiento_rechazado"]
            auditoria.append(Auditoria(ts=hace(days=60), actor="seed", accion="consentimiento_rechazado", persona_id=pid,
                                       organizacion_id=oid, detalle={"por": r["por"], "parentesco": r.get("parentesco")}))

        disp = p.get("dispositivo")
        if not disp:
            continue
        did = uid("disp", str(disp["id_externo"]))
        perfil = perf[ref]
        # Rosa: las últimas N noches completas con menos de 5 h (insight de S07).
        if perfil.noches_sueno_corto:
            dias, d = set(), ahora
            while len(dias) < perfil.noches_sueno_corto:
                _, fin, _ = gen.sueno_noche(perfil, d)
                if fin < ahora:
                    dias.add(d.astimezone(gen.TZ).date())
                d -= timedelta(days=1)
            perfil.extra["dias_sueno_corto"] = dias

        def consentimiento_en(ts: datetime, alcance: str, _v=tuple(versiones)) -> uuid.UUID | None:
            for v in _v:
                fin = v.reemplazado_en or v.revocado_en
                if v.vigente_desde <= ts and (fin is None or ts < fin) and alcance in v.alcances:
                    return v.id
            return None

        h = Historial(perfil, pid, did, consentimiento_en, ahora, p.get("habitacion"))
        h.fino(horas)
        if grueso:
            h.grueso(horas, int(p.get("historial_dias", 7)))
        eventos.extend(h.filas)
        estado = "activo"
        if h.ultima_senal is None or (ahora - h.ultima_senal) > timedelta(minutes=30):
            estado = "sin_datos"
        session.add(Dispositivo(
            id=did, persona_id=pid, fuente=disp["fuente"], id_externo=str(disp["id_externo"]),
            modelo_ficticio=FUENTE_INFO[disp["fuente"]]["modelo"], estado=estado, ultima_senal=h.ultima_senal,
            bateria=h.bateria, en_muneca=h.en_muneca if h.en_muneca is not None else True, organizacion_id=oid,
        ))

    # Vínculos familiares (B2B2C)
    for u in datos["usuarios"]["usuarios"]:
        if u["rol"] == "familiar_vinculado":
            session.add(VinculoFamiliar(
                id=uid("vinculo", f"{u['email']}:{u['persona']}"), usuario_id=usuarios[u["nombre"]],
                persona_id=persona_ids[u["persona"]], parentesco=u.get("parentesco", "familiar"),
                conexion_familia_activa=bool(u.get("conexion_familia")), recibe_criticas=True, creado_en=hace(days=2),
            ))
    await session.flush()

    # ---------------------------------------------------------------- incidentes sembrados (11.8)
    alertas = _incidentes(ahora, datos, org_ids, persona_ids, usuarios, perf, eventos)
    for a in alertas:
        session.add(a)

    # ---------------------------------------------------------------- inserción masiva de eventos
    for i in range(0, len(eventos), 4000):
        await session.execute(insert(Evento), eventos[i : i + 4000])
    auditoria.append(Auditoria(ts=ahora, actor="sistema", accion="seed", detalle={"eventos": len(eventos), "horas": horas}))
    session.add_all(auditoria)
    await session.commit()
    return {
        "organizaciones": len(datos["organizaciones"]),
        "personas": len(datos["personas"]),
        "usuarios": len(datos["usuarios"]["usuarios"]),
        "eventos": len(eventos),
        "alertas": len(alertas),
        "ahora": ahora.isoformat(),
    }


def _incidentes(ahora, datos, org_ids, persona_ids, usuarios, perf, eventos) -> list[Alerta]:
    """r06 caída 06:40 resuelta; r07 batería 14:10 resuelta; Hernán salió 10:42 y volvió 12:15; r05 sin datos."""
    out: list[Alerta] = []
    aromos = org_ids["org-los-aromos"]

    def evento_extra(ref: str, tipo: str, subtipo: str, ts: datetime, alcance_ok=True, **kw) -> uuid.UUID:
        eid = uuid.uuid4()
        p = perf[ref]
        eventos.append({
            "id": eid, "persona_id": persona_ids[ref], "dispositivo_id": uid("disp", p.dispositivo), "fuente": p.fuente,
            "id_externo": f"seed:{ref}:{subtipo}:inc:{int(ts.timestamp())}", "tipo": tipo, "subtipo": subtipo,
            "valor": kw.get("valor"), "unidad": kw.get("unidad"), "lat": kw.get("lat"), "lon": kw.get("lon"),
            "precision_m": kw.get("precision_m"), "zona": kw.get("zona"), "ts": ts,
            "recibido_en": ts + timedelta(seconds=kw.get("latencia_s", 3)),
            "consentimiento_id": uid("consentimiento", f"{ref}:1"), "crudo": None,
        })
        return eid

    # r06: caída 06:40, resuelta por Jessica
    # Un incidente ya resuelto tiene que haber terminado: sembrar a las 14:15 no puede dejar una resolución a las 14:22.
    cerrado = ahora - timedelta(minutes=15)
    t = ultima_ocurrencia(ahora, "06:40", antes_de=cerrado)
    lat, lon = gen.posicion_en_zona(perf["r06"], "H3", t)
    e = evento_extra("r06", "alerta", "caida", t, lat=lat, lon=lon, zona="H3")
    out.append(Alerta(
        persona_id=persona_ids["r06"], organizacion_id=aromos, regla="R02_CAIDA", severidad="critica", estado="resuelta",
        abierta_en=t, actualizada_en=t + timedelta(minutes=7), reconocida_por=usuarios["Jessica Morales"],
        reconocida_en=t + timedelta(minutes=1), resuelta_por=usuarios["Jessica Morales"], resuelta_en=t + timedelta(minutes=7),
        tipo_resolucion="atendida", nota_resolucion="Se levantó sola al baño, sin lesiones.", evento_origen_id=e, zona="H3",
    ))
    # r07: batería baja 14:10, resuelta por Daniela
    t = ultima_ocurrencia(ahora, "14:10", antes_de=cerrado)
    e = evento_extra("r07", "dispositivo", "bateria", t, valor=13, unidad="%", zona="H4")
    out.append(Alerta(
        persona_id=persona_ids["r07"], organizacion_id=aromos, regla="R09_BATERIA", severidad="info", estado="resuelta",
        abierta_en=t, actualizada_en=t + timedelta(minutes=12), reconocida_por=usuarios["Daniela Soto"],
        reconocida_en=t + timedelta(minutes=4), resuelta_por=usuarios["Daniela Soto"], resuelta_en=t + timedelta(minutes=12),
        tipo_resolucion="atendida", nota_resolucion="Quedó cargando en la estación de enfermería.", evento_origen_id=e,
        zona="H4", detalle={"bateria": 13},
    ))
    # f02: salió 10:42 y volvió 12:15 (mismo día, antes de ahora)
    vuelta = ultima_ocurrencia(ahora, "12:15", antes_de=cerrado)
    salida = vuelta.astimezone(tz_local()).replace(hour=10, minute=42).astimezone(UTC)
    p = perf["f02"]
    fuera_lat, fuera_lon = geo.offset_a_latlon(p.sitio_lat, p.sitio_lon, 180, 240)
    lejos_lat, lejos_lon = geo.offset_a_latlon(p.sitio_lat, p.sitio_lon, 420, 610)
    evento_extra("f02", "ubicacion", "gps", salida, lat=fuera_lat, lon=fuera_lon, zona="fuera", latencia_s=300)
    e = evento_extra("f02", "ubicacion", "sale_geocerca", salida + timedelta(seconds=1), lat=fuera_lat, lon=fuera_lon,
                     zona="fuera", latencia_s=300)
    evento_extra("f02", "ubicacion", "gps", salida + timedelta(minutes=48), lat=lejos_lat, lon=lejos_lon, zona="fuera",
                 latencia_s=400)
    evento_extra("f02", "ubicacion", "gps", vuelta, lat=p.sitio_lat, lon=p.sitio_lon, zona="casa", latencia_s=200)
    evento_extra("f02", "ubicacion", "entra_geocerca", vuelta + timedelta(seconds=1), lat=p.sitio_lat, lon=p.sitio_lon,
                 zona="casa", latencia_s=200)
    # quitar las posiciones "en casa" del generador que caen mientras estaba afuera
    pid_f02 = persona_ids["f02"]
    eventos[:] = [ev for ev in eventos if not (ev["persona_id"] == pid_f02 and ev["subtipo"] == "gps" and ev["zona"] == "casa"
                                                and salida < ev["ts"] < vuelta and not ev["id_externo"].count(":inc:"))]
    out.append(Alerta(
        persona_id=pid_f02, organizacion_id=org_ids["org-fam-perez"], regla="R04_SALIDA", severidad="info", estado="resuelta",
        abierta_en=salida, actualizada_en=vuelta, resuelta_en=vuelta, tipo_resolucion="atendida",
        nota_resolucion="Volvió a casa", evento_origen_id=e, zona="fuera",
    ))
    # r05: reloj genérico sin señal hace 40 min -> R08 abierta
    sin = perf["r05"].sin_senal_min
    out.append(Alerta(
        persona_id=persona_ids["r05"], organizacion_id=aromos, regla="R08_SIN_DATOS", severidad="atencion", estado="abierta",
        abierta_en=ahora - timedelta(minutes=sin - 30), actualizada_en=ahora - timedelta(minutes=sin - 30), zona="H3",
        detalle={"minutos_sin_datos": sin, "umbral_min": 30},
    ))
    return out


TODOS_ALCANCES = list(ALCANCES)
