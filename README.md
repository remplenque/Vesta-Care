# Vesta Care

Monitoreo de personas mayores **con el reloj que ya tienen**. Una sola plataforma con dos modos sobre el mismo núcleo:

| Modo | Para quién | Qué resuelve |
|---|---|---|
| **ELEAM** | Dirección y cuidadoras de turno de una residencia | Ven a todos los residentes en un plano en vivo (gemelo 2.5D/3D), atienden alertas y el registro se llena solo. |
| **Familia** | Hijos o nietos que cuidan a una o dos personas | Saben si su familiar está en casa, afuera o si necesita ayuda, con alertas y tendencias simples. |

El puente entre ambos es el modelo B2B2C: una persona puede pasar del modo Familia a una ELEAM conservando su
historial, y la familia sigue viéndola con la *Conexión Familia*.

> MVP de demostración. Los datos son 100 % ficticios y los umbrales son valores de demo, no clínicos. Vesta no
> diagnostica nada.

**Demo en línea: https://vesta-care-demo.vercel.app**

![Turno de una ELEAM: gemelo 2.5D con los residentes en vivo y la cola de alertas](docs/capturas/turno-1440.png)

## Probar la demo

Todos los usuarios demo usan la contraseña `vesta1234`. La pantalla de inicio permite elegir con quién entrar.

| Usuario | Rol | Qué ver |
|---|---|---|
| `paula@losaromos.demo` | Dirección, ELEAM Los Aromos | Turno, residentes, plano, registros, planes |
| `jessica@losaromos.demo` | Cuidadora de turno | Turno y cola de alertas |
| `carolina@familia.demo` | Familia (cuidadora principal) | Hoy, persona, alertas, círculo, consentimiento |
| `claudia@familia.demo` | Familiar vinculada a un residente | Su familiar sin plano ni ubicación exacta |

- **Atajo:** `/entrar?como=<correo>&ir=<ruta>` entra con ese usuario y abre la ruta (D-022). Por ejemplo,
  `/entrar?como=jessica%40losaromos.demo&ir=%2Feleam%2Forg-los-aromos%2Fturno`.
- **Simulador:** `/demo/simulador` controla la hora virtual (x1, x10, x60, x360), muestra los payloads crudos que
  entran y lanza los escenarios. Cada escenario trae enlaces para abrir la vista de quien debería reaccionar.
- **Explicadores:** `/explica` cuenta cómo funciona Vesta, la vida de una alerta y cómo un reloj detecta una caída.

Escenarios que conviene probar primero: **S02** (caída nocturna, se escala a la directora si nadie la reconoce),
**S03** (fuga por el patio), **S06** (consentimiento de ubicación revocado, la ubicación desaparece en vivo) y
**S10** (traslado de Jorge desde el modo Familia a Los Aromos).

| Escenario | | Escenario | |
|---|---|---|---|
| S01 | Día normal | S07 | Datos en lote con retraso |
| S02 | Caída nocturna en Habitación 4 | S08 | Sale y vuelve |
| S03 | Fuga por el patio | S09 | SOS de Elena |
| S04 | Reloj descargado | S10 | Traslado de Jorge a Los Aromos |
| S05 | FC alta sostenida | S11 | Recorrido con beacons |
| S06 | Consentimiento de ubicación revocado | | |

## Cómo funciona

Cada marca de reloj habla distinto. Vesta traduce todo a un solo contrato, `VestaEvento`, y el resto del sistema
solo conoce ese contrato: sumar un reloj nuevo es escribir un adaptador, nada más.

```mermaid
flowchart LR
  R["Relojes (simulados)<br/>SOS 4G · 4G genérico<br/>Health Connect · HealthKit"] --> A[Adaptadores]
  A --> N["Normalizador<br/>VestaEvento"]
  N --> C{"¿Hay consentimiento<br/>para este dato?"}
  C -- no --> AU[(Auditoría, sin el valor)]
  C -- sí --> EV[(Eventos)]
  C -- sí --> M["Motor de reglas<br/>R01–R11"]
  M --> AL[(Alertas)]
  EV --> V[Estado en vivo]
  AL --> V
  V -- "WebSocket filtrado por rol" --> W["Web<br/>ELEAM · Familia · Simulador"]
```

| Pieza | Qué hace |
|---|---|
| **Fuentes** | Cuatro tipos de reloj, con capacidades distintas. Donde un reloj no mide algo, la interfaz dice "no disponible con este reloj" en vez de dejar un hueco. |
| **Consentimiento primero** | Por tipo de dato (ubicación, signos, sueño…), con representante cuando corresponde, revocable y auditado. Un evento sin consentimiento vigente no se guarda. |
| **Reglas** | SOS, caída, fuga, salida de casa, FC alta o baja sostenida, SpO2 baja, sin datos, batería, fuera de la muñeca de noche e inactividad. Una alerta abierta se actualiza en vez de duplicarse; las críticas sin reconocer escalan a los 3 min. |
| **Estado en vivo** | Un snapshot por organización (ubicación, signos, batería, alertas abiertas) que se emite por WebSocket. El servidor filtra por rol: la familia vinculada nunca recibe la ubicación exacta. |
| **Planes** | Funcionan como interruptores de funciones (`config/planes.yaml`): gemelo 2.5D o 3D, beacons, días de historial, alertas en tiempo real. |
| **Reloj virtual** | Vive en la API (D-003) y permite acelerar el tiempo o saltar a la hora de un escenario sin alertas falsas (D-006). |

| Fuente | Representa | Transporte | Latencia simulada |
|---|---|---|---|
| `gcare_4g` | Reloj SOS 4G (con beacons en plan Pro) | Webhook HTTP | 1–5 s |
| `generic_4g` | Relojes 4G genéricos | Tramas TCP (`:7700`) | 1–10 s |
| `health_connect` | Galaxy, Pixel, Xiaomi y otros Android | Lote HTTP desde el teléfono | 15–45 min |
| `healthkit` | Apple Watch | Lote HTTP desde el iPhone | 5–30 min |

## Dos formas de correr: local y en Vercel

El mismo código corre de dos maneras. Lo que cambia es dónde vive el simulador y cómo se reparte el estado.

| | Local (`make dev`) | En línea (Vercel + Neon) |
|---|---|---|
| Base de datos | SQLite en `var/vesta.db` (o Postgres con `make up`) | Neon Postgres en São Paulo |
| API | Un proceso uvicorn en `:8000` | Funciones Python que se encienden con las visitas; puede haber varias a la vez |
| Simulador | Proceso aparte en `:8100`, envía por HTTP y TCP | Corre **dentro** de la API (`SIM_EN_PROCESO`) |
| Estado en vivo | En la memoria del único proceso | En cada instancia, sincronizado por `LISTEN/NOTIFY` de Postgres |
| Reglas y escenarios | Siempre corriendo | Los corre una sola instancia **líder**, solo mientras alguien mira |
| Entrada TCP (`generic_4g`) | Sí | No (Vercel no acepta TCP entrante) |

### El enfoque en Vercel (D-046)

Vercel no mantiene un servidor encendido: la API es una función que se pausa cuando no atiende a nadie y puede
tener varias copias en paralelo. Una demo con reloj virtual, simulador y reglas que corren solas necesita lo
contrario. La solución es coordinar las instancias a través de la base de datos:

```mermaid
flowchart LR
  B[Navegador] -->|"/ y páginas"| WEB["Servicio web<br/>Next.js"]
  B -->|"/api · /ws · /sim · /ingest"| API1["Instancia API<br/>(líder)"]
  B -->|"/api · /ws"| API2["Instancia API"]
  API1 -- "generador + reglas + escenarios" --> DB[("Neon Postgres<br/>datos · vesta_coordinacion")]
  API1 -- "NOTIFY: cambios en vivo" --> DB
  DB -- "LISTEN" --> API2
  API2 -- "lee control cada 1 s" --> DB
```

- **Estado compartido.** El reloj virtual, el escenario activo (con los pasos ya ejecutados) y los relojes
  silenciados viven en la tabla `vesta_coordinacion`. Cada instancia lo relee cada segundo, y al instante cuando otra
  le avisa.
- **Una sola líder.** La instancia que tiene un arriendo de 8 s (renovado cada 2 s) hace el trabajo de fondo: genera
  los datos de los relojes, corre los escenarios, evalúa las reglas temporales y escala alertas. Solo compiten las
  instancias con un WebSocket abierto, así que **sin nadie mirando la demo se detiene y no gasta**.
- **Relevo.** Si la líder se apaga a mitad de un escenario, otra toma el arriendo y lo retoma sin repetir pasos.
- **Cambios en vivo.** Lo que cambia (personas, alertas, plano, payloads crudos) viaja por `LISTEN/NOTIFY` en avisos
  de menos de 8000 bytes. Cada instancia lo aplica y lo manda a sus propios WebSockets. Una instancia que estuvo
  pausada rehace su estado desde la base.
- **Al volver.** Si nadie miró por 10 min, la demo sigue desde la hora real, a x1 y sin escenario. Después de 12 h
  vuelve al seed, para que el historial de las últimas 24 h tenga datos. "Reiniciar demo" en el simulador hace lo
  mismo a pedido.
- **WebSocket renovable.** La API cierra la conexión con el código 4000 a los 280 s y el navegador se reconecta al
  tiro, antes del corte de 300 s de la plataforma.

Sin `COORDINAR_INSTANCIAS` nada de esto se activa y la API se porta como un proceso único. Así corren `make dev`,
los tests y `docker compose`.

## La interfaz

- **Turno (ELEAM):** gemelo 2.5D (o 3D en plan Pro, con pisos y beacons) con pasto, árboles y muebles sacados del
  plano; cola de alertas con reconocer y resolver; tira de residentes abajo. El plano se edita en el panel derecho
  con vista previa en vivo (D-044, D-045).
- **Registros:** bitácora, traslados y consentimientos en una sola vista con pestañas (D-042).
- **Familia:** pensada para el teléfono: "Hoy", ficha de la persona, alertas, círculo de cuidado, consentimiento y
  traslado a una ELEAM.
- **Temas:** oscuro de vidrio y claro "vidrio de día" (D-036, D-040). Barra superior en ELEAM (D-041).
- **Accesibilidad:** axe AA en las pantallas principales, navegación por teclado, `aria-live` para alertas y áreas
  táctiles de 44 px en pantallas chicas.

El sistema de diseño está en `docs/DISENO_SISTEMA.md`, el catálogo vivo en `/_sistema` y las reglas para agentes en
`.claude/skills/vesta-ui/`.

| Familia en el teléfono | Panel del simulador |
|---|---|
| ![Hoy en modo Familia](docs/capturas/familia-hoy-390.png) | ![Simulador con escenarios y payloads crudos](docs/capturas/simulador-1440.png) |

## Estructura

```
apps/
  api/          FastAPI: adaptadores, ingesta, reglas, estado en vivo, coordinación (Python 3.12, uv)
  simulator/    Generador de relojes y escenarios; proceso propio en local, librería de la API en Vercel
  web/          Next.js 16 + React 19 + Tailwind 4 + three.js (gemelo)
config/         Planes, reglas y umbrales de demo (YAML)
seed/           Organizaciones, personas, usuarios, planos y escenarios S01–S11
docs/           Especificación, decisiones (D-0xx), diseño, capturas, progreso
vercel.json     Servicios web + api, rutas y región (gru1)
```

Cada app tiene su README: [`apps/api`](apps/api/README.md), [`apps/simulator`](apps/simulator/README.md),
[`apps/web`](apps/web/README.md).

## Desarrollo local

Requiere Python 3.12 con [uv](https://docs.astral.sh/uv/) y Node con pnpm. No necesita docker.

```bash
make install   # uv sync + pnpm install
make dev       # API :8000 (TCP :7700) · simulador :8100 · web :3000, sobre SQLite
```

Abre `http://localhost:3000`. La primera vez la API crea la base y carga el seed sola.

| Comando | Qué hace |
|---|---|
| `make test` | pytest (API + simulador) + tipos + Vitest |
| `make e2e` | Playwright: un test por escenario S01–S11 + accesibilidad |
| `make lint` | ruff + ESLint |
| `make seed` | Borra la base local y carga el seed (24 h de historial) |
| `make reset` | Vuelve al seed con la API corriendo (lo mismo que "Reiniciar demo") |
| `make capturas` | Capturas de cada ruta y de los escenarios en su momento clave → `docs/capturas` |
| `make rendimiento` | Tiempo por cuadro del gemelo con 60 residentes |
| `make up` / `make down` | Todo en docker compose con Postgres 16 |

`.env.example` lista las variables. Sin `.env`, todo usa valores de demo.

## Desplegar en Vercel

Un solo proyecto con [Vercel Services](https://vercel.com/docs/services) (beta): la web y la API se construyen por
separado y salen juntas en cada deploy. `vercel.json` manda `/api`, `/ws`, `/ingest`, `/sim` y `/health` a la API y
el resto a la web. Ambas corren en `gru1`, junto a la base.

```bash
vercel link
vercel install neon --billing-plan free_v3 --meta region=gru1   # crea DATABASE_URL y DATABASE_URL_UNPOOLED
vercel deploy --prod
```

| Variable | Valor | Por qué |
|---|---|---|
| `COORDINAR_INSTANCIAS` | `true` | Estado compartido, una líder, relevo por `LISTEN/NOTIFY` |
| `SIM_EN_PROCESO` | `true` | El generador corre dentro de la API |
| `INICIAR_TCP` | `false` | Vercel no acepta TCP entrante |
| `WS_MAX_S` | `280` | Renovar el WebSocket antes del límite de 300 s |
| `DEMO_MODE` | `true` | Habilita el simulador y el atajo `/entrar` |
| `JWT_SECRET` | aleatorio, 32+ caracteres | Firma de las sesiones |
| `INGEST_KEY` | aleatorio | Solo con `DEMO_MODE=false`: sin ella `/ingest` no recibe relojes |

La API usa la conexión **directa** de Neon (`DATABASE_URL_UNPOOLED`): `LISTEN` y los candados de sesión que evitan
sembrar dos veces no funcionan detrás del pooler. El build del servicio API copia `config/` y `seed/` dentro de
`apps/api` (`apps/api/scripts/preparar_vercel.py`).

**Costos en plan gratuito.** Cada pestaña abierta mantiene viva una instancia de la API, y la base de Neon gratuita
tiene un límite de horas de cómputo al mes. Para mostrar la demo de vez en cuando alcanza; dejarla abierta todo el
día, no.

**Ojo:** un `vercel build` local compila bytecode en `apps/**/__pycache__` que no se invalida al editar. Bórralos
después, o la API local seguirá corriendo el código viejo.

## Documentos

- `docs/VESTA_MVP_SPEC.md`, `docs/VESTA_DESIGN_PROMPT.md`: el encargo.
- `docs/DECISIONES.md`: lo que se decidió y por qué (`D-0xx`, citados en el código).
- `docs/PROGRESO.md`: estado por fase, pruebas y rendimiento.
- `docs/DISENO_PLAN.md`: marca, crítica con antes/después y auditorías.
- `docs/DISENO_SISTEMA.md`: handoff del sistema de diseño.
- `docs/MEJORAS.md`: lo que sigue.
