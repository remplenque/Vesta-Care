"""Matriz de permisos (sección 7.1). Toda decisión de acceso pasa por aquí."""

from __future__ import annotations

import uuid

from fastapi import HTTPException, status

from ..domain.catalogo import ROL_VINCULADO, ROLES_ELEAM, ROLES_FAMILIA
from ..live.estado import PersonaVivo, vivo
from .auth import Ctx

GESTIONA_ALERTAS = ROLES_ELEAM | ROLES_FAMILIA
GESTIONA_DISPOSITIVOS = {"director", "cuidador", "cuidador_principal"}
GESTIONA_CONSENTIMIENTO = {"director", "cuidador_principal"}
INVITA = {"director", "cuidador_principal"}
VE_AUDITORIA_ORG = {"director"}


def prohibido(msg: str = "No tienes permiso para esto") -> HTTPException:
    return HTTPException(status.HTTP_403_FORBIDDEN, msg)


def rol_en_org(ctx: Ctx, org_id: uuid.UUID) -> str:
    rol = ctx.rol(org_id)
    if rol is None:
        raise prohibido("No perteneces a esta organización")
    return rol


def exigir(ctx: Ctx, org_id: uuid.UUID, roles: set[str], msg: str = "Tu rol no permite esta acción") -> str:
    rol = rol_en_org(ctx, org_id)
    if rol not in roles:
        raise prohibido(msg)
    return rol


def persona_viva(pid: uuid.UUID) -> PersonaVivo:
    p = vivo.personas.get(pid)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Persona no encontrada")
    return p


def acceso_persona(ctx: Ctx, pid: uuid.UUID) -> tuple[PersonaVivo, str]:
    """Rol con el que el usuario ve a la persona. Un familiar vinculado solo con permiso y Conexión activa."""
    p = persona_viva(pid)
    rol = ctx.roles.get(p.org_id)
    if rol is not None:
        return p, rol
    if pid in ctx.vinculos:
        vis = vivo.visible_para_vinculado(ctx.usuario_id, p)
        if vis == "ok":
            return p, ROL_VINCULADO
        if vis == "conexion_inactiva":
            raise prohibido("Activa la Conexión Familia para ver a esta persona")
        raise prohibido("La persona no autorizó compartir sus datos con la familia")
    raise prohibido("No tienes acceso a esta persona")


def es_representante(ctx: Ctx, representante: dict | None) -> bool:
    return bool(representante and representante.get("nombre", "").strip().lower() == ctx.nombre.strip().lower())


def puede(rol: str) -> dict[str, bool]:
    """Lo que la UI debe mostrar u ocultar (la API igual lo vuelve a validar)."""
    return {
        "ver_gemelo": rol in ROLES_ELEAM,
        "ver_ubicacion_exacta": rol != ROL_VINCULADO,
        "gestionar_alertas": rol in GESTIONA_ALERTAS,
        "editar_plano": rol == "director",
        "gestionar_dispositivos": rol in GESTIONA_DISPOSITIVOS,
        "gestionar_consentimiento": rol in GESTIONA_CONSENTIMIENTO,
        "invitar": rol in INVITA,
        "trasladar": rol == "cuidador_principal",
        "ver_auditoria": rol in ("director", "cuidador_principal", ROL_VINCULADO),
        "exportar": rol in ROLES_ELEAM | {"cuidador_principal"},
    }
