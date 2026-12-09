# Progreso

Estado del MVP por fase (spec §15) y del diseño (prompt de diseño §11). Cierre: 9 de diciembre de 2026.

## Cómo verificarlo

```bash
make install          # uv sync + pnpm install
make dev              # API :8000 (TCP :7700) + simulador :8100 + web :3000, sobre SQLite
make test             # pytest (97) + tipos + Vitest (25)
make e2e              # Playwright: S01–S11 + accesibilidad (25)
make lint             # ruff + ESLint
make capturas         # todas las rutas a 1440/390 + escenarios en su momento clave → docs/capturas
make rendimiento      # tiempo por cuadro del gemelo con 60 residentes
```

Entrar a la demo: `http://localhost:3000/entrar?como=paula%40losaromos.demo&ir=%2Feleam%2Forg-los-aromos%2Fturno`
(contraseña de todos los usuarios demo: `vesta1234`).

## Fases del MVP

| Fase | Estado | Evidencia |
|---|---|---|
| **F0 Setup** | ✅ | Monorepo uv + pnpm, `Makefile`, `docker-compose.yml` (Postgres 16, API, simulador, web). `make dev` sin docker (D-001). |
| **F1 Dominio + seed** | ✅ | Modelos SQLAlchemy 2 + Alembic. `make seed` carga 2 ELEAM, 4 orgs Familia, 25 personas (24 con reloj, r11 sin monitoreo) y 12 usuarios; test de conteo en verde. Historial 24 h fino + días gruesos (D-008). |
| **F2 Adaptadores** | ✅ | 4 adaptadores puros + servidor TCP. Tests con los payloads de §6.3, tramas fragmentadas y concatenadas (D-004) y SpO2 de HealthKit como fracción. |
| **F3 Ingesta + consentimiento** | ✅ | Normalizador, deduplicación por `(fuente, id_externo)`, guardia de consentimiento: el evento sin alcance no se guarda y queda `evento_rechazado_consentimiento` en la auditoría, sin el valor. |
| **F4 Reglas + vivo + WS** | ✅ | Motor R01–R11 con ventanas sostenidas, escalamiento a 3 min virtuales, autorresolución (D-013). Snapshot + WebSocket filtrado por rol en el servidor (D-014); test con cliente WS por rol. |
| **F5 Simulador** | ✅ | Reloj virtual en la API (D-003), velocidades x1/x10/x60/x360, escenarios S01–S11 por API de control. `make sim` corre S01 indefinidamente. |
| **F6 Web ELEAM** | ✅ | Turno con gemelo 2.5D, cola de alertas, panel de persona, residentes, ficha, plano, dispositivos, consentimientos, bitácora, traslados y planes. S02: H4 pulsa, se reconoce y se resuelve desde la UI (e2e). |
| **F7 Web Familia + B2B2C** | ✅ | Hoy, persona, alertas, círculo, consentimiento, ajustes, trasladar y planes. S07, S08 y S09 en e2e. Claudia ve a Sergio sin plano ni ubicación exacta. |
| **F8 3D Pro + editor** | ✅ | Cámara orbital, pisos, beacons; S11 mueve a Gladys S102 → comedor → S102 (e2e). Editor de plano con plantillas (D-024). |
| **F9 Traslado + consentimiento + auditoría** | ✅ | S10 completo por la UI: solicitud de Rodrigo, aceptación de Paula, historial visible, nueva versión de consentimiento, Conexión Familia activa. S06 se refleja en vivo. |
| **F10 E2E + pulido** | ✅ | Un e2e por escenario S01–S11 en verde. |

## Pruebas (última corrida)

| Suite | Resultado |
|---|---|
| pytest (API + simulador) | **97 / 97** |
| Vitest (formato es-CL, geometría del gemelo, contraste de tokens) | **25 / 25** |
| Playwright · escenarios S01–S11 | **11 / 11** |
| Playwright · accesibilidad (axe AA en 7 pantallas, teclado, aria-live, áreas táctiles a 390 px en 5 pantallas) | **14 / 14** |
| `tsc --noEmit`, ESLint (incluidas las reglas del React Compiler), ruff | limpios |
| `next build` | OK; three.js (959 KB sin comprimir) solo en un chunk diferido. JS inicial por ruta: 214–261 KB sin comprimir |

## Diseño (prompt §11)

| Punto | Estado | Dónde |
|---|---|---|
| Tokens sin colores hardcodeados | ✅ | `app/globals.css`; tres literales justificados en D-025 |
| Catálogo `/_sistema` | ✅ | `app/%5Fsistema/page.tsx` (D-023) |
| Todas las rutas con datos sembrados | ✅ | 26 rutas; capturas en `docs/capturas/` |
| Gemelo 2.5D y 3D, alertas animadas, reduced-motion | ✅ | `components/gemelo/` |
| Capturas 1440/390 + escenarios S01, S02, S06, S07, S09, S11 | ✅ | `pnpm capturas`, `pnpm capturas:escenarios` |
| Crítica de turno, hoy y consentimiento, con antes/después | ✅ | `DISENO_PLAN.md` §Crítica, `docs/capturas/antes/` |
| Auditoría a11y sin problemas AA abiertos | ✅ | `DISENO_PLAN.md` §Accesibilidad, `e2e/accesibilidad.spec.ts` |
| Gemelo a 60 fps con 60 residentes | ✅ | ver abajo |
| Handoff | ✅ | `DISENO_SISTEMA.md` |
| Marca: isotipo (3 opciones), logotipo, favicon, OG | ✅ | `DISENO_PLAN.md` §Marca, `public/` |
| Skill `vesta-ui` | ✅ | `.claude/skills/vesta-ui/SKILL.md` |

### Rendimiento del gemelo

`pnpm rendimiento [N]` abre el turno, clona residentes en la respuesta de `/vivo` hasta N y mide 5 s de cuadros.

| GPU | Residentes | Cuadros/s | p50 | p95 |
|---|---|---|---|---|
| Intel UHD 610 (notebook 2019, Mesa) | 12 | 56–58 | 16,7 ms | 16,8 ms |
| Intel UHD 610 | **60** | **57–58** | **16,7 ms** | **16,8 ms** |
| SwiftShader (sin GPU) | 12 / 60 | 6,6 / 6,8 | 150 ms | 217 / 183 ms |

El costo no crece con el número de residentes: marcadores instanciados (`<Instances>`), geometrías memorizadas y
etiquetas en una capa DOM proyectada sin renders de React (D-018). Sin GPU el tiempo es del rasterizador, no de la escena.

## Explicadores (`/explica`)

| Explicador | Skill | Público |
|---|---|---|
| Cómo funciona Vesta | anatomy | todos |
| Arquitectura del sistema | seecode | equipo |
| La vida de una alerta | seecode (tinycharts como borrador, D-033) | equipo |
| Cómo el reloj detecta una caída | teardown | todos |
| El reloj SOS 4G, despiezado | machine | todos |
| Cómo un reloj mide el pulso | anima | familia |
| ¿Cuánta gente necesita un turno? | factory | equipo |

## Pendiente

Nada bloqueante para la demo. Lo que sigue está en `MEJORAS.md`.
