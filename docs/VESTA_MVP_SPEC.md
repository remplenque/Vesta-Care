# Vesta Care: especificación del MVP para desarrollo con agente

> **Para el agente que lee esto:** este documento es la fuente de verdad del MVP. Léelo completo antes de escribir código. Trabaja **por fases** (sección 15) y no pases a la siguiente fase hasta cumplir su *Definition of Done*. Si algo no está especificado, elige la opción más simple que respete los principios de la sección 2 y déjala anotada en `docs/DECISIONES.md`.

---

## 0. Reglas para el agente

1. **No existen integraciones reales con fabricantes en este MVP.** Cada formato de proveedor de este documento es un **SUPUESTO** inventado para simular. Ese código vive **solo** dentro de `apps/api/vesta/adapters/` y lleva el comentario `# SUPUESTO: formato simulado, validar con proveedor`.
2. **Todo funciona con datos poblados.** `make seed` deja la app navegable con 2 ELEAM, 4 organizaciones Familia, 25 personas mayores (24 con reloj), usuarios demo y 24 horas de historial generado.
3. **Ningún evento entra sin un consentimiento vigente** (sección 8). Esto se valida en la ingesta, no en la UI.
4. **La UI va en español de Chile** (`es-CL`) y las horas en `America/Santiago`. La base de datos guarda todo en UTC.
5. **No uses RUT como identificador.** Todas las entidades usan UUID. El MVP no guarda RUT.
6. **No construyas:** ficha clínica, cobranza, carpeta SEREMI, cámaras ni pagos reales (sección 3.3).
7. Cada fase termina con tests en verde y con `docs/PROGRESO.md` actualizado.
8. Cuando un valor sea configurable (umbrales, intervalos), va en la base de datos o en `config/`, nunca hardcodeado en componentes.

---

## 1. Contexto y objetivo

### 1.1 Problema
- En Chile, las **ELEAM chicas** (residencias de larga estadía para adultos mayores) operan con poco personal, sobre todo de noche, y registran a mano caídas, rondas e incidentes.
- Las **familias** no tienen visibilidad de cómo está su familiar, ni en una ELEAM ni viviendo solo en su casa.
- Ya existen relojes con SOS, GPS y detección de caídas, pero cada marca tiene su propia app y no hay **una plataforma que funcione con cualquier reloj** y sirva tanto a la residencia como a la familia.

### 1.2 Propuesta
**Vesta Care** es una plataforma de monitoreo **que funciona con cualquier reloj** y tiene dos modos sobre el mismo núcleo:

| Modo | Para quién | Promesa |
|---|---|---|
| **ELEAM** | Dirección técnica y cuidadoras de turno | "Ves a todos tus residentes en un plano en vivo y el registro se llena solo." |
| **Familia** | Hijos o nietos que cuidan a 1–2 personas mayores | "Sabes si está en casa, afuera o si necesita ayuda." |

**Modelo B2B2C:** para la ELEAM chica el uso es gratis o muy barato, y la familia paga la *Conexión Familia* para ver a su familiar residente.

### 1.3 Objetivos del MVP (qué tiene que demostrar)
1. **Cualquier reloj:** 4 tipos de fuente simulados entran por adaptadores distintos y llegan al mismo `VestaEvento`.
2. **Dualidad:** el mismo backend sirve el modo ELEAM y el modo Familia, con permisos distintos.
3. **Gemelo 3D:** el plano de la ELEAM muestra en vivo el estado de cada residente y las alertas.
4. **Alertas útiles:** caída, SOS, fuga, signos fuera de rango y reloj sin datos generan alertas que se pueden reconocer y resolver.
5. **Consentimiento primero:** consentimiento por tipo de dato, con representante cuando corresponde, revocable y auditado.
6. **Puente B2B2C:** traslado de una persona desde modo Familia a una ELEAM conservando su historial, más la familia viendo a su residente.
7. **Demo controlable:** un panel de simulador dispara escenarios y acelera el tiempo.

---

## 2. Principios de diseño

| Principio | En la práctica |
|---|---|
| **Funciona con cualquier reloj** | El núcleo solo conoce `VestaEvento`. Agregar un reloj nuevo significa escribir un adaptador nuevo, nada más. |
| **Consentimiento primero** | La ingesta descarta y audita cualquier evento sin un consentimiento vigente para ese tipo de dato. |
| **Dignidad** | Sin cámaras. Se muestra el mínimo necesario para cuidar. |
| **Simulación primero** | Todo funciona sin hardware. Los simuladores son ciudadanos de primera clase. |
| **Configurable, no hardcodeado** | Umbrales, intervalos y planes viven en datos. |
| **No es software clínico** | Los umbrales son valores de demo (ver 9.2). No se diagnostica nada. |

---

## 3. Alcance

### 3.1 Dentro del MVP
- Ingesta desde 4 fuentes simuladas: `gcare_4g`, `generic_4g`, `health_connect` y `healthkit`.
- Normalización, persistencia y streaming en tiempo real por WebSocket.
- Motor de alertas con reglas configurables por persona.
- Modo ELEAM: turno en vivo (gemelo 3D + cola de alertas), residentes, detalle, editor de plano, dispositivos, consentimientos y bitácora exportable a CSV.
- Modo Familia: Hoy, detalle de la persona, alertas, círculo de cuidado y consentimiento.
- Traslado Familia → ELEAM.
- Panel del simulador con escenarios y control de velocidad.
- Planes como *feature flags* (sin cobro).
- Login demo con usuarios sembrados.

### 3.2 Stretch (solo si sobra tiempo)
- Adaptador `google_health_api` (relojes Fitbit/Pixel vía nube).
- Exportar la bitácora a PDF.
- Notificaciones push web.

### 3.3 Fuera de alcance (no construir)
Ficha clínica, recetas o medicación, cobranza, carpeta SEREMI, cámaras, pagos reales, integración real con proveedores, apps móviles nativas y autenticación productiva.

---

## 4. Arquitectura

### 4.1 Vista general

```mermaid
flowchart LR
  subgraph SIM["apps/simulator"]
    S1[gcare_4g sim] -->|HTTP webhook| A1
    S2[generic_4g sim] -->|TCP :7700 frames| A2
    S3[health_connect sim] -->|HTTP batch| A3
    S4[healthkit sim] -->|HTTP batch| A4
  end
  subgraph API["apps/api (FastAPI)"]
    A1[adapter gcare_4g] --> N
    A2[adapter generic_4g] --> N
    A3[adapter health_connect] --> N
    A4[adapter healthkit] --> N
    N[Normalizador -> VestaEvento] --> C{Guardia de consentimiento}
    C -- rechazado --> AU[(auditoria)]
    C -- ok --> P[(eventos)]
    C -- ok --> R[Motor de reglas]
    R --> AL[(alertas)]
    P --> E[Estado en vivo]
    AL --> E
    E --> WS[WebSocket /ws/orgs/:id]
    REST[REST API] --- P & AL
  end
  WS --> WEB
  REST --> WEB
  subgraph WEB["apps/web (Next.js + R3F)"]
    EL[Modo ELEAM]
    FA[Modo Familia]
    DS[Panel simulador]
  end
```

### 4.2 Capas y responsabilidades

| Capa | Responsabilidad | No hace |
|---|---|---|
| **Adaptador** | Traduce el payload de un proveedor a una lista de `VestaEvento`. Es una función pura y testeable. | No accede a la base de datos ni conoce reglas. |
| **Normalizador** | Resuelve `dispositivo → persona`, unifica unidades, deduplica por `(fuente, id_externo)` y asigna la zona. | No decide alertas. |
| **Guardia de consentimiento** | Verifica el consentimiento vigente para `persona + alcance`. Si no hay, descarta el evento y lo audita. | — |
| **Motor de reglas** | Evalúa reglas sobre el evento y una ventana reciente, y crea o actualiza alertas. | No envía notificaciones (eso lo hace el bus). |
| **Estado en vivo** | Mantiene en memoria el snapshot por organización (última ubicación, signos, batería y alertas abiertas) y lo emite por WebSocket. | — |
| **API REST** | CRUD, consultas, acciones (reconocer o resolver una alerta, revocar un consentimiento, trasladar). | — |
| **Web** | Las dos experiencias más el panel demo. | No contiene lógica de negocio crítica. |

### 4.3 Stack (recomendado; si cambias algo, regístralo en `DECISIONES.md`)

| Parte | Tecnología |
|---|---|
| Frontend | Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui |
| 3D | three.js vía React Three Fiber + @react-three/drei |
| Estado cliente | Zustand (estado en vivo) + TanStack Query (REST) |
| Backend | FastAPI + Python 3.12 + Pydantic v2 + SQLAlchemy 2 + Alembic |
| Base de datos | PostgreSQL 16 (docker compose) |
| Tiempo real | WebSocket nativo de FastAPI |
| Simulador | Python asyncio + httpx + cliente TCP |
| Tests | pytest (api y simulador), Vitest (web), Playwright (e2e) |
| Gestores | pnpm (web) y uv (python) |
| Orquestación | `docker compose` + `Makefile` |

Usa las versiones estables actuales de cada librería y revisa su documentación oficial antes de fijarlas.

### 4.4 Estructura del repositorio

```text
vesta-care/
├── Makefile                  # make up | seed | sim | test | e2e | reset
├── docker-compose.yml        # postgres, api, web, simulator
├── docs/
│   ├── VESTA_MVP_SPEC.md     # este documento
│   ├── DECISIONES.md
│   └── PROGRESO.md
├── config/
│   ├── umbrales_default.yaml
│   └── planes.yaml
├── seed/
│   ├── organizaciones.yaml
│   ├── personas.yaml
│   ├── usuarios.yaml
│   ├── planos/
│   │   ├── los-aromos.json
│   │   └── santa-clara.json
│   └── escenarios/
│       └── S01..S10.yaml
├── apps/
│   ├── api/
│   │   └── vesta/
│   │       ├── main.py
│   │       ├── core/          # config, db, auth demo, tiempo virtual
│   │       ├── domain/        # modelos ORM + esquemas Pydantic
│   │       ├── adapters/      # gcare_4g.py, generic_4g.py, health_connect.py, healthkit.py, base.py
│   │       ├── ingest/        # normalizador, guardia de consentimiento, servidor TCP
│   │       ├── rules/         # motor + reglas
│   │       ├── live/          # estado en vivo + WebSocket
│   │       ├── routers/       # REST
│   │       └── seed/          # carga YAML + generador de historial
│   ├── simulator/
│   │   └── vesta_sim/
│   │       ├── clock.py       # reloj virtual con velocidad
│   │       ├── devices/       # un simulador por tipo de fuente
│   │       ├── scenarios.py   # intérprete de escenarios YAML
│   │       └── control.py     # API de control (iniciar, velocidad, estado)
│   └── web/
│       ├── app/
│       │   ├── page.tsx                  # selector demo de modo y usuario
│       │   ├── eleam/[org]/...
│       │   ├── familia/[org]/...
│       │   └── demo/simulador/page.tsx
│       ├── components/
│       │   ├── twin/          # gemelo 3D
│       │   ├── alerts/
│       │   ├── persona/
│       │   └── ui/            # shadcn
│       └── lib/               # cliente API, ws, stores
└── tests/e2e/                 # Playwright por escenario
```

---

## 5. Modelo de dominio

### 5.1 Entidades

```yaml
Organizacion:
  id: uuid
  tipo: ELEAM | FAMILIA
  nombre: str
  plan: eleam_base | eleam_pro | familia_gratis | familia_plus
  creada_en: datetime

Sitio:                       # la ELEAM física o la casa de la familia
  id: uuid
  organizacion_id: uuid
  nombre: str
  direccion_ficticia: str
  comuna: str
  lat: float
  lon: float
  geocerca: {tipo: circulo, radio_m: int} | {tipo: poligono, puntos: [[lat, lon], ...]}
  plano_id: uuid | null      # solo para ELEAM

Plano:
  id: uuid
  sitio_id: uuid
  json: PlanoJSON            # ver 10.2

PersonaMayor:
  id: uuid
  organizacion_id: uuid      # la organización que la cuida hoy
  nombres: str
  apellidos: str
  edad: int
  sitio_id: uuid
  habitacion_id: str | null  # zona del plano, solo ELEAM
  cama: str | null           # "A" | "B"
  movilidad: autovalente | semivalente | dependiente
  flags_cuidado: [riesgo_caida, riesgo_fuga, vive_solo]
  umbrales_override: dict | null
  foto_avatar: str           # iniciales; no usar fotos reales
  historial_organizaciones: [{organizacion_id, desde, hasta}]

Dispositivo:
  id: uuid
  persona_id: uuid | null
  fuente: gcare_4g | generic_4g | health_connect | healthkit
  id_externo: str            # IMEI o device id simulado
  modelo_ficticio: str
  estado: activo | sin_datos | bateria_baja | no_usado
  ultima_senal: datetime | null
  bateria: int | null

Usuario:
  id: uuid
  nombre: str
  email: str
  password_demo: str         # todos usan "vesta1234"
  membresias: [{organizacion_id, rol}]

Rol:                         # ver la matriz 7.1
  ELEAM: director | cuidador
  FAMILIA: cuidador_principal | cuidador_secundario
  transversal: familiar_vinculado   # familia de un residente de ELEAM (Conexión Familia)

VinculoFamiliar:
  id: uuid
  usuario_id: uuid
  persona_id: uuid
  parentesco: str
  conexion_familia_activa: bool    # B2B2C en ELEAM

Consentimiento:
  id: uuid
  persona_id: uuid
  otorgado_por: persona | representante
  representante: {nombre, parentesco, respaldo_doc: str} | null
  alcances: [vitales, ubicacion, alertas, actividad, compartir_familia]
  vigente_desde: datetime
  revocado_en: datetime | null
  version_texto: str

Evento:                      # VestaEvento persistido (5.2)
Alerta:
  id: uuid
  persona_id: uuid
  organizacion_id: uuid
  regla: str
  severidad: info | atencion | critica
  estado: abierta | reconocida | resuelta
  abierta_en: datetime
  reconocida_por: uuid | null
  reconocida_en: datetime | null
  resuelta_por: uuid | null
  resuelta_en: datetime | null
  nota_resolucion: str | null
  evento_origen_id: uuid
  zona: str | null

Auditoria:
  id: uuid
  ts: datetime
  actor: usuario_id | "sistema"
  accion: str                # ver_persona | evento_rechazado_consentimiento | revocar | trasladar | ...
  persona_id: uuid | null
  detalle: json
```

### 5.2 Contrato central: `VestaEvento`

```python
class VestaEvento(BaseModel):
    id: UUID
    persona_id: UUID
    dispositivo_id: UUID
    fuente: Literal["gcare_4g", "generic_4g", "health_connect", "healthkit", "simulador"]
    id_externo: str                      # para deduplicar
    tipo: Literal["vital", "ubicacion", "alerta", "actividad", "dispositivo"]
    subtipo: str                         # ver tabla 5.3
    valor: float | None = None
    unidad: str | None = None            # "bpm" | "%" | "pasos" | "min"
    lat: float | None = None
    lon: float | None = None
    precision_m: float | None = None
    zona: str | None = None              # "H4" | "patio" | "fuera" | "casa"
    ts: datetime                         # cuando ocurrió (UTC)
    recibido_en: datetime                # cuando llegó (UTC); la diferencia mide la latencia
    consentimiento_id: UUID              # obligatorio: sin consentimiento no existe el evento
    crudo: dict | None = None            # payload original (solo en DEMO_MODE)
```

### 5.3 Subtipos

| tipo | subtipos | alcance de consentimiento que exige |
|---|---|---|
| `vital` | `fc`, `spo2`, `sueno_min` | `vitales` |
| `ubicacion` | `gps`, `zona_beacon`, `entra_geocerca`, `sale_geocerca` | `ubicacion` |
| `alerta` | `sos`, `caida` | `alertas` |
| `actividad` | `pasos`, `inactividad` | `actividad` |
| `dispositivo` | `bateria`, `en_muneca`, `fuera_muneca`, `heartbeat` | `alertas` (lo necesita la operación) |

---

## 6. Fuentes simuladas ("cualquier reloj")

### 6.1 Matriz de capacidades
Esta matriz determina qué muestra la UI por fuente. **Donde una capacidad no existe, la UI dice "no disponible con este reloj"; nunca deja un hueco silencioso.**

| Capacidad | `gcare_4g` | `generic_4g` | `health_connect` | `healthkit` |
|---|---|---|---|---|
| Relojes que representa | Reloj SOS 4G tipo GCare | Relojes 4G genéricos | Galaxy, Pixel, Xiaomi y otros Android | Apple Watch |
| Transporte | Webhook HTTP | Tramas TCP | Lote HTTP desde la app acompañante | Lote HTTP desde la app acompañante |
| FC | ✅ cada 5 min | ✅ cada 10 min | ✅ en lote | ✅ en lote |
| SpO2 | ✅ cada 30 min | ⚠️ algunos modelos | ✅ en lote | ✅ en lote |
| Sueño | ❌ | ❌ | ✅ | ✅ |
| Pasos | ✅ | ✅ (en heartbeat) | ✅ | ✅ |
| GPS | ✅ cada 60 s | ✅ cada 60 s | ⚠️ vía teléfono, cada 10 min | ⚠️ vía iPhone, cuando cambia significativamente |
| Zona por beacon (BLE) | ✅ solo plan Pro (SUPUESTO) | ❌ | ❌ | ❌ |
| SOS | ✅ inmediato | ✅ inmediato | ❌ | ❌ |
| Caída | ✅ inmediato | ⚠️ depende del modelo | ❌ | ⚠️ conteo diario, sin tiempo real |
| Batería / en muñeca | ✅ | ✅ batería | ✅ batería del teléfono | ✅ |
| Latencia simulada | 1–5 s | 1–10 s | 15–45 min | 5–30 min |
| Modo típico | ELEAM y Familia | ELEAM y Familia | Familia | Familia |

> **Por qué importa:** en la ELEAM el residente no tiene teléfono, así que la realidad son relojes 4G autónomos. En modo Familia, la persona usa el reloj de consumo con su propio teléfono. La UI de cada modo debe reflejarlo.

### 6.2 Interfaz de adaptador

```python
class Adaptador(Protocol):
    fuente: str
    def parse(self, payload: bytes | dict, recibido_en: datetime) -> list[EventoCrudoNormalizable]: ...
    # Función pura: no accede a la BD. El normalizador resuelve persona,
    # consentimiento y zona después.
```

### 6.3 Formatos simulados de proveedor (todos SUPUESTO)

**a) `gcare_4g`: webhook JSON a `POST /ingest/gcare_4g`**
```json
{
  "imei": "860000000000101",
  "type": "FALL",
  "ts": 1765263120,
  "data": { "lat": -33.45612, "lon": -70.59688, "acc_m": 8, "beacon": "BCN-H4" }
}
```
Valores de `type`: `HR {bpm}`, `SPO2 {pct}`, `LOC {lat,lon,acc_m,beacon?}`, `SOS {lat,lon}`, `FALL {lat,lon,beacon?}`, `BATT {pct}`, `WEAR {on: bool}`, `STEPS {count}`, `HB {}`.

**b) `generic_4g`: tramas de texto por TCP al puerto `:7700`.** Están inspiradas en el protocolo común de relojes 4G y simplificadas. `LEN` es el largo del contenido en 4 dígitos hexadecimales.
```text
[3G*860000000000205*0011*LK,4520,0,76]                          # heartbeat: pasos, -, batería
[3G*860000000000205*004A*UD,091226,031205,A,-33.45601,S,-70.59702,W,0.0,0,8]   # posición
[3G*860000000000205*0036*AL,091226,031205,A,-33.45601,S,-70.59702,W,SOS]       # alarma: SOS | FALL
[3G*860000000000205*000C*bphrt,88]                              # FC
```
El adaptador debe aceptar tramas fragmentadas o concatenadas en el mismo paquete TCP. Esto se testea.

**c) `health_connect`: lote HTTP a `POST /ingest/health_connect`** (lo enviaría la app acompañante Android)
```json
{
  "device_id": "hc-rosa-gonzalez",
  "sent_at": "2026-12-09T13:30:00Z",
  "records": [
    { "recordType": "HeartRateRecord", "samples": [
      { "time": "2026-12-09T13:02:00Z", "beatsPerMinute": 74 },
      { "time": "2026-12-09T13:07:00Z", "beatsPerMinute": 77 } ] },
    { "recordType": "OxygenSaturationRecord", "time": "2026-12-09T13:05:00Z", "percentage": 96.0 },
    { "recordType": "StepsRecord", "startTime": "2026-12-09T12:00:00Z", "endTime": "2026-12-09T13:00:00Z", "count": 412 },
    { "recordType": "SleepSessionRecord", "startTime": "2026-12-09T03:10:00Z", "endTime": "2026-12-09T09:40:00Z" }
  ],
  "phone_location": { "time": "2026-12-09T13:20:00Z", "lat": -33.61172, "lon": -70.57581, "acc_m": 15 }
}
```

**d) `healthkit`: lote HTTP a `POST /ingest/healthkit`** (lo enviaría la app acompañante iOS)
```json
{
  "device_id": "hk-hernan-perez",
  "samples": [
    { "type": "HKQuantityTypeIdentifierHeartRate", "value": 71, "unit": "count/min",
      "startDate": "2026-12-09T13:00:00Z", "endDate": "2026-12-09T13:00:00Z" },
    { "type": "HKQuantityTypeIdentifierOxygenSaturation", "value": 0.97, "unit": "%",
      "startDate": "2026-12-09T13:00:00Z", "endDate": "2026-12-09T13:00:00Z" },
    { "type": "HKQuantityTypeIdentifierStepCount", "value": 380, "unit": "count",
      "startDate": "2026-12-09T12:00:00Z", "endDate": "2026-12-09T13:00:00Z" },
    { "type": "HKQuantityTypeIdentifierNumberOfTimesFallen", "value": 0, "unit": "count",
      "startDate": "2026-12-09T00:00:00Z", "endDate": "2026-12-09T13:00:00Z" }
  ],
  "location": { "ts": "2026-12-09T13:15:00Z", "lat": -33.52271, "lon": -70.59862, "source": "iphone" }
}
```
Nota: en HealthKit la SpO2 llega como fracción (0.97); el adaptador la convierte a 97 %.

### 6.4 Simulador

- **Reloj virtual** compartido entre `api` y `simulator` (`core/tiempo.py`). Velocidades: `x1`, `x10`, `x60` y `x360`. El backend usa este reloj para las ventanas de reglas.
- **Generador base:** por cada dispositivo produce señales plausibles según su fuente y su capacidad (6.1). Usa una seed fija (`SIM_SEED=42`) para que los tests sean deterministas.
- **Patrones diarios:** FC más baja de noche, pasos concentrados entre 9:00 y 12:00 y entre 15:00 y 18:00, residentes en su habitación de 22:00 a 7:00 y en el comedor a las 8:30, 13:00 y 19:00 (ELEAM).
- **Escenarios:** archivos YAML (sección 12) que inyectan eventos en momentos relativos.
- **API de control:** solo existe si `DEMO_MODE=true`.
  - `POST /sim/escenarios/{id}/iniciar`
  - `POST /sim/velocidad {x}`
  - `POST /sim/pausar`
  - `GET /sim/estado`
  - `POST /sim/reset`
- **Historial:** `make seed` genera 24 h hacia atrás con el generador base, para que los gráficos de tendencias no aparezcan vacíos.

---

## 7. Roles y permisos

### 7.1 Matriz

| Acción | director (ELEAM) | cuidador (ELEAM) | familiar_vinculado | cuidador_principal (Familia) | cuidador_secundario (Familia) |
|---|---|---|---|---|---|
| Ver gemelo 3D y todos los residentes | ✅ | ✅ | ❌ | — | — |
| Ver a *su* persona | ✅ | ✅ | ✅ si hay consentimiento `compartir_familia` y Conexión Familia activa | ✅ | ✅ |
| Ver ubicación exacta | ✅ | ✅ | ❌ (solo "en la residencia / fuera") | ✅ | ✅ |
| Reconocer y resolver alertas | ✅ | ✅ | ❌ | ✅ | ✅ |
| Recibir alertas críticas | ✅ | ✅ (turno) | ✅ si lo configura | ✅ | ✅ |
| Editar el plano | ✅ | ❌ | ❌ | — | — |
| Gestionar dispositivos | ✅ | ✅ | ❌ | ✅ | ❌ |
| Gestionar consentimientos | ✅ | ❌ | ✅ si es el representante | ✅ | ❌ |
| Invitar al círculo | ✅ (familiares) | ❌ | ❌ | ✅ | ❌ |
| Trasladar la persona a una ELEAM | — | — | — | ✅ (inicia) + director acepta | ❌ |
| Ver la auditoría | ✅ | ❌ | ✅ (solo su persona) | ✅ (solo su persona) | ❌ |

Toda lectura de la ficha de una persona deja un registro `ver_persona` en la auditoría.

### 7.2 Planes como feature flags (`config/planes.yaml`)

```yaml
familia_gratis: { max_personas: 1, historial_dias: 7,  alertas_tiempo_real: false, max_cuidadores: 2 }
familia_plus:   { max_personas: 3, historial_dias: 90, alertas_tiempo_real: true,  max_cuidadores: 6 }
eleam_base:     { max_residentes: 15, gemelo: "2.5d", beacons: false, historial_dias: 30, exportar: csv }
eleam_pro:      { max_residentes: 60, gemelo: "3d",   beacons: true,  historial_dias: 365, exportar: csv_pdf, multi_sede: true }
conexion_familia: { requiere: eleam_*, ve: [estado, alertas_criticas, tendencias], no_ve: [ubicacion_exacta] }
```
Precios de referencia, solo para mostrar en la página de planes (no se cobra): Familia Plus $4.990/mes; Conexión Familia $5.990/mes, con 25 % para la ELEAM; ELEAM Pro $1.500 por residente al mes; ELEAM Base $0.

---

## 8. Consentimiento (obligatorio, desde el diseño)

### 8.1 Reglas
1. Existe un consentimiento **por persona**, con **alcances** separados: `vitales`, `ubicacion`, `alertas`, `actividad` y `compartir_familia`.
2. Lo otorga la **persona**, o su **representante** cuando la persona no puede consentir. En el caso del representante, se guardan su nombre, su parentesco y una referencia al documento de respaldo (en el MVP basta un texto).
3. **Guardia de ingesta:** si el evento exige un alcance que no está vigente, el evento **no se guarda** y se registra `evento_rechazado_consentimiento` en la auditoría, con la fuente y el subtipo, sin el valor.
4. **Revocar** tiene efecto inmediato: el estado en vivo limpia la ubicación y la UI muestra "Ubicación no autorizada".
5. Cada cambio crea una nueva versión; nunca se edita sobre la anterior.
6. Si una persona no tiene consentimiento, aparece en el plano como **"Sin monitoreo"** (gris) y sin datos.

### 8.2 Pantalla de consentimiento (ambos modos)
- Texto claro, con un ejemplo concreto de qué ve cada rol.
- Un switch por alcance con su explicación.
- Selector "Otorga: la persona / su representante" y los campos del representante.
- Historial de versiones y un botón "Revocar todo".
- La auditoría visible para quien tiene permiso.

---

## 9. Motor de alertas

### 9.1 Reglas (`rules/`)

| id | Disparador | Severidad | Aplica a |
|---|---|---|---|
| `R01_SOS` | `alerta.sos` | crítica | todos |
| `R02_CAIDA` | `alerta.caida` | crítica | todos |
| `R03_FUGA` | `ubicacion.sale_geocerca` con flag `riesgo_fuga`, o entre 22:00 y 07:00 | crítica | ELEAM |
| `R04_SALIDA` | `ubicacion.sale_geocerca` (sin R03) | info | Familia ("Salió de casa") |
| `R05_FC_ALTA` | `fc` sobre el umbral alto sostenido 10 min | atención | todos |
| `R06_FC_BAJA` | `fc` bajo el umbral bajo sostenido 10 min | atención | todos |
| `R07_SPO2_BAJA` | `spo2` bajo el umbral, 2 lecturas seguidas | atención; crítica bajo el umbral crítico | todos |
| `R08_SIN_DATOS` | sin `heartbeat` ni otro evento por más de 30 min (4G) o más de 3 h (consumo) | atención | todos |
| `R09_BATERIA` | batería < 15 % | info; atención si < 5 % | todos |
| `R10_FUERA_MUNECA_NOCHE` | `fuera_muneca` por más de 60 min entre 22:00 y 07:00 | atención | ELEAM |
| `R11_INACTIVIDAD` | 0 pasos entre 9:00 y 13:00 en una persona `autovalente` | info | Familia |

- **Deduplicación:** una alerta abierta del mismo tipo y la misma persona no se duplica; se actualiza.
- **Ciclo:** `abierta → reconocida → resuelta`. Resolver exige una nota corta y el tipo de resolución: `falsa_alarma`, `atendida` o `derivada`.
- **Escalamiento (ELEAM):** si una alerta crítica sigue sin reconocer después de 3 min, notifica al director. Si hay `compartir_familia`, notifica a la familia según su configuración.

### 9.2 Umbrales por defecto (`config/umbrales_default.yaml`)

```yaml
# VALORES DE DEMOSTRACIÓN. No son recomendaciones clínicas.
# En producción los define un profesional de salud para cada persona.
fc_alta_bpm: 120
fc_baja_bpm: 45
spo2_atencion_pct: 92
spo2_critica_pct: 88
sin_datos_min_4g: 30
sin_datos_min_consumo: 180
bateria_info_pct: 15
bateria_atencion_pct: 5
```
Cada persona puede sobrescribirlos con `umbrales_override`. La UI siempre muestra la leyenda: "Umbrales de ejemplo: ajústalos con el equipo de salud".

---

## 10. Gemelo 3D (modo ELEAM)

### 10.1 Niveles según plan
- **eleam_base (2.5D):** vista isométrica con piezas extruidas de poca altura. Cada residente aparece **en su habitación asignada** y su ubicación se resume en "en la residencia / fuera".
- **eleam_pro (3D):** cámara orbital, pisos apilables y **zona por beacon**: el marcador del residente se mueve a la zona detectada.
- En ambos, las **alertas** hacen pulsar la zona y al residente, y la cámara se acerca al hacer clic en la alerta.

### 10.2 Formato `PlanoJSON` (en metros; origen abajo a la izquierda)

```json
{
  "version": 1,
  "pisos": [{ "id": "P1", "nombre": "Piso 1", "altura_m": 2.6 }],
  "zonas": [
    { "id": "H1", "nombre": "Habitación 1", "tipo": "habitacion", "piso": "P1", "x": 0, "y": 9, "w": 6, "h": 7, "camas": ["A","B"] }
  ],
  "beacons": [{ "id": "BCN-H1", "zona": "H1" }],
  "exterior": [{ "id": "patio", "nombre": "Patio", "x": 5, "y": -8, "w": 15, "h": 8 }]
}
```
Valores de `tipo`: `habitacion`, `comedor`, `estar`, `enfermeria`, `banos`, `pasillo`, `hall`, `patio`.

### 10.3 Editor de plano (plantilla)
- Grilla de 1 m. Se arrastran piezas desde una paleta de tipos. Cada pieza permite nombre, tamaño y camas.
- Botón **"Usar plantilla"**: genera un pasillo central con N habitaciones a cada lado.
- **Objetivo de UX:** que una ELEAM chica arme su plano en menos de 10 minutos.

### 10.4 Marcadores y estados
- **Marcador:** cápsula con las iniciales del residente.
- **Colores de estado:**
  - Ok: salvia
  - Atención: ámbar
  - Crítica: coral, con anillo pulsante
  - Sin datos: gris con borde punteado
  - Sin monitoreo: gris sólido y el ícono de candado
- **El estado nunca depende solo del color:** cada estado lleva además un ícono y un texto.

---

## 11. Datos poblados (seed)

Todos los nombres, direcciones, IMEI y coordenadas son **ficticios**. Todos los usuarios usan la contraseña `vesta1234`.

### 11.1 Organizaciones y sitios

```yaml
organizaciones:
  - id: org-los-aromos
    tipo: ELEAM
    nombre: "Residencia Los Aromos"
    plan: eleam_base
    sitio: { nombre: "Los Aromos", comuna: "Ñuñoa", direccion_ficticia: "Av. Los Aromos 1234",
             lat: -33.45600, lon: -70.59700, geocerca: { tipo: circulo, radio_m: 45 }, plano: los-aromos.json }
  - id: org-santa-clara
    tipo: ELEAM
    nombre: "Casa de Reposo Santa Clara"
    plan: eleam_pro
    sitio: { nombre: "Santa Clara", comuna: "Viña del Mar", direccion_ficticia: "Calle Quillota 880",
             lat: -33.02450, lon: -71.55180, geocerca: { tipo: circulo, radio_m: 40 }, plano: santa-clara.json }
  - id: org-fam-gonzalez
    tipo: FAMILIA
    nombre: "Familia González"
    plan: familia_gratis
    sitio: { nombre: "Casa de Rosa", comuna: "Puente Alto", lat: -33.61172, lon: -70.57581, geocerca: { tipo: circulo, radio_m: 60 } }
  - id: org-fam-perez
    tipo: FAMILIA
    nombre: "Familia Pérez"
    plan: familia_plus
    sitio: { nombre: "Casa de Hernán", comuna: "La Florida", lat: -33.52271, lon: -70.59862, geocerca: { tipo: circulo, radio_m: 60 } }
  - id: org-fam-munoz
    tipo: FAMILIA
    nombre: "Familia Muñoz"
    plan: familia_plus
    sitio: { nombre: "Casa de Elena", comuna: "Concepción", lat: -36.82700, lon: -73.05030, geocerca: { tipo: circulo, radio_m: 60 } }
  - id: org-fam-araya
    tipo: FAMILIA
    nombre: "Familia Araya"
    plan: familia_plus
    sitio: { nombre: "Ex casa de Jorge", comuna: "Macul", lat: -33.48550, lon: -70.59900, geocerca: { tipo: circulo, radio_m: 60 } }
    nota: "Jorge se trasladó a Los Aromos; se usa para demostrar el historial previo y el escenario S10"
```

### 11.2 Plano de Los Aromos (`seed/planos/los-aromos.json`, un piso, 33 × 16 m)

```json
{
  "version": 1,
  "pisos": [{ "id": "P1", "nombre": "Piso 1", "altura_m": 2.6 }],
  "zonas": [
    { "id": "PAS", "nombre": "Pasillo",        "tipo": "pasillo",    "piso": "P1", "x": 0,  "y": 7, "w": 33, "h": 2 },
    { "id": "H1",  "nombre": "Habitación 1",   "tipo": "habitacion", "piso": "P1", "x": 0,  "y": 9, "w": 6,  "h": 7, "camas": ["A","B"] },
    { "id": "H2",  "nombre": "Habitación 2",   "tipo": "habitacion", "piso": "P1", "x": 6,  "y": 9, "w": 6,  "h": 7, "camas": ["A","B"] },
    { "id": "H3",  "nombre": "Habitación 3",   "tipo": "habitacion", "piso": "P1", "x": 12, "y": 9, "w": 6,  "h": 7, "camas": ["A","B"] },
    { "id": "H4",  "nombre": "Habitación 4",   "tipo": "habitacion", "piso": "P1", "x": 18, "y": 9, "w": 6,  "h": 7, "camas": ["A","B"] },
    { "id": "H5",  "nombre": "Habitación 5",   "tipo": "habitacion", "piso": "P1", "x": 24, "y": 9, "w": 3,  "h": 7, "camas": ["A"] },
    { "id": "H6",  "nombre": "Habitación 6",   "tipo": "habitacion", "piso": "P1", "x": 27, "y": 9, "w": 3,  "h": 7, "camas": ["A"] },
    { "id": "H8",  "nombre": "Habitación 8",   "tipo": "habitacion", "piso": "P1", "x": 30, "y": 9, "w": 3,  "h": 7, "camas": ["A"] },
    { "id": "HALL","nombre": "Hall de entrada","tipo": "hall",       "piso": "P1", "x": 0,  "y": 0, "w": 5,  "h": 7 },
    { "id": "COM", "nombre": "Comedor",        "tipo": "comedor",    "piso": "P1", "x": 5,  "y": 0, "w": 8,  "h": 7 },
    { "id": "EST", "nombre": "Sala de estar",  "tipo": "estar",      "piso": "P1", "x": 13, "y": 0, "w": 7,  "h": 7 },
    { "id": "ENF", "nombre": "Enfermería",     "tipo": "enfermeria", "piso": "P1", "x": 20, "y": 0, "w": 4,  "h": 7 },
    { "id": "BAN", "nombre": "Baños",          "tipo": "banos",      "piso": "P1", "x": 24, "y": 0, "w": 3,  "h": 7 },
    { "id": "H7",  "nombre": "Habitación 7",   "tipo": "habitacion", "piso": "P1", "x": 27, "y": 0, "w": 6,  "h": 7, "camas": ["A","B"] }
  ],
  "beacons": [],
  "exterior": [{ "id": "patio", "nombre": "Patio", "x": 5, "y": -8, "w": 15, "h": 8 }]
}
```

### 11.3 Plano de Santa Clara (`seed/planos/santa-clara.json`, dos pisos, plan Pro con beacons)
Genéralo con la misma lógica:
- **P1:** hall, comedor, sala de estar, enfermería, baños y habitaciones `S101` a `S104` (dobles).
- **P2:** sala de estar 2, baños 2 y habitaciones `S201` a `S203` (dobles).
- Agrega un beacon `BCN-<zona>` por cada zona.

### 11.4 Residentes de Los Aromos (12; queda libre la cama H8-A)

| id | Nombre | Edad | Hab. | Movilidad | Flags | Fuente | IMEI / id | Consentimiento |
|---|---|---|---|---|---|---|---|---|
| r01 | Jorge Araya Vega | 88 | H1-A | semivalente | riesgo_fuga | gcare_4g | 860000000000101 | representante: Rodrigo Araya (hijo); todos los alcances; trasladado desde Familia Araya |
| r02 | Luis Cárcamo Díaz | 90 | H1-B | semivalente | riesgo_fuga, riesgo_caida | gcare_4g | 860000000000102 | representante: Marta Cárcamo (hija); todos |
| r03 | María Inés Contreras Lagos | 84 | H2-A | autovalente | — | gcare_4g | 860000000000103 | propio; todos |
| r04 | Ana Luisa Tapia Mora | 79 | H2-B | autovalente | — | gcare_4g | 860000000000104 | propio; todos menos compartir_familia |
| r05 | Olga Saavedra Ríos | 92 | H3-A | dependiente | riesgo_caida | generic_4g | 860000000000205 | representante: Iván Saavedra (sobrino); todos |
| r06 | Teresa Valdés Ortiz | 86 | H3-B | semivalente | riesgo_caida | gcare_4g | 860000000000106 | propio; todos |
| r07 | Ramón Fuentealba Gatica | 83 | H4-A | autovalente | — | gcare_4g | 860000000000107 | propio; todos |
| r08 | Sergio Lillo Navarrete | 87 | H4-B | semivalente | riesgo_caida | gcare_4g | 860000000000108 | representante: Claudia Lillo (hija); todos |
| r09 | Carmen Gloria Pizarro Rojas | 81 | H5-A | autovalente | — | gcare_4g | 860000000000109 | propio; todos |
| r10 | Eduardo Bravo Medina | 89 | H6-A | autovalente | — | generic_4g | 860000000000210 | propio; **ubicación revocada** (vitales, alertas y actividad sí) |
| r11 | Hilda Sepúlveda Ruiz | 94 | H7-A | dependiente | riesgo_caida | — (sin reloj) | — | **rechazado** → "Sin monitoreo" |
| r12 | Patricio Orellana Muñoz | 80 | H7-B | autovalente | — | gcare_4g | 860000000000112 | propio; todos |

### 11.5 Residentes de Santa Clara (10, plan Pro)

| id | Nombre | Edad | Hab. | Fuente | IMEI | Consentimiento |
|---|---|---|---|---|---|---|
| s01 | Rosa Elvira Cáceres Pino | 85 | S101-A | gcare_4g | 860000000000301 | propio |
| s02 | Humberto Leiva Castro | 91 | S101-B | gcare_4g | 860000000000302 | representante (hijo) |
| s03 | Gladys Espinoza Vera | 83 | S102-A | gcare_4g | 860000000000303 | propio |
| s04 | Arturo Pino Salinas | 88 | S102-B | generic_4g | 860000000000404 | propio |
| s05 | Lidia Morales Vargas | 90 | S103-A | gcare_4g | 860000000000305 | representante (hija) |
| s06 | Manuel Rivas Toro | 86 | S103-B | gcare_4g | 860000000000306 | propio |
| s07 | Nora Jiménez Alarcón | 82 | S104-A | gcare_4g | 860000000000307 | propio |
| s08 | Óscar Figueroa Lagos | 84 | S201-A | gcare_4g | 860000000000308 | propio |
| s09 | Elsa Cortés Aguirre | 95 | S202-A | generic_4g | 860000000000409 | representante (nieta) |
| s10 | Raúl Henríquez Soto | 87 | S203-A | gcare_4g | 860000000000310 | propio |

### 11.6 Personas en modo Familia

| id | Persona | Edad | Org | Flags | Fuente | Device id | Consentimiento |
|---|---|---|---|---|---|---|---|
| f01 | Rosa González Fuentes | 81 | Familia González | vive_solo | health_connect (Xiaomi + Android) | hc-rosa-gonzalez | propio; todos |
| f02 | Hernán Pérez Soto | 77 | Familia Pérez | vive_solo | healthkit (Apple Watch + iPhone) | hk-hernan-perez | propio; todos |
| f03 | Elena Muñoz Rojas | 85 | Familia Muñoz | vive_solo, riesgo_caida | generic_4g | 860000000000511 | propio; todos |

### 11.7 Usuarios demo

```yaml
usuarios:
  # Los Aromos
  - { nombre: "Paula Riquelme",   email: "paula@losaromos.demo",   rol: director,  org: org-los-aromos }
  - { nombre: "Jessica Morales",  email: "jessica@losaromos.demo", rol: cuidador,  org: org-los-aromos, turno: noche }
  - { nombre: "Daniela Soto",     email: "daniela@losaromos.demo", rol: cuidador,  org: org-los-aromos, turno: dia }
  # Santa Clara
  - { nombre: "Marcelo Ibáñez",   email: "marcelo@santaclara.demo", rol: director, org: org-santa-clara }
  - { nombre: "Fernanda Lagos",   email: "fernanda@santaclara.demo", rol: cuidador, org: org-santa-clara, turno: noche }
  # Familias vinculadas a residentes (B2B2C)
  - { nombre: "Rodrigo Araya",    email: "rodrigo@familia.demo", rol: familiar_vinculado, persona: r01, conexion_familia: true, ademas: { org: org-fam-araya, rol: cuidador_principal } }
  - { nombre: "Claudia Lillo",    email: "claudia@familia.demo", rol: familiar_vinculado, persona: r08, conexion_familia: true }
  - { nombre: "Marta Cárcamo",    email: "marta@familia.demo",   rol: familiar_vinculado, persona: r02, conexion_familia: false }  # muestra la invitación a activar
  # Modo Familia
  - { nombre: "Carolina González", email: "carolina@familia.demo", rol: cuidador_principal,  org: org-fam-gonzalez }
  - { nombre: "Matías Rojas González", email: "matias@familia.demo", rol: cuidador_secundario, org: org-fam-gonzalez }
  - { nombre: "Felipe Pérez",     email: "felipe@familia.demo",  rol: cuidador_principal,  org: org-fam-perez }
  - { nombre: "Patricia Muñoz",   email: "patricia@familia.demo", rol: cuidador_principal, org: org-fam-munoz }
```

### 11.8 Historial e incidentes sembrados (últimas 24 h)
- 24 h de señales base para todos los dispositivos activos.
- **Alertas resueltas** (para que la bitácora no aparezca vacía):
  - r06: caída a las 06:40, resuelta como "atendida" por Jessica ("Se levantó sola al baño, sin lesiones").
  - r07: batería baja a las 14:10, resuelta.
  - f02: "Salió de casa" a las 10:42 y "Volvió a casa" a las 12:15.
- **Alerta abierta** al iniciar: r05 `R08_SIN_DATOS` (reloj genérico sin señal hace 40 min).
- **Rosa (f01):** 3 noches seguidas con menos de 5 h de sueño, para el insight de tendencia del escenario S07.

---

## 12. Escenarios de simulación

Formato YAML (`seed/escenarios/`):

```yaml
id: S02
nombre: "Caída nocturna en Habitación 4"
org: org-los-aromos
hora_virtual_inicio: "03:10"
pasos:
  - { t: "+0s",  fuente: gcare_4g, imei: "860000000000108", type: WEAR, data: { on: true } }
  - { t: "+90s", fuente: gcare_4g, imei: "860000000000108", type: FALL, data: { lat: -33.45604, lon: -70.59698 } }
  - { t: "+95s", fuente: gcare_4g, imei: "860000000000108", type: HR, data: { bpm: 104 } }
esperado:
  - alerta: { persona: r08, regla: R02_CAIDA, severidad: critica, zona: H4 }
  - ui: "H4 pulsa en coral; la alerta aparece primera en la cola"
  - escalamiento: "si nadie la reconoce en 3 min virtuales, notifica a Paula (director)"
  - familia: "Claudia Lillo recibe la alerta (compartir_familia + Conexión Familia activa)"
```

| id | Modo | Nombre | Qué demuestra | Criterio de aceptación |
|---|---|---|---|---|
| S01 | ELEAM | Día normal | Generador base, plano en verde | 0 alertas críticas en 1 h virtual a x60 |
| S02 | ELEAM | Caída nocturna (r08) | SOS/caída 4G, escalamiento, B2B2C | Alerta crítica en < 2 s; escala a los 3 min; Claudia la ve |
| S03 | ELEAM | Fuga por el patio (r02) | Geocerca + `riesgo_fuga` | `R03_FUGA` crítica; última posición en el mini-mapa |
| S04 | ELEAM | Reloj descargado (r07) | Batería → sin datos | `R09` y después `R08`; marcador gris punteado |
| S05 | ELEAM | FC alta sostenida (r03) | Regla con ventana | `R05` atención recién a los 10 min, no antes |
| S06 | ELEAM | Consentimiento revocado (r10) | Guardia de ingesta | Las posiciones no se guardan; la auditoría muestra los rechazos; la UI dice "Ubicación no autorizada" |
| S07 | Familia | Datos en lote con retraso (Rosa) | Latencia de `health_connect` | La UI muestra "Última sincronización hace 25 min" y el insight de sueño |
| S08 | Familia | Sale y vuelve (Hernán) | Ubicación desde el iPhone | Estado "Afuera desde 10:42" y luego "En casa" |
| S09 | Familia | SOS (Elena) | 4G en modo Familia | Alerta crítica a Patricia con ubicación |
| S10 | Puente | Traslado de Jorge a Los Aromos | Traslado con historial | El historial previo es visible en Los Aromos; el consentimiento se reconfirma; Rodrigo pasa a `familiar_vinculado` |
| S11 | Pro | Recorrido con beacons (s03, Santa Clara) | Zona por beacon en 3D | El marcador se mueve de S102 al comedor y vuelve |

---

## 13. API

### 13.1 REST (prefijo `/api`)

```text
POST   /auth/demo-login                 {email, password} -> JWT
GET    /me
GET    /orgs/{org}/vivo                 snapshot del estado en vivo
GET    /orgs/{org}/personas
GET    /personas/{id}
GET    /personas/{id}/eventos?tipo=&desde=&hasta=
GET    /personas/{id}/tendencias?metrica=fc|spo2|pasos|sueno&rango=24h|7d|30d
POST   /personas/{id}/traslado          {org_destino}  (inicia el cuidador_principal)
POST   /traslados/{id}/aceptar          (director de destino)
GET    /orgs/{org}/alertas?estado=
POST   /alertas/{id}/reconocer
POST   /alertas/{id}/resolver           {tipo, nota}
GET    /personas/{id}/consentimientos
POST   /personas/{id}/consentimientos   (crea una nueva versión)
POST   /consentimientos/{id}/revocar
GET    /orgs/{org}/auditoria?persona=
GET    /sitios/{id}/plano
PUT    /sitios/{id}/plano
GET    /orgs/{org}/dispositivos
POST   /dispositivos                    {fuente, id_externo, persona_id}
GET    /orgs/{org}/bitacora.csv?desde=&hasta=
GET    /planes
```

### 13.2 Ingesta
```text
POST   /ingest/gcare_4g
POST   /ingest/health_connect
POST   /ingest/healthkit
TCP    :7700                            generic_4g
```

### 13.3 WebSocket `/ws/orgs/{org}?token=`
Mensajes del servidor:
```json
{ "t": "snapshot", "personas": [...], "alertas_abiertas": [...] }
{ "t": "evento", "persona_id": "...", "evento": { ...VestaEvento } }
{ "t": "alerta", "accion": "abierta|actualizada|reconocida|resuelta", "alerta": { ... } }
{ "t": "persona_estado", "persona_id": "...", "estado": "ok|atencion|critica|sin_datos|sin_monitoreo", "zona": "H4" }
```
Cada usuario recibe solo lo que su rol puede ver (sección 7). El filtrado se hace en el servidor.

### 13.4 Simulador (`DEMO_MODE=true`)
```text
GET  /sim/estado
POST /sim/escenarios/{id}/iniciar
POST /sim/velocidad      {x: 1|10|60|360}
POST /sim/pausar
POST /sim/reset          (vuelve al seed)
```

---

## 14. Frontend: pantallas y rutas

### 14.1 Entrada demo
- `/`: selector "Entrar como" con dos tarjetas (ELEAM y Familia) y la lista de usuarios demo de cada una. Hace login con un clic.

### 14.2 Modo ELEAM (`/eleam/[org]/...`)

| Ruta | Contenido |
|---|---|
| `turno` | **Pantalla principal.** Gemelo 3D/2.5D (≈65 %), cola de alertas a la derecha (abiertas primero, ordenadas por severidad y antigüedad) y abajo una tira de residentes con su estado. Al hacer clic en una alerta, la cámara va a la zona y abre un panel con acciones. |
| `residentes` | Tabla con columnas estado, habitación, reloj, batería, última señal y consentimiento. Filtros. |
| `residentes/[id]` | Detalle: estado actual, tendencias (FC, SpO2, pasos), eventos recientes, dispositivo con su matriz de capacidades, consentimiento y familiares vinculados. |
| `plano` | Editor de plano (10.3). |
| `dispositivos` | Lista, asignación y fuente de cada dispositivo. |
| `consentimientos` | Estado por residente y versiones. |
| `bitacora` | Registro de alertas resueltas y eventos clave, con filtros y exportación a CSV. Es la evidencia operativa. |
| `planes` | Plan actual, comparación y cuántas familias tienen la Conexión Familia activa. |

### 14.3 Modo Familia (`/familia/[org]/...`)

| Ruta | Contenido |
|---|---|
| `hoy` | Tarjeta grande por persona: **En casa / Afuera / Necesita ayuda**, la última señal, la batería, el reloj y la latencia ("Sincronizado hace 25 min" cuando la fuente es de consumo). Debajo, alertas recientes e insights simples. |
| `persona/[id]` | Tendencias de 7 y 30 días, un mapa simple casa/afuera y las capacidades del reloj. |
| `alertas` | Historial de alertas y acciones. |
| `circulo` | Cuidadores, roles e invitación. |
| `consentimiento` | Pantalla de la sección 8.2. |
| `trasladar` | Flujo de traslado a una ELEAM (escenario S10). |

**`familiar_vinculado` (Conexión Familia):** usa las rutas del modo Familia, pero con la etiqueta "En Residencia Los Aromos". Ve el estado ("En la residencia"), las alertas críticas y las tendencias. **No ve el plano ni la ubicación exacta.** Si `conexion_familia_activa=false`, ve una invitación a activarla.

### 14.4 Panel del simulador (`/demo/simulador`)
- Reloj virtual, velocidad, pausa y reset.
- Una tarjeta por escenario con el botón "Iniciar" y el criterio esperado.
- Un log en vivo de payloads crudos por fuente (útil para mostrar "cualquier reloj" en una demo).

---

## 15. Fases de desarrollo y Definition of Done

| Fase | Entregable | Definition of Done |
|---|---|---|
| **F0 Setup** | Monorepo, docker compose, Makefile, CI local | `make up` levanta Postgres, la API (`/health`) y la web (página vacía). `make test` corre. |
| **F1 Dominio + seed** | Modelos, migraciones, carga de YAML, generador de 24 h | `make seed` crea todo lo de la sección 11; un test cuenta 2 ELEAM, 4 orgs Familia, 25 personas (24 con reloj; r11 sin monitoreo) y 12 usuarios demo. |
| **F2 Adaptadores** | 4 adaptadores + servidor TCP | Tests unitarios por adaptador con los payloads de 6.3, incluidas tramas TCP fragmentadas y la conversión de SpO2 en HealthKit. |
| **F3 Ingesta + consentimiento** | Normalizador, deduplicación, guardia | Test: un evento sin alcance → no se guarda y aparece en la auditoría. Test de deduplicación. |
| **F4 Reglas + estado en vivo + WS** | Motor R01–R11, snapshot, WebSocket | Tests por regla, incluidas las ventanas sostenidas. Un cliente WS de prueba recibe los mensajes de 13.3 filtrados por rol. |
| **F5 Simulador** | Reloj virtual, generadores, escenarios S01–S11, API de control | `make sim` corre S01 indefinidamente; cada escenario se puede disparar por la API. |
| **F6 Web ELEAM** | Rutas de 14.2 con gemelo 2.5D | Con S02 corriendo, H4 pulsa y la alerta se puede reconocer y resolver desde la UI. |
| **F7 Web Familia + B2B2C** | Rutas de 14.3 y vista del `familiar_vinculado` | S07, S08 y S09 se ven correctamente; Claudia ve a r08 sin plano ni ubicación exacta. |
| **F8 3D Pro + editor** | Cámara orbital, pisos, beacons, editor de plano | S11 mueve el marcador entre zonas; el editor guarda un plano nuevo con plantilla. |
| **F9 Traslado + consentimiento UI + auditoría** | Pantallas de la sección 8, S10 | S10 completo de punta a punta; la revocación de S06 se refleja en vivo. |
| **F10 E2E + pulido** | Playwright por escenario | Un test e2e por escenario S01–S11 en verde; `docs/PROGRESO.md` cerrado. |

---

## 16. Calidad

- **Tests mínimos:**
  - Adaptadores con 100 % de las ramas de parseo.
  - Reglas.
  - Guardia de consentimiento.
  - Filtrado por rol en el WebSocket.
  - Un e2e por escenario.
- **Rendimiento:** el gemelo 3D a 60 fps con 60 residentes en un notebook promedio. Instancia los marcadores y no recrees geometrías en cada render.
- **Accesibilidad:** WCAG 2.1 AA, el estado nunca depende solo del color, y todo se puede navegar con teclado.
- **Privacidad:** los logs no contienen valores de signos vitales; el payload crudo solo se guarda en `DEMO_MODE`.
- **Observabilidad:** latencia de ingesta (`recibido_en - ts`) por fuente, visible en el panel del simulador.

---

## 17. Glosario

| Término | Significado |
|---|---|
| **ELEAM** | Establecimiento de Larga Estadía para Adultos Mayores. |
| **Conexión Familia** | Suscripción que permite a la familia de un residente ver su estado (B2B2C). |
| **Gemelo** | Representación 2.5D/3D del plano de la ELEAM, con el estado en vivo. |
| **Fuente** | Tipo de origen de datos (familia de relojes y transporte). |
| **Alcance** | Tipo de dato cubierto por un consentimiento. |
| **Representante** | Persona que consiente por un residente que no puede hacerlo. |
| **SUPUESTO** | Formato o comportamiento inventado para la simulación; debe validarse con el proveedor real. |
