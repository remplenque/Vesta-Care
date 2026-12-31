"""F1: `make seed` crea todo lo de la sección 11."""

from __future__ import annotations

from sqlalchemy import func, select
from vesta.domain.models import (
    Alerta,
    Consentimiento,
    Dispositivo,
    Evento,
    Membresia,
    Organizacion,
    PersonaMayor,
    Usuario,
    VinculoFamiliar,
    uid,
)


async def contar(s, modelo, *where):
    q = select(func.count()).select_from(modelo)
    for w in where:
        q = q.where(w)
    return (await s.execute(q)).scalar_one()


async def test_seed_cuenta_entidades(sembrada):
    db = sembrada
    async with db.sessionmaker()() as s:
        assert await contar(s, Organizacion, Organizacion.tipo == "ELEAM") == 2
        assert await contar(s, Organizacion, Organizacion.tipo == "FAMILIA") == 4
        assert await contar(s, PersonaMayor) == 25
        assert await contar(s, Dispositivo) == 24
        assert await contar(s, Usuario) == 12
        assert await contar(s, VinculoFamiliar) == 3
        # r11 sin reloj y sin consentimiento -> "Sin monitoreo"
        r11 = uid("persona", "r11")
        assert await contar(s, Dispositivo, Dispositivo.persona_id == r11) == 0
        assert await contar(s, Consentimiento, Consentimiento.persona_id == r11) == 0
        # r10 tiene dos versiones; la vigente no incluye ubicación
        vs = (await s.execute(select(Consentimiento).where(Consentimiento.persona_id == uid("persona", "r10"))
                              .order_by(Consentimiento.version))).scalars().all()
        assert [v.version for v in vs] == [1, 2]
        assert vs[0].reemplazado_en is not None and "ubicacion" not in vs[1].alcances
        # Rodrigo: familiar vinculado de r01 y cuidador principal de Familia Araya
        rodrigo = uid("usuario", "rodrigo@familia.demo")
        assert await contar(s, Membresia, Membresia.usuario_id == rodrigo) == 1
        assert db.resumen_seed["eventos"] > 15000


async def test_seed_historial_e_incidentes(sembrada):
    db = sembrada
    async with db.sessionmaker()() as s:
        # r10 no tiene posiciones guardadas en las últimas 24 h (ubicación revocada hace 30 h)
        assert await contar(s, Evento, Evento.persona_id == uid("persona", "r10"), Evento.tipo == "ubicacion") == 0
        # r05: alerta R08 abierta y dispositivo sin datos
        abiertas = (await s.execute(select(Alerta).where(Alerta.estado == "abierta"))).scalars().all()
        assert [(a.regla, a.persona_id) for a in abiertas] == [("R08_SIN_DATOS", uid("persona", "r05"))]
        d = await s.get(Dispositivo, uid("disp", "860000000000205"))
        assert d.estado == "sin_datos"
        resueltas = (await s.execute(select(Alerta.regla).where(Alerta.estado == "resuelta"))).scalars().all()
        assert sorted(resueltas) == ["R02_CAIDA", "R04_SALIDA", "R09_BATERIA"]
        # Rosa: 3 noches con menos de 5 h
        suenos = (await s.execute(select(Evento.valor).where(Evento.persona_id == uid("persona", "f01"),
                                                             Evento.subtipo == "sueno_min").order_by(Evento.ts.desc()))).scalars().all()
        assert len(suenos) >= 1 and all(v < 300 for v in suenos[:1])


async def test_los_incidentes_resueltos_no_terminan_en_el_futuro(db):
    """Sembrar a las 06:41, 12:16 o 14:15 dejaba resoluciones con hora posterior a "ahora"."""
    from datetime import datetime

    from vesta.core.tiempo import tz_local
    from vesta.seed.cargar import sembrar

    ahora = datetime(2026, 12, 9, 14, 15, tzinfo=tz_local())
    async with db.sessionmaker()() as s:
        await sembrar(s, ahora=ahora, horas=26, grueso=False)
        for a in (await s.execute(select(Alerta).where(Alerta.estado == "resuelta"))).scalars():
            assert max(a.actualizada_en, a.resuelta_en) <= ahora, a.regla
