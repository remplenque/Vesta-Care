# Plan de diseño

Cómo se diseñó Vesta Care: qué skills se usaron y para qué, la marca, la crítica de las pantallas clave con su
antes/después, y las auditorías (accesibilidad, guías de interfaz, rendimiento de React).

## 1. Skills

### Disponibles y usadas

| Skill | Para qué se usó | Resultado |
|---|---|---|
| `design:design-system` | Tokens (color, tipo, espacio, radios, sombras, movimiento) y componentes con variantes y estados | `app/globals.css`, `components/ui`, `components/vesta`, catálogo `/_sistema` |
| `design:ux-copy` | Voz es-CL en botones, vacíos, alertas, consentimiento y errores | Glosario de voz en `DISENO_SISTEMA.md` §Voz; pase final de errores (§6) |
| `design:accessibility-review` | Auditoría WCAG 2.1 AA de todas las pantallas | §5; `e2e/accesibilidad.spec.ts` la deja automatizada |
| `design:design-critique` | Crítica de turno, hoy y consentimiento | §4, con antes/después |
| `design:design-handoff` | Specs de componentes | `DISENO_SISTEMA.md` |
| `dataviz` | Tendencias (FC, SpO2, pasos, sueño), sparklines, tiles | Paleta validada con su script; `TrendChart`, `Sparkline`, `MetricTile` (D-020) |
| `canvas-design` | Filosofía visual y piezas de marca | `docs/marca/FILOSOFIA_VISUAL.md` ("Brasa Quieta"), imagen OG |
| `anthropic-skills:skill-creator` | Skill de proyecto con las reglas del sistema | `.claude/skills/vesta-ui/SKILL.md` |
| `web-design-guidelines` | Revisión contra las Web Interface Guidelines de Vercel | §6 |
| `vercel:react-best-practices` | Bundle, re-renders y patrones de React 19 | §7 |
| `anatomy` | Explicador "Cómo funciona Vesta": mesa de clasificación isométrica | `/explica/como-funciona` |
| `seecode` | Diagramas de arquitectura, secuencia, estados y datos | `/explica/arquitectura`, `/explica/ciclo-alerta` |
| `tinycharts` | Statechart del ciclo de una alerta | Borrador interno (`docs/borradores/tinycharts`); licencia no comercial (D-033) |
| `teardown` | Acelerómetro y detección de caídas (R02) | `/explica/deteccion-caidas` |
| `machine` | Reloj SOS 4G despiezado, batería vs. frecuencia de reporte | `/explica/reloj-4g` |
| `anima` | Fotopletismografía: cómo el reloj lee el pulso | `/explica/pulso-optico` |
| `factory` | Dotación del turno noche como línea con simulación de eventos discretos | `/explica/dotacion-turno` |
| MCP `context7` | Verificar APIs actuales (Next 16, R3F 9, drei 10, Tailwind 4, radix-ui, Vitest 5) antes de usarlas | — |

### No disponibles en el entorno

| Skill | Cómo se cubrió |
|---|---|
| `frontend-design` | La dirección de arte del prompt (§1) como guía + crítica con `design:design-critique` |
| `theme-factory` | Tema escrito a mano desde la paleta del prompt §2, validado con `dataviz` (gráficos) y una prueba de contraste en Vitest |
| `webapp-testing` | Playwright directo: e2e por escenario, axe, capturas (`pnpm capturas`, `pnpm capturas:escenarios`) |

No se usaron skills de marca de terceros.

## 2. Orden de trabajo

Tokens → componentes base → shells (ELEAM con barra superior desde D-041, Familia con pestañas) → pantallas ELEAM → pantallas
Familia → gemelo 2.5D/3D → panel del simulador → explicadores → QA visual y a11y → skill `vesta-ui`.

## 3. Marca

**Nombre:** Vesta Care. Vesta es la diosa romana del hogar y su fuego.

### Rediseño "Vidrio de bosque" (diciembre 2026)

La primera versión (tema claro, acento lavanda, isotipo "Hogar encendido") se parecía demasiado a las fichas clínicas
del rubro, como FichaEleam: blanco, tablas, un acento frío. Se rehízo la superficie entera con tres ideas:

1. **Retomar la marca de `main`** (`design/Dirección recomendada`): el símbolo "casa que conversa" (una casa-burbuja
   con ojos, mejillas y boca), el logotipo en Atkinson Hyperlegible 800 y "Care" en el color de acento (D-037).
2. **Vidrio líquido sobre bosque nocturno:** fondo verde casi negro, aurora quieta (esmeralda, turquesa, musgo),
   paneles translúcidos con un filo de luz y un reflejo que sigue al puntero; desenfoque solo en lo que flota (D-036,
   D-039).
3. **Oscuro + brillante para los detalles:** el lima `#BDF26B` marca la acción, la selección, el foco y la marca; los
   estados de salud tienen su propia familia (jade, ámbar, coral, cielo) y nunca se confunden con el acento.

| | FichaEleam y similares | Vesta |
|---|---|---|
| Superficie | Blanca, plana, de formulario | Vidrio translúcido sobre aurora, oscuro |
| Lo central | La ficha y la tabla | El gemelo del edificio y la cola de alertas |
| Movimiento | Ninguno | Entradas con resorte, transición de página, reflejo al puntero; en reposo solo se mueve lo urgente |
| Alerta urgente | Una fila roja | Tarjeta con halo coral + la habitación entera se entibia (D-038) |
| Personalidad | Institucional | Un símbolo con cara que parpadea mientras carga |

- **Símbolo:** `Isotipo` en `components/marca/marca.tsx` (`CASA_D`, `BOCA_D`). Cuerpo `--marca-cuerpo` (lima), trazo
  `--marca-tinta`. Con `vivo`, los ojos parpadean (solo si no hay `prefers-reduced-motion`).
- **Logotipo:** "Vesta" en `--text` + "Care" en `--accent-500`, Atkinson Hyperlegible Next 800, tracking −0,03 em,
  `translate="no"`.
- **Ícono de app:** `IconoApp`, el símbolo sobre un cuadrado redondeado `--marca-fondo` con halo `--marca-halo`.
- **Favicon y PNG:** `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png` (180), `icon-512.png`, `og.png`.
  Generados por `pnpm marca` desde `/marca/icono` y `/marca/og`.

### Primera versión (archivada)

Tres exploraciones de isotipo en trazo (anillo de pulso, hogar encendido, casa-reloj); se eligió "Hogar encendido"
con Plus Jakarta Sans y acento lavanda. Quedó reemplazada por el rediseño de arriba; las capturas de esa etapa están
en la historia de git.

## 4. Crítica (`design:design-critique`)

Contexto: la cuidadora de turno noche en la pantalla de la estación; la familia en el teléfono. Objetivo: una alerta
crítica evidente en 1 segundo, calma cuando no pasa nada, consentimiento sin letra chica.

### Turno

| Antes | Después |
|---|---|
| ![turno 390 antes](capturas/antes/turno-390.png) | ![turno 390 después](capturas/turno-390.png) |

| Hallazgo | Severidad | Cambio |
|---|---|---|
| En el teléfono el gemelo ocupaba la primera pantalla y la cola de alertas quedaba bajo el pliegue: la alerta crítica no se veía sin hacer scroll. | 🔴 | En pantallas `< lg` la cola va primero (`max-lg:order-first`) y el turno deja de tener alto fijo: la página fluye. |
| La altura fija de escritorio (`100dvh`) cortaba el contenido en pantallas bajas. | 🟡 | Alto fijo solo desde `lg`, con mínimo de 640 px. |
| Filtros de la cola y píldora de urgencias de 32 px en teléfono. | 🟡 | 44 px en `max-sm` (D-027). |

Lo que funciona: la crítica destaca porque todo lo demás está en silencio; el gemelo no compite (pasteles apagados,
un solo pulso rojo); la tira de residentes da acceso por teclado y lector a todos.

### Familia · Hoy

| Antes | Después |
|---|---|
| ![hoy 390 antes](capturas/antes/familia-hoy-390.png) | ![hoy 390 después](capturas/familia-hoy-390.png) |

| Hallazgo | Severidad | Cambio |
|---|---|---|
| El aviso de datos en lote decía la antigüedad en minutos crudos ("Los datos llegan en lote desde el teléfono: lo último es de hace 754 min"). Hay que hacer la cuenta para entenderlo. | 🟡 | "El teléfono envía los datos en lote: la última medición es de hace 12 h 34 min." La API escribe la duración como se diría (`_duracion`: min, h y min, días). |
| Métricas sin dato mostraban la unidad sola ("— %"). | 🟢 | Sin valor no se muestra la unidad. |

Lo que funciona: el saludo con el nombre y una frase de estado ("Hay algo que necesita tu atención") resuelve la
pregunta de la familia antes que cualquier número; las acciones de una alerta van en orden de urgencia
(Llamar → Ver ubicación → Ya la contacté).

### Familia · Consentimiento

| Antes | Después |
|---|---|
| ![consentimiento 390 antes](capturas/antes/familia-consentimiento-390.png) | ![consentimiento 390 después](capturas/familia-consentimiento-390.png) |

| Hallazgo | Severidad | Cambio |
|---|---|---|
| "Revocar todo" estaba en la cabecera, al lado del título: la acción más destructiva era lo primero que se veía. | 🔴 | Va al final, en su propia fila: "¿Prefieres dejar de compartir todo de una vez?" + botón `danger-soft`. Sigue pidiendo confirmación. |
| En el teléfono no se veía en qué paso del asistente estaba la persona. | 🟡 | La etiqueta del paso actual se muestra también en móvil, sin cortes. |

Lo que funciona: cada alcance explica qué es, para qué y con un ejemplo; la auditoría muestra quién cambió qué.

## 5. Accesibilidad (`design:accessibility-review`) — WCAG 2.1 AA

**Resultado: 0 problemas AA abiertos.** Automatizado en `e2e/accesibilidad.spec.ts` (axe-core en 7 pantallas, teclado,
aria-live y áreas táctiles) y en `src/app/tokens.test.ts` (contraste de tokens).

| # | Problema encontrado | Criterio | Severidad | Arreglo |
|---|---|---|---|---|
| 1 | `--text-subtle` #8a8f98 sobre `--surface-2`: 3,3:1 | 1.4.3 | 🔴 | #696e78 (≥ 4,5:1); prueba de tokens (D-026) |
| 2 | Tira de residentes: el nombre accesible ("Jorge Araya, H1") no contenía el texto visible completo | 2.5.3 | 🟡 | Apellidos y estado como texto `sr-only` dentro del botón; avatar `aria-hidden` |
| 3 | Gemelo: botones (pines) dentro de un contenedor con rol interactivo | 4.1.2 | 🟡 | Raíz `role="group"` con `aria-roledescription="plano"` |
| 4 | Al cerrar "Resolver" con Escape el foco caía en `<body>` | 2.4.3 | 🔴 | `DialogContent` devuelve el foco al elemento de origen (D-028) |
| 5 | Controles de 32–36 px en teléfono | 2.5.5 (AAA, exigido por el prompt) | 🟡 | 44 px en `max-sm` (D-027); Familia, botones primarios de 52 px |
| 6 | Avatar de alerta reconocida al 60 % de opacidad (iniciales bajo AA) | 1.4.3 | 🟡 | Sin opacidad; el anillo neutro marca el estado |
| 7 | `autoFocus` en la nota abría el teclado y tapaba el diálogo en teléfono | 3.2.1 | 🟢 | Solo con puntero fino (D-029) |

### Teclado

| Elemento | Tab | Enter/Espacio | Escape | Flechas |
|---|---|---|---|---|
| Saltar al contenido | 1.º en la página | Lleva a `<main>` | — | — |
| Cola de alertas | Cada tarjeta y sus botones Reconocer / Resolver | Abre la persona / ejecuta | — | — |
| Diálogo Resolver | Foco atrapado: tipo de resolución → nota → Cancelar → Resolver | Envía; sin nota muestra error `role="alert"` | Cierra y vuelve a "Resolver" | Cambian el tipo (grupo de radios) |
| Tira de residentes | Cada residente | Abre su panel en el gemelo | Cierra el panel | — |
| Gemelo | Pines y controles de vista | Selecciona | — | Rotar/acercar (también con botones) |

### Lector de pantalla

| Elemento | Se anuncia como |
|---|---|
| Nueva alerta crítica | `aria-live="assertive"`: "Posible caída: Sergio Lillo" |
| Contador de la cola | `aria-live="polite"` |
| Residente en la tira | "Jorge Araya Muñoz, H1, Bien" |
| Estado | Nunca solo color: ícono + texto en `StatusBadge` |

## 6. Guías de interfaz (`web-design-guidelines`) y pase de copy (`design:ux-copy`)

Revisados: `alertas.tsx`, `turno.tsx`, `persona-familia.tsx`, `consentimiento-editor.tsx`, `button.tsx`, `dialog.tsx`,
`layout.tsx`, `lib/api.ts` y los mensajes de error de la API.

| Hallazgo | Arreglo |
|---|---|
| Sin `touch-action: manipulation` (espera del doble toque) | Base CSS para `a, button, input, select, textarea, label` |
| Títulos con viudas | `text-wrap: balance` en `h1–h3` |
| Marca traducible por el navegador | `translate="no"` en el logotipo |
| Campos del representante con `autocomplete="name"` (el gestor de contraseñas ofrecía los datos de quien escribe) | `name` propio y `autocomplete="off"` |
| Placeholder de la nota sin "…" | "Ej.: estaba sentado en el suelo, sin golpes; se avisó a enfermería…" |
| Panel lateral sin `overscroll-behavior` | `overscroll-contain` |
| "94 %" y "0,7 s" partidos en dos líneas en el chip del reloj | Espacio duro + `whitespace-nowrap` |
| La línea de tiempo de Familia decía "En En casa" | `enZona()` arma la frase completa ("En Habitación 4", "En casa", "Fuera de la residencia"), con prueba en Vitest |
| `Segmented` (tendencias) y enlaces "volver" de 32–40 px en teléfono | 44 px en `max-sm`; la ficha de Familia entró a la prueba táctil |
| Sin red, `fetch` mostraba "Failed to fetch" (inglés) | "No pudimos conectarnos con Vesta. Revisa tu conexión e inténtalo de nuevo." |
| Errores de validación de FastAPI en inglés y "Error 500" como fallback | Mensajes genéricos en es-CL por tipo (`mensajeDeError`) |
| Errores 404/409 que decían qué pasó pero no qué hacer ("Alerta no encontrada", "Ya hay un traslado pendiente") | Reescritos: "Esta alerta ya no está. Puede que otra persona la haya resuelto.", "Ya hay una solicitud de traslado en curso. Espera la respuesta de la residencia." |

Ya cumplían: sin `transition: all`, todo `outline-none` con reemplazo `focus-visible`, fechas y números con `Intl`
es-CL, skip link, `aria-live` en la cola, sin `user-scalable=no`.

## 7. Rendimiento de React (`vercel:react-best-practices`)

| Regla | Estado |
|---|---|
| `bundle-dynamic-imports` | three.js + R3F solo en un chunk diferido (`next/dynamic`, `ssr: false`). JS inicial por ruta: 214–261 KB sin comprimir. |
| `bundle-barrel-imports` | `lucide-react` optimizado por defecto; `radix-ui` agregado a `optimizePackageImports`. |
| `rerender-transitions` / mensajes en ráfaga | Mensajes del WebSocket aplicados una vez por cuadro (D-030). |
| `rerender-derived-state-no-effect` | El editor de consentimiento ajusta su estado durante el render, no en un efecto. |
| `client-event-listeners` | `prefers-reduced-motion` y valores de tokens con `useSyncExternalStore`. |
| `rerender-use-ref-transient-values` | Registro del gemelo en un ref; proyección DOM sin renders (D-018). |
| `rerender-memo` | `Zonas` y `Muros` memorizados; marcadores instanciados. |

Las reglas del React Compiler de ESLint (`react-hooks/refs`, `immutability`, `set-state-in-effect`, `use-memo`) quedaron
en cero.
