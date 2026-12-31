# Vesta Care · Web

Next.js 16 (App Router) + React 19 + Tailwind 4 + TanStack Query + zustand, con three.js / React Three Fiber para el
gemelo. Contiene las dos experiencias (ELEAM y Familia), el panel del simulador y los explicadores. No tiene lógica de
negocio crítica: permisos, reglas y filtrado por rol viven en la API.

> Esta versión de Next.js cambia APIs respecto de versiones anteriores. Antes de tocar código de Next, lee la guía en
> `node_modules/next/dist/docs/` (ver `AGENTS.md`). Para cualquier cambio de interfaz, sigue
> `.claude/skills/vesta-ui/` en la raíz.

```bash
pnpm dev            # :3000 (necesita la API en :8000; desde la raíz, `make dev` levanta todo)
pnpm test           # Vitest: formato es-CL, geometría y entorno del gemelo, contraste de tokens
pnpm typecheck      # tsc --noEmit
pnpm lint           # ESLint (incluye reglas del React Compiler)
pnpm e2e            # Playwright: escenarios S01–S11 + accesibilidad (levanta API y web)
pnpm capturas       # capturas 1440/390 de cada ruta → docs/capturas
pnpm capturas:escenarios
pnpm rendimiento    # tiempo por cuadro del gemelo con N residentes
```

## Rutas

| Ruta | Quién | Qué es |
|---|---|---|
| `/` | todos | Entrada a la demo: elegir con quién entrar |
| `/entrar?como=&ir=` | todos | Atajo: entra con un usuario demo y abre una ruta (D-022) |
| `/eleam/[org]/turno` | dirección, cuidadoras | Gemelo 2.5D/3D en vivo, cola de alertas y editor de plano en el panel derecho |
| `/eleam/[org]/residentes` (`/[id]`) | dirección, cuidadoras | Lista y ficha con signos, tendencias y línea de tiempo |
| `/eleam/[org]/dispositivos` | dirección, cuidadoras | Relojes, batería, última señal y qué mide cada fuente |
| `/eleam/[org]/registro` | dirección | Bitácora, traslados y consentimientos en pestañas (D-042) |
| `/eleam/[org]/perfil` | todos | Cuenta, apariencia y plan (D-043) |
| `/familia/[org]/hoy` | familia | Cómo está hoy, dónde está, alertas recientes |
| `/familia/[org]/persona/[id]` | familia | Ficha con tendencias |
| `/familia/[org]/alertas`, `circulo`, `consentimiento`, `ajustes`, `planes`, `trasladar` | familia | Lo demás del modo Familia |
| `/demo/simulador` | demo | Hora virtual, escenarios, payloads crudos y latencias |
| `/explica` (`/[slug]`) | todos | Explicadores interactivos (HTML en `public/explicadores`) |
| `/_sistema` | equipo | Catálogo vivo del sistema de diseño (D-023) |

Las rutas antiguas (`bitacora`, `traslados`, `consentimientos`, `planes`, `plano` en ELEAM) redirigen a su lugar nuevo
y conservan los parámetros.

## Cómo habla con la API

| | Local | En Vercel |
|---|---|---|
| REST | `/api/*` e `/ingest/*` pasan por los rewrites de `next.config.ts` a `API_URL` (`http://127.0.0.1:8000`) | Mismo origen: Vercel manda `/api`, `/ws`, `/sim`, `/ingest` y `/health` al servicio API |
| WebSocket | `ws://<host>:8000` cuando la web corre en `:3000` | `wss://` al mismo origen |

`NEXT_PUBLIC_WS_URL` fuerza otra URL de WebSocket si hace falta.

- `lib/api.ts`: cliente HTTP; la sesión es una cookie `HttpOnly` que pone la API; en `localStorage` solo queda la
  marca `vesta.sesion`. `src/proxy.ts` y `lib/csp.ts` ponen la política de contenido con un nonce por visita (D-067).
- `lib/socket.ts`: un WebSocket por organización con reconexión exponencial. Los códigos 4401/4403/4404 significan
  "sin acceso" y no se reintentan. El código **4000** es la renovación que pide la API antes del límite de la
  plataforma: se reabre al instante sin mostrar "reconectando".
- `lib/vivo.ts`: estado en vivo de la organización (snapshot inicial + mensajes del WebSocket, agrupados por cuadro,
  D-030). Ante `recargar` vuelve a pedir el snapshot.
- `lib/consultas.ts`: historial y fichas con TanStack Query; lo vivo viene del store, no de estas consultas.
- `lib/reloj.ts`: la hora que se muestra es siempre la del reloj virtual de la API, sincronizada cada pocos segundos y
  extrapolada en el cliente.

## Estructura

```
src/
  app/                   rutas (ver arriba)
  components/
    ui/                  primitivas sobre tokens (botón, campo, tarjeta, diálogo, menú, segmentado, interruptor, tooltip)
    vesta/               piezas del producto: alertas, tira de residentes, consentimiento, timeline, tendencias
    gemelo/              gemelo 2.5D/3D: geometría, entorno determinista (pasto, árboles, muebles), texturas
    graficos/            gráficos SVG propios con eje de tiempo real (D-020)
    plano/               editor de plano SVG 2D
    familia/             vistas del modo Familia
    shell/               barra superior ELEAM, shell Familia, notificaciones, tema
  lib/                   API, WebSocket, estado en vivo, reloj, formato es-CL, tema
e2e/                     Playwright: un test por escenario + accesibilidad
scripts/                 capturas, rendimiento, marca y explicadores
```

## Diseño

- **Tokens** en `src/app/globals.css`; sin colores sueltos (las excepciones están en D-025).
- **Temas:** oscuro de vidrio con aurora quieta y claro "vidrio de día" (D-036, D-040). La preferencia se guarda en
  `localStorage` (`vesta-tema`) y un script en `<head>` la aplica antes de pintar.
- **Gemelo:** marcadores instanciados y etiquetas en una capa DOM proyectada (D-018): con 60 residentes se mantiene en
  ~60 cuadros/s en una GPU integrada. three.js va en un chunk diferido.
- **Accesibilidad:** axe AA, teclado, `aria-live` para alertas, áreas táctiles de 44 px en pantallas chicas (D-027).
- **Voz:** español de Chile, tú, frases cortas, sin jerga clínica ni técnica.

El handoff completo está en `docs/DISENO_SISTEMA.md`.
