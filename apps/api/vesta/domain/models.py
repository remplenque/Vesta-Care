"""Modelos ORM (sección 5.1 de la spec). Todas las entidades usan UUID; no se guarda RUT."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..core.db import Base, UTCDateTime

NAMESPACE_VESTA = uuid.UUID("6f1b6c1e-6c55-4b7a-9d2a-7e5a4f3b2c10")


def uid(tipo: str, ref: str) -> uuid.UUID:
    """UUID determinista para entidades sembradas (URLs y tests estables entre resets)."""
    return uuid.uuid5(NAMESPACE_VESTA, f"{tipo}:{ref}")


def nuevo_id() -> uuid.UUID:
    return uuid.uuid4()


class Organizacion(Base):
    __tablename__ = "organizaciones"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    tipo: Mapped[str] = mapped_column(String(16))  # ELEAM | FAMILIA
    nombre: Mapped[str] = mapped_column(String(160))
    plan: Mapped[str] = mapped_column(String(32))
    creada_en: Mapped[datetime] = mapped_column(UTCDateTime)
    sitios: Mapped[list[Sitio]] = relationship(back_populates="organizacion", lazy="selectin")


class Sitio(Base):
    __tablename__ = "sitios"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    organizacion_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizaciones.id", ondelete="CASCADE"))
    nombre: Mapped[str] = mapped_column(String(160))
    direccion_ficticia: Mapped[str] = mapped_column(String(200), default="")
    comuna: Mapped[str] = mapped_column(String(80))
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    geocerca: Mapped[dict] = mapped_column(JSON)
    plano_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    organizacion: Mapped[Organizacion] = relationship(back_populates="sitios")


class Plano(Base):
    __tablename__ = "planos"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    sitio_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sitios.id", ondelete="CASCADE"))
    json: Mapped[dict] = mapped_column(JSON)
    actualizado_en: Mapped[datetime] = mapped_column(UTCDateTime)


class PersonaMayor(Base):
    __tablename__ = "personas"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    organizacion_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizaciones.id"), index=True)
    ref_demo: Mapped[str | None] = mapped_column(String(16), nullable=True)  # clave del seed, no es RUT
    nombres: Mapped[str] = mapped_column(String(80))
    apellidos: Mapped[str] = mapped_column(String(120))
    edad: Mapped[int] = mapped_column(Integer)
    sitio_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sitios.id"))
    habitacion_id: Mapped[str | None] = mapped_column(String(16), nullable=True)
    cama: Mapped[str | None] = mapped_column(String(4), nullable=True)
    movilidad: Mapped[str] = mapped_column(String(16))
    flags_cuidado: Mapped[list] = mapped_column(JSON, default=list)
    umbrales_override: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    foto_avatar: Mapped[str] = mapped_column(String(4))  # iniciales; no se usan fotos reales
    historial_organizaciones: Mapped[list] = mapped_column(JSON, default=list)

    @property
    def nombre_completo(self) -> str:
        return f"{self.nombres} {self.apellidos}"

    @property
    def nombre_corto(self) -> str:
        return f"{self.nombres.split()[0]} {self.apellidos.split()[0]}"


class Dispositivo(Base):
    __tablename__ = "dispositivos"
    __table_args__ = (UniqueConstraint("fuente", "id_externo", name="uq_dispositivo_fuente_externo"),)
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    persona_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("personas.id"), nullable=True, index=True)
    fuente: Mapped[str] = mapped_column(String(24))
    id_externo: Mapped[str] = mapped_column(String(64))
    modelo_ficticio: Mapped[str] = mapped_column(String(120))
    estado: Mapped[str] = mapped_column(String(16), default="activo")
    ultima_senal: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    bateria: Mapped[int | None] = mapped_column(Integer, nullable=True)
    en_muneca: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    organizacion_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("organizaciones.id"), nullable=True)


class Usuario(Base):
    __tablename__ = "usuarios"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    nombre: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    turno: Mapped[str | None] = mapped_column(String(16), nullable=True)
    membresias: Mapped[list[Membresia]] = relationship(lazy="selectin", cascade="all, delete-orphan")


class SesionCerrada(Base):
    """Sesiones de las que alguien salió. La fila sobra cuando el token vence por su cuenta."""

    __tablename__ = "sesiones_cerradas"
    jti: Mapped[str] = mapped_column(String(32), primary_key=True)
    vence_en: Mapped[datetime] = mapped_column(UTCDateTime, index=True)


class Membresia(Base):
    __tablename__ = "membresias"
    usuario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), primary_key=True)
    organizacion_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organizaciones.id", ondelete="CASCADE"), primary_key=True
    )
    rol: Mapped[str] = mapped_column(String(32))


class VinculoFamiliar(Base):
    __tablename__ = "vinculos_familiares"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    usuario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), index=True)
    persona_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("personas.id", ondelete="CASCADE"), index=True)
    parentesco: Mapped[str] = mapped_column(String(40))
    conexion_familia_activa: Mapped[bool] = mapped_column(Boolean, default=False)
    recibe_criticas: Mapped[bool] = mapped_column(Boolean, default=True)
    creado_en: Mapped[datetime] = mapped_column(UTCDateTime)


class Consentimiento(Base):
    """Cada cambio crea una versión nueva. La anterior queda marcada `reemplazado_en`, nunca se edita."""

    __tablename__ = "consentimientos"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    persona_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("personas.id", ondelete="CASCADE"), index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    otorgado_por: Mapped[str] = mapped_column(String(16))  # persona | representante
    representante: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    alcances: Mapped[list] = mapped_column(JSON, default=list)
    vigente_desde: Mapped[datetime] = mapped_column(UTCDateTime)
    revocado_en: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    reemplazado_en: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    version_texto: Mapped[str] = mapped_column(String(32))
    creado_por: Mapped[str] = mapped_column(String(64), default="sistema")
    motivo: Mapped[str | None] = mapped_column(String(200), nullable=True)


class Evento(Base):
    """VestaEvento persistido (sección 5.2)."""

    __tablename__ = "eventos"
    __table_args__ = (
        UniqueConstraint("fuente", "id_externo", name="uq_evento_fuente_externo"),
        Index("ix_eventos_persona_ts", "persona_id", "ts"),
        Index("ix_eventos_persona_subtipo_ts", "persona_id", "subtipo", "ts"),
    )
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    persona_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("personas.id", ondelete="CASCADE"))
    dispositivo_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("dispositivos.id", ondelete="CASCADE"))
    fuente: Mapped[str] = mapped_column(String(24))
    id_externo: Mapped[str] = mapped_column(String(160))
    tipo: Mapped[str] = mapped_column(String(16))
    subtipo: Mapped[str] = mapped_column(String(24))
    valor: Mapped[float | None] = mapped_column(Float, nullable=True)
    unidad: Mapped[str | None] = mapped_column(String(12), nullable=True)
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    precision_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    zona: Mapped[str | None] = mapped_column(String(24), nullable=True)
    ts: Mapped[datetime] = mapped_column(UTCDateTime)
    recibido_en: Mapped[datetime] = mapped_column(UTCDateTime)
    consentimiento_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    crudo: Mapped[dict | None] = mapped_column(JSON, nullable=True)


class Alerta(Base):
    __tablename__ = "alertas"
    __table_args__ = (Index("ix_alertas_org_estado", "organizacion_id", "estado"),)
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    persona_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("personas.id", ondelete="CASCADE"), index=True)
    organizacion_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizaciones.id"))
    regla: Mapped[str] = mapped_column(String(32))
    severidad: Mapped[str] = mapped_column(String(12))  # info | atencion | critica
    estado: Mapped[str] = mapped_column(String(12), default="abierta")
    abierta_en: Mapped[datetime] = mapped_column(UTCDateTime)
    actualizada_en: Mapped[datetime] = mapped_column(UTCDateTime)
    reconocida_por: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    reconocida_en: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    resuelta_por: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    resuelta_en: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    tipo_resolucion: Mapped[str | None] = mapped_column(String(16), nullable=True)
    nota_resolucion: Mapped[str | None] = mapped_column(Text, nullable=True)
    evento_origen_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    zona: Mapped[str | None] = mapped_column(String(24), nullable=True)
    escalada_en: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    repeticiones: Mapped[int] = mapped_column(Integer, default=1)
    detalle: Mapped[dict | None] = mapped_column(JSON, nullable=True)


class Auditoria(Base):
    __tablename__ = "auditoria"
    __table_args__ = (Index("ix_auditoria_persona_ts", "persona_id", "ts"),)
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    ts: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
    actor: Mapped[str] = mapped_column(String(64))  # usuario_id | "sistema"
    actor_nombre: Mapped[str | None] = mapped_column(String(120), nullable=True)
    accion: Mapped[str] = mapped_column(String(48))
    persona_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    organizacion_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True, index=True)
    detalle: Mapped[dict | None] = mapped_column(JSON, nullable=True)


class Traslado(Base):
    __tablename__ = "traslados"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    persona_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("personas.id", ondelete="CASCADE"))
    org_origen_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    org_destino_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    iniciado_por: Mapped[uuid.UUID] = mapped_column(Uuid)
    estado: Mapped[str] = mapped_column(String(16), default="pendiente")  # pendiente | aceptado | rechazado
    habitacion_id: Mapped[str | None] = mapped_column(String(16), nullable=True)
    cama: Mapped[str | None] = mapped_column(String(4), nullable=True)
    nota: Mapped[str | None] = mapped_column(Text, nullable=True)
    creado_en: Mapped[datetime] = mapped_column(UTCDateTime)
    resuelto_en: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    resuelto_por: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)


class Notificacion(Base):
    __tablename__ = "notificaciones"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    usuario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), index=True)
    alerta_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    tipo: Mapped[str] = mapped_column(String(24))  # escalamiento | familia | traslado
    titulo: Mapped[str] = mapped_column(String(200))
    cuerpo: Mapped[str] = mapped_column(Text, default="")
    creada_en: Mapped[datetime] = mapped_column(UTCDateTime)
    leida: Mapped[bool] = mapped_column(Boolean, default=False)


class Invitacion(Base):
    __tablename__ = "invitaciones"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=nuevo_id)
    organizacion_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizaciones.id", ondelete="CASCADE"))
    email: Mapped[str] = mapped_column(String(160))
    nombre: Mapped[str] = mapped_column(String(120), default="")
    rol: Mapped[str] = mapped_column(String(32))
    persona_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    creada_por: Mapped[uuid.UUID] = mapped_column(Uuid)
    creada_en: Mapped[datetime] = mapped_column(UTCDateTime)
    estado: Mapped[str] = mapped_column(String(16), default="pendiente")
