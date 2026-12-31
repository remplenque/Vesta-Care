# Vesta Care · API

FastAPI (Python 3.12, SQLAlchemy 2 async, Alembic). Recibe los datos de cualquier reloj, los traduce a `VestaEvento`,
aplica consentimiento y reglas, guarda, y mantiene el estado en vivo que la web recibe por WebSocket. También es dueña
del reloj virtual y del control de la demo.

```bash
make api        # desde la raíz: uvicorn en :8000 + servidor TCP en :7700 (SQLite en var/vesta.db)
make test-api   # pytest de la API y el simulador
make migrate    # migraciones Alembic (Postgres)
make seed       # borra la base y carga el seed
```

La primera vez que arranca sobre una base vacía crea las tablas y carga el seed sola.

## Recorrido de un dato

```
POST /ingest/{fuente} · TCP :7700 · generador en proceso
  → adapters/<fuente>.py     payload del proveedor → lista de VestaEvento (funciones puras)
  → ingest/normalizador.py   dispositivo → persona, unidades, zona, geocercas
  → ingest/pipeline.py       guardia de consentimiento, deduplicación, persistencia
  → rules/motor.py           R01–R11 sobre el evento y su ventana; rules/alertas.py abre/actualiza/escala
  → live/estado.py           snapshot por organización → WebSocket /ws/orgs/{org}, filtrado por rol
```

Toda la ingesta pasa por un solo candado (`ingest/pipeline.candado`): el orden de los eventos es determinista (D-016).
Las reglas que dependen del paso del tiempo (sin datos, fuera de muñeca de noche, inactividad) y el escalamiento de
críticas corren en un "vigilante" cada 0,5 s reales.

## Módulos

| Ruta | Qué tiene |
|---|---|
| `adapters/` | `gcare_4g` (webhook), `generic_4g` (tramas TCP, D-004), `health_connect` y `healthkit` (lotes). |
| `ingest/` | Normalizador, pipeline y servidor TCP. |
| `rules/` | Motor de reglas y ciclo de vida de las alertas (D-013). |
| `live/estado.py` | Estado en vivo en memoria, difusión por WebSocket y el relevo entre instancias. |
| `core/` | Configuración, base de datos (con candados de Postgres), autenticación, permisos (§7.1) y reloj virtual. |
| `domain/` | Modelos, esquemas, catálogo (subtipos, alcances, capacidades por fuente) y servicios (consentimiento, traslado). |
| `routers/` | REST bajo `/api`, ingesta, WebSocket y control del simulador. |
| `seed/` | Carga del seed: 24 h de historial fino generado con el simulador y días gruesos (D-008). |
| `sim_control.py` | Control de la demo: velocidad, pausa, saltos de hora, escenarios, silenciar relojes, volver al seed. |
| `coordinacion.py` | Coordinación entre instancias cuando corre en Vercel (ver abajo). |

## Endpoints

| Grupo | Rutas |
|---|---|
| Sesión | `POST /api/auth/demo-login`, `GET /api/me`, `GET /api/demo/usuarios` |
| Organización | `/api/orgs/{org}/vivo`, `personas`, `alertas`, `dispositivos`, `consentimientos`, `bitacora` (y `.csv`), `traslados`, `miembros`, `auditoria`, `plan` |
| Persona | `/api/personas/{pid}`, `eventos`, `tendencias`, `insights`, `consentimientos`, `traslado`, `vinculo` |
| Acciones | reconocer y resolver alertas, revocar consentimientos, aceptar o rechazar traslados, invitar, editar el plano (`PUT /api/sitios/{sid}/plano`; con `base` responde 409 si otra persona guardó antes) |
| Ingesta | `POST /ingest/{fuente}`, TCP `:7700` |
| Tiempo real | `WS /ws/orgs/{org}?token=` (por rol), `WS /ws/demo` (panel del simulador) |
| Demo | `/sim/estado`, `/sim/velocidad`, `/sim/pausar`, `/sim/escenarios/{id}/iniciar`, `/sim/escenarios/detener`, `/sim/reset`, `/sim/log` |
| Salud | `GET /health` (incluye la instancia y si es líder) |

La documentación interactiva queda en `http://localhost:8000/docs`.

## Proceso único o varias instancias

En local la API es un proceso: el estado en vivo vive en su memoria, el vigilante corre siempre y el simulador es otro
proceso que le envía datos por HTTP y TCP.

En Vercel la API es una función: se pausa sin visitas y puede tener varias copias. Con `COORDINAR_INSTANCIAS=true`,
`coordinacion.py` hace que se porten como una sola (D-046):

- **Control compartido** en la tabla `vesta_coordinacion`: reloj virtual, escenario activo con los pasos hechos y
  relojes silenciados. Cada instancia lo relee cada segundo y al instante si otra avisa por `NOTIFY`.
- **Una líder** con arriendo de 8 s hace el trabajo de fondo: generador base (`SIM_EN_PROCESO=true`), escenarios,
  vigilante. Solo compiten las instancias con un WebSocket abierto. El arriendo se renueva en un bucle propio y
  liviano; lo pesado va en otro, para que una recarga lenta no deje vencer el arriendo.
- **Relevo del estado en vivo** por `LISTEN/NOTIFY` en avisos de menos de 8000 bytes; lo estructural (reset,
  traslado, vínculo) pide a las demás recargar desde la base.
- **Al tomar el liderazgo:** si nadie miró por 10 min, la demo sigue desde la hora real a x1 y sin escenario; después
  de 12 h vuelve al seed.
- **Candados de Postgres** (`core/db.candado_global`) para que solo una instancia cree tablas y siembre.

Requiere la conexión directa a Postgres (`DATABASE_URL_UNPOOLED` en Neon): `LISTEN` y los candados de sesión no pasan
por el pooler. `WS_MAX_S` cierra cada WebSocket con código 4000 antes del límite de duración de la función.

## Variables

| Variable | Por defecto | Uso |
|---|---|---|
| `DATABASE_URL` | SQLite en `var/vesta.db` | `postgres://` y `postgresql://` se convierten a `postgresql+psycopg://` |
| `DATABASE_URL_UNPOOLED` | — | Si existe, se usa en vez de `DATABASE_URL` |
| `DEMO_MODE` | `true` | Simulador, atajo `/entrar` y usuarios demo |
| `JWT_SECRET` | se genera solo en la demo | Firma de las sesiones. Con `DEMO_MODE=false` es obligatorio y de 32+ caracteres |
| `INGEST_KEY` | — | Clave que `/ingest` exige en `X-Vesta-Key`. Obligatoria para recibir relojes con `DEMO_MODE=false` |
| `CORS_ORIGINS` | `http://localhost:3000` | Orígenes que pueden modificar datos además del propio |
| `PBKDF2_ITERACIONES` | `600000` | Costo de cada contraseña; las antiguas se actualizan al entrar |
| `SIM_URL` | `http://127.0.0.1:8100` | Proceso simulador (si `SIM_EN_PROCESO=false`) |
| `INICIAR_TCP`, `TCP_HOST`, `TCP_PORT` | `true`, `127.0.0.1`, `7700` | Servidor TCP de `generic_4g` |
| `INICIAR_VIGILANTE` | `true` | Reglas temporales y escalamiento |
| `COORDINAR_INSTANCIAS` | `false` | Ver arriba |
| `SIM_EN_PROCESO` | `false` | Generador base dentro de la API |
| `WS_MAX_S` | `0` (sin límite) | Renovar WebSockets cada N s |
| `VESTA_ROOT` | se detecta | Carpeta con `config/` y `seed/` |

## Despliegue

`vercel.json` (raíz) define el servicio `api` con entrada `vesta.main:app`. Su build corre
`scripts/preparar_vercel.py`, que copia `config/` y `seed/` dentro de `apps/api` porque Vercel solo empaqueta la carpeta
del servicio. El `Dockerfile` sirve para `docker compose` (aplica migraciones y arranca uvicorn).
