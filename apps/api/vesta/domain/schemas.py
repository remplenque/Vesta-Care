"""Esquemas Pydantic: contrato central `VestaEvento` y salida de los adaptadores."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from .catalogo import Fuente


def texto(maximo: int, minimo: int = 0) -> Any:
    """Sin espacios alrededor y con el largo de la columna: Postgres rechaza lo que no cabe."""
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=minimo, max_length=maximo)]


class EventoCrudoNormalizable(BaseModel):
    """Lo que devuelve un adaptador: todavía sin persona, consentimiento ni zona.

    `dispositivo_externo` es el IMEI o el device id de la fuente; `id_externo` identifica al evento
    (sirve para deduplicar por `(fuente, id_externo)`).
    """

    model_config = ConfigDict(frozen=False)

    fuente: Fuente
    dispositivo_externo: str
    id_externo: str
    tipo: Literal["vital", "ubicacion", "alerta", "actividad", "dispositivo"]
    subtipo: str
    valor: float | None = None
    unidad: str | None = None
    lat: float | None = None
    lon: float | None = None
    precision_m: float | None = None
    beacon: str | None = None
    ts: datetime
    recibido_en: datetime
    crudo: dict[str, Any] | None = None


class VestaEvento(BaseModel):
    """Contrato central (sección 5.2). El núcleo solo conoce esto."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    persona_id: UUID
    dispositivo_id: UUID
    fuente: Fuente
    id_externo: str
    tipo: Literal["vital", "ubicacion", "alerta", "actividad", "dispositivo"]
    subtipo: str
    valor: float | None = None
    unidad: str | None = None
    lat: float | None = None
    lon: float | None = None
    precision_m: float | None = None
    zona: str | None = None
    ts: datetime
    recibido_en: datetime
    consentimiento_id: UUID
    crudo: dict[str, Any] | None = None


class ResultadoIngesta(BaseModel):
    recibidos: int = 0
    aceptados: int = 0
    duplicados: int = 0
    rechazados_consentimiento: int = 0
    dispositivo_desconocido: int = 0
    descartados: int = 0  # valor imposible o fecha futura
    alertas: list[str] = Field(default_factory=list)


class LoginIn(BaseModel):
    email: texto(160)
    password: Annotated[str, StringConstraints(max_length=200)]


class ResolverIn(BaseModel):
    tipo: Literal["falsa_alarma", "atendida", "derivada"]
    nota: texto(500, 3)


class RepresentanteIn(BaseModel):
    nombre: texto(120) = ""
    parentesco: texto(60) | None = None
    respaldo_doc: texto(200) | None = None


class ConsentimientoIn(BaseModel):
    otorgado_por: Literal["persona", "representante"]
    representante: RepresentanteIn | None = None
    alcances: Annotated[list[Literal["vitales", "ubicacion", "alertas", "actividad", "compartir_familia"]], Field(max_length=5)]
    motivo: texto(200) | None = None


class TrasladoIn(BaseModel):
    org_destino: texto(80)
    nota: texto(500) | None = None


class AceptarTrasladoIn(BaseModel):
    habitacion_id: texto(16) | None = None
    cama: texto(4) | None = None
    reconfirmar_consentimiento: bool = True


class DispositivoIn(BaseModel):
    fuente: Literal["gcare_4g", "generic_4g", "health_connect", "healthkit"]
    id_externo: texto(64, 3)
    persona_id: UUID | None = None
    modelo_ficticio: texto(120) | None = None


class InvitacionIn(BaseModel):
    email: texto(160)
    nombre: texto(120) = ""
    rol: Literal["cuidador_secundario", "cuidador_principal", "familiar_vinculado", "cuidador"]
    persona_id: UUID | None = None


class VinculoConfigIn(BaseModel):
    recibe_criticas: bool | None = None
    conexion_familia_activa: bool | None = None
