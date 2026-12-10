# Vesta Care · Simulador

Hace de los relojes que todavía no hay: genera señales plausibles para cada persona del seed y ejecuta los escenarios
S01–S11. Nunca habla `VestaEvento`: arma los payloads como los mandaría cada proveedor (webhook del reloj SOS 4G,
tramas TCP del 4G genérico, lotes de Health Connect y HealthKit), así la ingesta pasa por los mismos adaptadores que
usaría un reloj real.

## Dos maneras de usarlo

| | Local (`make sim`) | En Vercel |
|---|---|---|
| Cómo corre | Proceso propio con API de control en `:8100` | Librería que importa la API (`SIM_EN_PROCESO=true`) |
| Transporte | HTTP a `/ingest/{fuente}` y TCP a `:7700` (`red.py`) | Llamada directa a la ingesta, sin red |
| Quién lo controla | La API le avisa los cambios de reloj y los escenarios | La instancia líder de la API (ver `apps/api/README.md`) |

El reloj virtual siempre vive en la API (D-003); el simulador solo lo sigue.

## Módulos

| Archivo | Qué hace |
|---|---|
| `generador.py` | Valor de cada señal en un instante. Puro y determinista: depende solo de la semilla, la persona, la señal y el tramo de tiempo, así el historial del seed y el vivo calzan. |
| `motor.py` | `GeneradorBase`: emite con la cadencia de cada fuente (matriz §6.1). Los relojes 4G fechan cada dato unos segundos antes de enviarlo y las fuentes de consumo juntan muestras y las mandan en lote (cada 15–45 min Health Connect, 5–30 min HealthKit): esa es la latencia simulada (D-015). Tras un salto de hora parte desde la hora nueva, sin recuperar atraso. |
| `escenarios.py` | Intérprete de `seed/escenarios/*.yaml`: pasos con desfase en hora virtual (`t: "+90s"`), cada uno un payload o una acción (`silenciar`, `reanudar`, `consentimiento`, `preparar_traslado`). Puede retomar un escenario saltando los pasos ya hechos. |
| `payloads.py` | Formato de cada proveedor (§6.3, todos SUPUESTO). |
| `red.py` | Transporte HTTP y TCP, como los relojes reales. |
| `geo.py` | Metros ↔ lat/lon, geocercas y plano (D-007). |
| `semilla.py` | Lee los YAML de `seed/` y arma los perfiles. |

## Correrlo solo

```bash
make sim                          # desde la raíz: generador base (S01 indefinido) + control en :8100
SIM_ESCENARIO=S02 make sim        # arranca directo con un escenario
```

| Variable | Por defecto |
|---|---|
| `VESTA_API` | `http://127.0.0.1:8000` |
| `VESTA_TCP_HOST`, `VESTA_TCP_PORT` | `127.0.0.1`, `7700` |
| `SIM_PORT` | `8100` |
| `SIM_SEED` | `42` |
| `SIM_SEED_DIR` | `seed/` |

API de control (la usa la API, no la web): `GET /estado`, `POST /reloj`, `POST /escenarios/{id}/ejecutar`,
`POST /escenarios/detener`, `POST /base`.

Para agregar un escenario basta un YAML nuevo en `seed/escenarios/`; para un reloj nuevo, un formato en `payloads.py`
y su adaptador en `apps/api/vesta/adapters/`.
