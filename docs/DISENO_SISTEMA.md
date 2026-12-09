# Sistema de diseño · Vesta Care

Handoff del sistema. La fuente de verdad de los valores es `apps/web/src/app/globals.css`; el catálogo vivo de todos
los componentes y estados está en **`/_sistema`**. Si este documento y el código no coinciden, manda el código: corrige
el documento.

**En una frase:** sobrio pero moderno, suave pero llamativo. Base blanca y luminosa, un solo acento lavanda, y una
alerta crítica que destaca porque todo lo demás está en silencio.

---

## 1. Tokens

Se usan siempre por nombre (`bg-surface`, `text-muted`, `var(--crit-dot)`), nunca por valor. Tailwind los expone con
`@theme inline`; `cn()` conoce la escala tipográfica y las sombras (D-019).

### Color · base y texto

| Token | Valor | Uso |
|---|---|---|
| `--bg` | #FFFFFF | Tarjetas, diálogos, barra superior |
| `--surface` | #FAFAF8 | Fondo de la app |
| `--surface-2` | #F3F2EF | Hover de controles neutros, celdas, pistas de segmented |
| `--border` | #E7E5E0 | Bordes de tarjeta y separadores |
| `--border-strong` | #D6D3CC | Bordes de inputs y botón secundario; punto "sin datos" |
| `--text` | #1F2328 | Texto principal |
| `--text-muted` (`text-muted`) | #5F6672 | Texto secundario, unidades, metadatos |
| `--text-subtle` (`text-subtle`) | #696E78 | Notas al pie, ayudas. ≥ 4,5:1 sobre `--surface-2` |

### Color · acento (lavanda humo)

| Token | Valor | Uso |
|---|---|---|
| `--accent-50` | #F6F4FB | Fondo de selección, `--info-bg` |
| `--accent-100` | #EEEBF6 | Avatar sin estado, chips activos |
| `--accent-200` | #DCD6EC | Anillo de foco (`--shadow-focus`) |
| `--accent-300` | #B9B0D6 | Bordes de selección |
| `--accent-500` | #7C6FAE | Íconos de marca, línea de tendencias, punto en vivo |
| `--accent-600` | #6A5D9C | Botón primario, isotipo |
| `--accent-700` | #574B85 | Hover del primario, enlaces, `--info` |

El acento aparece poco: acción primaria, selección, foco y marca. **Nunca** para estados de salud.

### Color · estados

Cada estado tiene tres tonos: texto (`fg`), fondo (`bg`) y punto/borde (`dot`). El texto sobre su fondo cumple AA
(lo vigila `src/app/tokens.test.ts`).

| Estado | Texto | Fondo | Punto | Ícono (lucide) | Texto visible |
|---|---|---|---|---|---|
| `ok` | `--ok` #4A6B5B | `--ok-bg` #EAF1ED | `--ok-dot` #7FA393 | `Check` | Bien |
| `atencion` | `--warn` #8A5A17 | `--warn-bg` #FBF1E2 | `--warn-dot` #D9A35B | `CircleAlert` | Atención |
| `critica` | `--crit` #9E4744 | `--crit-bg` #FBEAE9 | `--crit-dot` #D46A6A | `TriangleAlert` | Urgente |
| `sin_datos` | `--nodata` #5F6672 | `--nodata-bg` #F1F1EF | `--border-strong` | `CircleSlash2` | Sin datos |
| `sin_monitoreo` | `--nodata` | `--nodata-bg` | `--nodata` | `Lock` | Sin monitoreo |
| `info` (severidad) | `--info` (= accent-700) | `--info-bg` (= accent-50) | — | `CircleAlert` | Aviso |

**El estado nunca depende solo del color:** siempre ícono + texto (`StatusBadge`) o texto `sr-only`.

### Color · gemelo

| Token | Uso |
|---|---|
| `--zona-habitacion` #F4F2F8, `--zona-comun` #F2F5F3, `--zona-enfermeria` #F7F3EE, `--zona-pasillo` #FAFAF8, `--zona-patio` #E9EFE6, `--zona-hall` #F6F5F2 | Piso de cada tipo de zona (pasteles casi blancos) |
| `--gemelo-muro`, `--gemelo-base`, `--gemelo-arbol` | Muros, losa base y árboles |
| `--gemelo-muro-izq/-der`, `--gemelo-base-izq/-der/-junta`, `--gemelo-losa*`, `--gemelo-arbol-*` | Caras en sombra de la maqueta de marca (OG, ícono) |

Con una alerta, el piso de la zona pasa a `--crit-bg` o `--warn-bg` y aparece un anillo `--crit-dot` / `--warn-dot`.

### Tipografía

Inter (texto) y Plus Jakarta Sans (títulos, `font-display`). Cifras tabulares (`tnum`) en columnas y comparaciones;
proporcionales en una métrica suelta.

| Token | Tamaño / alto de línea | Fuente y peso | Uso |
|---|---|---|---|
| `text-display` | 36 / 44 | Jakarta 700 | Saludo de Familia, portada |
| `text-h1` | 28 / 36 | Jakarta 700 | Título de página |
| `text-h2` | 22 / 30 | Jakarta 600 | Sección |
| `text-h3` | 18 / 26 | Jakarta 600 | Tarjeta, nombre en panel |
| `text-body` | 16 / 24 | Inter 400 | Texto corrido (mínimo en Familia) |
| `text-small` | 14 / 20 | Inter 400–500 | Controles, filas de lista |
| `text-caption` | 13 / 18 | Inter 500 | Metadatos, ejes, chips |
| `text-metric` | 32 / 36 | Inter 600 | Valor de un `MetricTile` (40/44 en la variante `grande` de Familia) |

Títulos con `letter-spacing: -0.01em`, `word-spacing: 0.08em` (D-021) y `text-wrap: balance`.

### Forma, profundidad y movimiento

| Token | Valor | Uso |
|---|---|---|
| `--radius-sm` | 8 px | Chips, inputs pequeños |
| `--radius` (`rounded-md`) | 12 px | Botones, inputs, celdas |
| `--radius-lg` | 16 px | Tarjetas |
| `--radius-xl` | 24 px | Paneles grandes, tarjeta de alerta de Familia |
| `--shadow-1` | 0 1 2 / 4 % + 0 1 1 / 3 % | Reposo de tarjetas y botones |
| `--shadow-2` | 0 4 16 / 6 % + 0 1 3 / 4 % | Hover, diálogos, popovers |
| `--shadow-focus` | anillo 3 px `--accent-200` | **Todo** foco visible (`focus-visible:shadow-focus`) |
| `--ease` | cubic-bezier(0.2, 0.8, 0.2, 1) | Toda transición |
| `--dur-fast` / `--dur` / `--dur-slow` | 120 / 200 / 320 ms | Hover / estado / entrada de paneles |
| `animate-respira` | 2,4 s, infinito | Punto "en vivo" |
| `animate-pulso` | 1,6 s, infinito | Anillo de una alerta crítica (avatar y gemelo) |
| `animate-entra` | 320 ms | Aparición de tarjetas y paneles (4 px hacia arriba + opacidad) |

**`prefers-reduced-motion: reduce`:** sin pulsos ni respiración (la crítica queda con borde fijo), la cámara del gemelo
salta sin animar y el gemelo renderiza a demanda.

### Espaciado y layout

Escala de Tailwind (4 px). Ritmo: 4–8 dentro de un control, 12–16 dentro de una tarjeta, 16–24 entre tarjetas,
32+ entre secciones.

| Breakpoint | ELEAM | Familia |
|---|---|---|
| `< sm` (< 640) | Barra lateral como menú; cola de alertas **antes** del gemelo; controles a 44 px | Pestañas fijas abajo; una columna |
| `sm`–`lg` | Igual que móvil con más aire | Una columna centrada (máx. 960) |
| `≥ lg` (1024) | Barra lateral fija 240 px (72 px colapsada); turno a alto completo: gemelo 65 % + cola 35 % (mín. 320 px) + tira de residentes | Una columna centrada (máx. 960) |

---

## 2. Componentes

Todos en `apps/web/src/components`. Variantes y estados visibles en `/_sistema`.

### Base (`components/ui`)

| Componente | Variantes / props | Estados | Notas |
|---|---|---|---|
| `Button` | `variant`: primary · secondary · ghost · danger-soft · link. `size`: sm (36, 44 en `max-sm`) · md (44) · lg (52) · icon (44) · icon-sm (36, 44 en `max-sm`). `loading`, `asChild` | default, hover, active, focus (anillo), disabled (40 %), loading (spinner, `aria-busy`, deshabilitado) | Un solo `primary` por vista. Familia usa `lg` para la acción principal. Ícono solo → `aria-label` |
| `Input`, `Textarea`, `Select` | — | default, hover (`border-strong`), focus (anillo), `aria-invalid` (borde `--crit`), disabled | Siempre dentro de `Campo` |
| `Campo` | `etiqueta`, `ayuda`, `error` | — | Render prop que entrega `id`, `aria-describedby` y `aria-invalid` al control |
| `Dialog` / `DialogContent` | `titulo`, `descripcion`, `lateral` (panel derecho, `max-w-md`) | abierto, cerrando | Foco atrapado; Escape cierra; devuelve el foco al origen (D-028) |
| `Segmented` | `opciones {valor, texto, titulo}`, `etiqueta`, `tamano` sm · md | seleccionado (fondo `bg`, texto `accent-700`, `shadow-1`), hover, focus | `ToggleGroup` de Radix: un solo valor, flechas para moverse, `aria-label` obligatorio |
| `Switch` | — | on, off, focus, disabled | Siempre con etiqueta visible |
| `Tip` | `texto`, `lado` | — | Aparece a los 300 ms; nunca guarda información que no esté en otro lado |
| `Card`, `CardHeader`, `CardTitle`, `CardBody`, `Chip`, `Kbd`, `Separador` | — | — | `Card`: `bg-bg`, `border`, `rounded-lg`, `shadow-1` |

### Vesta (`components/vesta`)

| Componente | Props clave | Estados / comportamiento |
|---|---|---|
| `StatusBadge` | `estado`, `tamano` | Los 5 estados de la tabla de color; ícono + texto siempre |
| `SeveridadBadge` | `severidad` | Urgente (crítica), Atención, Aviso (info) |
| `PersonaAvatar` | `iniciales`, `estado`, `tamano` sm 32 · md 40 · lg 56 · xl 80 | Anillo del color del estado; crítica = anillo con `animate-pulso`; `sin_monitoreo` = candado |
| `AlertCard` / `AlertQueue` (`alertas.tsx`) | alerta, `onResolver`, filtros | Orden: severidad → antigüedad. Crítica sin reconocer: fondo `--crit-bg` 40 % + barra roja. Reconocida: barra atenuada y anillo neutro. Filtros Todas / Urgente / Atención con conteo |
| `ResolveDialog` | alerta | Tipo de resolución (radios) + nota obligatoria (máx. 500); error inline `role="alert"`; foco a la nota solo con puntero fino (D-029) |
| `ResidentStrip` | personas, `seleccionada` | Botón por residente: avatar + nombre + habitación; nombre completo y estado en `sr-only`. Camino accesible al gemelo |
| `MetricTile` | `etiqueta`, `icono`, `valor`, `unidad`, `serie`, `ts`, `noDisponible`, `grande` | Con dato + sparkline + "hace X min"; sin dato "—" sin unidad; no disponible en este reloj: explica por qué |
| `DeviceChip` | persona | Fuente · batería · latencia (o "En lote"); se expande a la matriz de capacidades |
| `SyncIndicator`, `EnVivo` | persona / estado | "En vivo" con punto que respira; "Sincronizado hace X min" para fuentes de consumo; "Reconectando…" |
| `TrendPanel` → `TrendChart` | métrica, rango 24 h · 7 d · 30 d | Línea 2 px `accent-500`, banda mín–máx 10 %, banda de umbral gris, puntos fuera de rango en color de estado con anillo de superficie, crosshair + tooltip (también con teclado), vista de tabla |
| `Sparkline` | valores | 88 × 28 (110 en `grande`), último punto marcado |
| `Timeline` | eventos | Ícono por tipo, hora, "hace X", fuente; los eventos de alerta en `--crit` |
| `ConsentToggleRow`, `ConsentBanner` | alcance | Título, explicación y ejemplo por alcance |
| `ConsentimientoEditor` | persona | Asistente de 3 pasos; "Revocar todo" al final, con confirmación; auditoría opcional |
| `EmptyState` + `IlustracionCalma` | `titulo`, `descripcion`, acción | Lo que es + por qué está vacío + cómo empezar |
| `PlanCard`, `PlanesVista` | plan | Plan actual marcado; límites en lenguaje simple |
| `Avisos` | — | Toasts abajo; `aria-live="polite"`; tonos ok · info · error |

### Gemelo (`components/gemelo`)

| Modo | Plan | Cámara | Interacción |
|---|---|---|---|
| **2.5D** | ELEAM Base | Ortográfica isométrica fija (azimut 45°, polar 0,96 rad); zoom 0,8×–3,2× | Arrastrar para mover, rueda para acercar |
| **3D** | ELEAM Pro | Perspectiva orbital (FOV 35°), nunca bajo el piso; selector de piso | Arrastrar para girar, rueda para acercar |

- **Marcadores:** pines instanciados (`<Instances>`) con avatar DOM proyectado encima (D-018). Agrupados en grilla
  por zona sin taparse (≥ 1,2 m entre centros).
- **Alertas:** piso de la zona en `--crit-bg`/`--warn-bg` + anillo pulsante en `--crit-dot`. Con una crítica el canvas
  renderiza siempre; sin críticas, a demanda.
- **Seleccionar** un residente lleva la cámara a su zona y abre su panel.
- **Privacidad:** quien revocó la ubicación no aparece en el plano; su panel dice "Ubicación no autorizada por la persona."
- **Rendimiento:** 16,7 ms por cuadro con 60 residentes en una GPU integrada (ver `PROGRESO.md`).

### Shells (`components/shell`)

- **ELEAM:** barra lateral (residencia, plan, navegación con conteo de urgentes, usuario) + barra superior (en vivo,
  hora virtual, píldora "N urgente" que lleva a la cola, campana).
- **Familia:** barra superior con logotipo y campana; pestañas Hoy · Alertas · Círculo · Ajustes, fijas abajo.

---

## 3. Voz (es-CL)

- **Tú**, frases cortas, verbos al principio de los botones ("Resolver alerta", "Llamar a Elena", "Enviar solicitud").
- A las personas mayores se las nombra con nombre y apellido. Nunca "abuelito", "paciente" ni "usuario".
- Sin jerga clínica ni técnica: "pulso" (no FC), "oxígeno" (no SpO2), "el reloj no envía datos" (no "timeout").
- Las observaciones no son diagnósticos; lo dice el pie de las tarjetas de insights.
- **Errores:** qué pasó + qué hacer. "No pudimos conectarnos con Vesta. Revisa tu conexión e inténtalo de nuevo."
- **Vacíos:** qué es + por qué está vacío + cómo empezar. "Todo en calma por ahora · 10 residentes con señal".
- **Confirmaciones destructivas:** la pregunta nombra la acción y el botón la repite. "¿Revocar todo el consentimiento?"
  → "Revocar todo" / "Cancelar".
- **Horas:** 24 h, "a las 10:42", "desde las 10:42"; números con punto de miles y coma decimal (2.488 · 0,7 s).

| Concepto | Se dice | No se dice |
|---|---|---|
| Estado crítico | Urgente | Crítico, emergencia, rojo |
| Reconocer una alerta | Reconocer ("ya lo vi, voy") | Aceptar, ack |
| Cerrar una alerta | Resolver | Cerrar, descartar |
| Datos que llegan atrasados | Sincronizado hace X min / en lote | Latencia, delay |
| Conexión con la familia | Conexión Familia | Suscripción B2B2C |

---

## 4. Do / Don't

| ✅ Hacer | ❌ No hacer |
|---|---|
| Usar tokens por nombre (`bg-crit-bg`, `var(--accent-600)`) | Escribir un hex en un componente |
| Un `primary` por vista; lo demás `secondary` o `ghost` | Dos botones lavanda compitiendo |
| Estado = ícono + texto (+ color) | Un punto de color como única señal |
| Dejar que la crítica sea lo único que se mueve | Animar lo que no es urgente |
| `focus-visible:shadow-focus` en todo lo interactivo | `outline-none` sin reemplazo |
| 44 px táctiles en teléfono; 52 px la acción principal de Familia | Botones de 32 px en móvil |
| Mostrar los huecos de datos como huecos | Interpolar o inventar valores |
| `num()`, `hora()`, `hace()` de `lib/formato.ts` | `toFixed`, fechas armadas a mano |
| Filtrar por rol en el servidor | Ocultar datos sensibles solo con CSS |
| Acciones destructivas al final y con confirmación | "Revocar" al lado del título |

---

## 5. Capturas

Todas en `docs/capturas/` (`make capturas`). Escritorio a 1440 × 900, teléfono a 390 de ancho (página completa).

| Pantalla | Escritorio | Teléfono |
|---|---|---|
| Turno (S02 en curso) | ![](capturas/turno-1440.png) | ![](capturas/turno-390.png) |
| Ficha de residente | ![](capturas/residente-ficha-1440.png) | ![](capturas/residente-ficha-390.png) |
| Familia · Hoy | ![](capturas/familia-hoy-1440.png) | ![](capturas/familia-hoy-390.png) |
| Familia · Consentimiento | ![](capturas/familia-consentimiento-1440.png) | ![](capturas/familia-consentimiento-390.png) |
| Catálogo `/_sistema` | ![](capturas/sistema-1440.png) | ![](capturas/sistema-390.png) |

Resto de rutas: `inicio`, `entrar`, `residentes`, `plano`, `dispositivos`, `consentimientos`, `bitacora`, `traslados`,
`planes`, `familia-vinculada`, `familia-persona`, `familia-alertas`, `familia-circulo`, `familia-ajustes`,
`familia-trasladar`, `familia-planes`, `explica`, `explica-ficha`, `simulador` (cada una `-1440.png` y `-390.png`).

### Escenarios en su momento clave

| Escenario | Momento | Captura |
|---|---|---|
| S01 · día normal | Una hora virtual después: el turno en calma | ![](capturas/escenario-S01-turno-1440.png) |
| S02 · caída nocturna | La caída de Sergio recién llegó | ![](capturas/escenario-S02-turno-1440.png) · ![](capturas/escenario-S02-familia-390.png) |
| S06 · consentimiento revocado | Eduardo seleccionado: ubicación no autorizada | ![](capturas/escenario-S06-turno-1440.png) |
| S07 · datos en lote | "Sincronizado hace…" y sueño corto de Rosa | ![](capturas/escenario-S07-familia-hoy-390.png) |
| S09 · SOS en casa | Patricia ve "Necesita ayuda" con Llamar y Ver ubicación | ![](capturas/escenario-S09-familia-hoy-390.png) |
| S11 · beacons | Gladys en el comedor, en el gemelo 3D de Santa Clara | ![](capturas/escenario-S11-turno-1440.png) |
