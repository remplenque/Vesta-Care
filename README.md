# Vesta Care

Monitoreo de personas mayores con los relojes que ya tienen: una pantalla de turno para residencias (ELEAM) con gemelo
2.5D/3D, y una app para la familia. MVP con simulador de relojes y escenarios de demo.

```bash
make install   # uv sync + pnpm install
make dev       # API :8000 · simulador :8100 · web :3000 (SQLite, sin docker)
```

Abre `http://localhost:3000`. Usuarios demo (contraseña `vesta1234`): `paula@losaromos.demo` (dirección),
`jessica@losaromos.demo` (cuidadora), `carolina@familia.demo` (familia), `claudia@familia.demo` (familiar vinculada).
Panel del simulador: `/demo/simulador`. Explicadores: `/explica`. Catálogo de diseño: `/_sistema`.

| Comando | Qué hace |
|---|---|
| `make test` | pytest + tipos + Vitest |
| `make e2e` | Playwright: un test por escenario S01–S11 + accesibilidad |
| `make lint` | ruff + ESLint |
| `make capturas` | Capturas de cada ruta y de los escenarios → `docs/capturas` |
| `make rendimiento` | Tiempo por cuadro del gemelo con 60 residentes |
| `make up` | Todo en docker compose con Postgres |

## Documentos

- `docs/VESTA_MVP_SPEC.md`, `docs/VESTA_DESIGN_PROMPT.md`: el encargo.
- `docs/PROGRESO.md`: estado por fase, pruebas y rendimiento.
- `docs/DECISIONES.md`: lo que se decidió y por qué (`D-0xx`, citados en el código).
- `docs/DISENO_PLAN.md`: skills usadas, marca, crítica con antes/después y auditorías.
- `docs/DISENO_SISTEMA.md`: handoff del sistema de diseño.
- `docs/MEJORAS.md`: lo que sigue.
- `.claude/skills/vesta-ui/`: reglas de UI para cualquier agente que toque la web.
