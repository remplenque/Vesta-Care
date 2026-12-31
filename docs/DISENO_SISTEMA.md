# Sistema de diseño · Vesta Care

Handoff del sistema. La fuente de verdad de los valores es `apps/web/src/app/globals.css`; el catálogo vivo de todos
los componentes y estados está en **`/_sistema`**. Si este documento y el código no coinciden, manda el código: corrige
el documento.

**En una frase:** vidrio de bosque. Un fondo verde casi negro con una aurora quieta, paneles de vidrio translúcido
con un filo de luz, y lima brillante solo para lo que se toca. La alerta crítica destaca porque todo lo demás está en
calma, y cuando hay una urgente la habitación entera se entibia.

**Dos temas.** El oscuro ("vidrio de bosque") es el original. El claro ("vidrio de día") es el mismo sistema sobre
blanco: paneles de vidrio blanco, texto verde casi negro y verde bosque (`#1F7A4D`) como acento, porque la lima no se
lee sobre blanco; la casa del logotipo sigue lima. Sigue la preferencia del sistema hasta que la persona elige uno en el
menú del perfil o con el botón sol/luna (D-040).

**Por qué así.** Las apps clínicas del rubro (FichaEleam y similares) son claras, blancas y de tabla. Vesta es la
pantalla que queda encendida toda la noche en la estación de enfermería y en el teléfono de la familia: oscura para no
encandilar, viva para que se note que está conectada, y con una sola voz de color (lima) que nunca se confunde con un
estado de salud (D-036, D-037).

---

## 1. Tokens

Se usan siempre por nombre (`bg-bg`, `text-muted`, `var(--crit-dot)`), nunca por valor. Tailwind los expone con
`@theme inline`; `cn()` conoce la escala tipográfica y las sombras (D-019). Las superficies son **rgba** (se ven a
través); lo que lee three.js es **hex opaco** (`--gemelo-*`, `--zona-*`), porque `Color()` no entiende rgba.

### Color · fondo y aurora

| Token | Valor | Uso |
|---|---|---|
| `--fondo-0` (`bg-fondo`) | #03100B | Fondo del documento; anillo interior del foco; texto sobre puntos de estado |
| `--fondo-1` | #020A07 | Base del degradado del fondo; terminal del simulador |
| `--aurora-1…4` | esmeralda .26, turquesa .20, musgo-lima .12, bosque .16 | Manchas fijas de `body::before` (con grano SVG). **Quietas**: no se animan (D-036) |
| `--aurora-alerta` | rgba(255,94,87,.16) | `body::after`; visible solo con `html[data-ambiente="alerta"]` (D-038) |

### Color · vidrio

| Token | Valor | Uso |
|---|---|---|
| `--bg` (`bg-bg`) | rgba(20,48,39,.66) | Panel / tarjeta (`.vidrio`) |
| `--vidrio-flotante` | rgba(16,40,32,.74) | Vidrio fino: cápsulas de la barra y dock, con desenfoque |
| `--vidrio-grueso` | rgba(16,40,32,.93) | Vidrio grueso: diálogos, menús, popovers, avisos y el panel sobre el gemelo |
| `--canto` | sombras interiores | Luz en el canto de lo que flota (`.capsula`, `.flota`) |
| `--surface` | blanco .035 | Pozo sutil dentro de un panel |
| `--surface-2` | blanco .06 | Hover de controles neutros, celdas |
| `--campo` (`bg-campo`) | negro .28 | Fondo de inputs y pistas de segmented: se lee hundido |
| `--velo` (`bg-velo`) | rgba(1,8,6,.62) | Detrás de diálogos y del menú móvil |
| `--banda` | menta .09 | Rango esperado en gráficos |
| `--border` / `--border-strong` | menta .11 / .24 | Bordes de tarjeta / de inputs, flotantes y botón secundario |
| `--brillo` | menta .075 | Reflejo especular que sigue al puntero (`useBrillo`, `--mx`/`--my`) |
| `--filo` | degradado 150° blanco .22 → 0 → lima .16 | Filo de luz de 1 px en `::after` de `.vidrio` |

### Color · texto

| Token | Valor | Contraste en el peor caso (panel sobre aurora más clara) |
|---|---|---|
| `--text` | #EAF6EF | > 12:1 |
| `--text-muted` (`text-muted`) | #A9C7BA | 6,4:1 |
| `--text-subtle` (`text-subtle`) | #94B3A6 | 5,1:1 |

### Color · acento (lima)

| Token | Valor | Uso |
|---|---|---|
| `--accent-50` / `-100` / `-200` | lima .08 / .14 / .30 | Fondo de selección / ítem activo y chips / `::selection` |
| `--accent-300` | #7FA84A | Borde hover de controles, barras calmas del gráfico, ilustraciones |
| `--accent-500` | #BDF26B | Botón primario, foco, marca, punto activo de un gráfico |
| `--accent-600` | #CDF68A | Hover del primario |
| `--accent-700` | #D2F79A | Texto de acento sobre vidrio (nav activa, enlaces) |
| `--on-accent` (`text-on-accent`) | #0A1F10 | **Todo** texto sobre lima (13:1). Nunca `text-white` sobre acento |

El lima aparece poco: acción primaria, selección, foco y marca. **Nunca** para estados de salud: "bien" es jade
(`--ok`), no lima.

### Color · estados

Cada estado tiene tres tonos: texto (`fg`), fondo (`bg`, translúcido) y punto/borde (`dot`). El texto sobre su fondo,
compuesto sobre el panel en el peor caso, cumple AA; los puntos cumplen 3:1 (lo vigila `src/app/tokens.test.ts`).

| Estado | Texto | Fondo | Punto | Ícono (lucide) | Texto visible |
|---|---|---|---|---|---|
| `ok` | `--ok` #74E0AA | `--ok-bg` jade .14 | `--ok-dot` #5FD69B | `Check` | Bien |
| `atencion` | `--warn` #F6C56E | `--warn-bg` ámbar .14 | `--warn-dot` #F2B33D | `CircleAlert` | Atención |
| `critica` | `--crit` #FF9C93 | `--crit-bg` coral .16 | `--crit-dot` #FF5E57 | `TriangleAlert` | Urgente |
| `sin_datos` | `--nodata` #A9B8B1 | `--nodata-bg` .12 | `--border-strong` | `CircleSlash2` | Sin datos |
| `sin_monitoreo` | `--nodata` | `--nodata-bg` | `--nodata` | `Lock` | Sin monitoreo |
| `info` (severidad) | `--info` #86D3F4 | `--info-bg` cielo .13 | — | `CircleAlert` | Aviso |

**El estado nunca depende solo del color:** siempre ícono + texto (`StatusBadge`) o texto `sr-only`. Una alerta crítica
sin reconocer suma `border-crit/40 bg-crit-bg shadow-crit` (resplandor coral).

### Color · marca

`--marca-cuerpo` (= accent-500), `--marca-tinta` #0A1F10, `--marca-mejilla`, `--marca-boca`, `--marca-fondo`,
`--marca-halo`, `--marca-filo`. Los usan `Isotipo`, `IconoApp` y `scripts/marca.mjs` (que los escribe en hex en
`favicon.svg`).

### Color · gemelo (hex opaco)

three.js lee los colores con `color()` y los números (intensidades, opacidad) con `numero()` de
`components/gemelo/colores.ts`; la caché va por tema y el `Canvas` se remonta al cambiar de tema (`key` = modo + tema).
De noche la residencia es una maqueta de vidrio iluminada por la luna; de día, una maqueta de arquitectura de muros
blancos sobre pasto.

| Token | Oscuro | Claro | Uso |
|---|---|---|---|
| `--gemelo-cielo-alto` / `-bajo` | #020B08 / #0B2A1E | #D6ECE1 / #F7FBF8 | Degradado CSS detrás del lienzo (el canvas es transparente) |
| `--gemelo-cielo` / `--gemelo-base` | menta / bosque | blanco / pasto | Luz hemisférica |
| `--gemelo-sol` | #DFF3FF (luna) | #FFF4E2 | Luz direccional con sombras |
| `--gemelo-luz-ambiente` / `-cielo` / `-sol` | 1,45 / 0,45 / 1,05 | 1,15 / 0,6 / 1,5 | Intensidades (números) |
| `--gemelo-pasto`, `--gemelo-tierra`, `--gemelo-sendero` | verdes y tierra oscuros | #86C06A, #85664A, #E2DCCF | Terreno con textura de pasto, canto de tierra, sendero desde el hall |
| `--zona-habitacion`, `-comun`, `-enfermeria`, `-pasillo`, `-patio`, `-hall` | verdes profundos | cremas, celeste clínico y pasto | Piso de cada tipo de zona (con textura: madera, baldosa, piedra o pasto) |
| `--gemelo-muro` + `--gemelo-muro-opacidad` | #8FD9B8 · 0,4 | #FBFAF6 · 1 | Vidrio (sin escribir profundidad) de noche; muro opaco de día |
| `--gemelo-filo` | #B8F5D6 | #B9C9BF | Remate instanciado sobre cada muro |
| `--gemelo-copa-1…3`, `--gemelo-conifera`, `--gemelo-tronco`, `--gemelo-arbusto`, `--gemelo-flor-1/2` | verdes nocturnos | verdes de día, flores amarillas y coral | Vegetación instanciada |
| `--gemelo-madera`, `-tela`, `-blanco`, `-sofa`, `-metal`, `-maceta` | apagados | naturales | Muebles (camas, mesas, sillas, sofás, mesones, plantas) |
| `--gemelo-losa` | #0E2A21 | #E4E2DC | Losa bajo cada zona de un piso superior (3D) |
| `--gemelo-capsula` / `-off`, `--gemelo-sin-datos` | | | Cápsula de cada residente; apagada; sin datos |
| `--gemelo-crit-piso` / `--gemelo-warn-piso` | | | Piso de una zona con alerta, más anillo `--crit-dot` / `--warn-dot` |
| `--gemelo-muro-izq/-der`, `--gemelo-base-*`, `--gemelo-losa-izq/-der`, `--gemelo-arbol*` | | | Caras en sombra de la maqueta de marca (OG) |

### Tema claro (`html[data-tema="claro"]`)

Mismo nombre de token, otro valor: ningún componente sabe en qué tema está (salvo el gemelo, que remonta el canvas).
`tokens.test.ts` corre los mismos pares de contraste en los dos temas.

| Token | Claro | Nota |
|---|---|---|
| `--fondo-0` / `--fondo-1` | #F6FAF7 / #EDF5EF | Aurora en verdes claros, más suave |
| `--bg` / `--vidrio-flotante` / `--vidrio-grueso` | blanco .76 / .70 / .92 | Superficies, bordes y velo en verde `rgba(16,72,48,…)` |
| `--text` / `--text-muted` / `--text-subtle` | #0B241A / #3B5A4C / #4B695C | |
| `--accent-500` / `-600` / `-700` | #1F7A4D / #186A42 / #135C37 | `--on-accent` pasa a blanco; `--accent-300` #86C79F |
| `--ok` · `--warn` · `--crit` · `--nodata` · `--info` | #17704A · #855000 · #B0241C · #52625B · #0A6284 | Puntos: #1C9459 · #B87A00 · #DC3F36 |
| `--marca-cuerpo` | #BDF26B | La casa sigue lima |
| `--terminal` | #020A07 (los dos temas) | Consola de payloads del simulador: siempre oscura |

**Mecanismo.** `lib/tema-script.ts` es un `<script>` en el `<head>` que fija `data-tema` antes del primer pintado
(lee `localStorage["vesta-tema"]` o `prefers-color-scheme`), con `suppressHydrationWarning` en `<html>`. `lib/tema.ts`
expone `useTema()`, `usePreferenciaTema()` y `elegirTema("claro" | "oscuro" | "sistema")`; el cambio usa una View
Transition salvo con movimiento reducido. `TemaBoton` (sol/luna) está en la barra de ELEAM, Familia, la portada y
`/_sistema`; el menú del perfil tiene Claro · Oscuro · Como el sistema.

### Tipografía

**Atkinson Hyperlegible Next** (texto y títulos; diseñada por el Braille Institute para baja visión, D-037) y
**Atkinson Hyperlegible Mono** (cifras de simulador, IMEI, payloads). Cifras tabulares (`tnum`) en columnas y
comparaciones; proporcionales en una métrica suelta.

| Token | Tamaño / alto de línea | Peso | Uso |
|---|---|---|---|
| `text-display` | 38 / 44 | 800 | Saludo de Familia, portada |
| `text-h1` | 30 / 36 | 800 | Título de página |
| `text-h2` | 22 / 30 | 700 | Sección |
| `text-h3` | 18 / 26 | 600–700 | Tarjeta, nombre en panel |
| `text-body` | 16 / 24 | 400 | Texto corrido (mínimo en Familia) |
| `text-small` | 14 / 20 | 400–500 | Controles, filas de lista |
| `text-caption` | 13 / 18 | 500 | Metadatos, ejes, chips |
| `text-metric` | 34 / 38 | 600 | Valor de un `MetricTile` (40/44 en la variante `grande` de Familia) |

Títulos con tracking −0,02 a −0,03 em y `text-wrap: balance`. El logotipo es "Vesta" en `--text` y "Care" en
`--accent-500`, peso 800.

### Forma, profundidad y movimiento

| Token / clase | Valor | Uso |
|---|---|---|
| `--radius-sm` / `--radius` / `--radius-lg` / `--radius-xl` | 10 / 14 / 20 / 28 px | Chips / botones e inputs / tarjetas / paneles grandes |
| `.vidrio` | tinte + reflejo al puntero + filo `::after` | Toda tarjeta o panel (sin desenfoque: barato) |
| `.vidrio-flotante` | Tinte fino + `blur(10px) saturate(180%)` | **Solo** lo que flota. Siempre acompañado de una de las siguientes |
| `.vidrio-flotante.capsula` | Píldora con `blur(20px) saturate(190%)` en una capa que sobresale 64 px y se recorta (sin ella, Chromium deja leer el texto de abajo cerca del borde) | Barra superior, dock |
| `.vidrio-flotante.vidrio-grueso.flota` | Casi opaco + sombra profunda | Diálogos, menús, popovers, tooltips, avisos |
| `.barra` | Velo que desvanece lo que pasa por debajo, sin línea de borde | Cabeceras |
| `.lente` | Gota que marca lo elegido (`components/ui/lente.tsx`) | Navegación y controles segmentados |
| `.sin-filo` | oculta el filo | Barras de borde recto (cabeceras) |
| `--shadow-1` / `--shadow-2` | brillo interior arriba + sombra profunda | Reposo / flotantes |
| `--resplandor-acento` (`shadow-acento`) | anillo + halo lima | Hover del primario, tarjeta elegida |
| `--resplandor-crit` (`shadow-crit`) | anillo + halo coral | Alerta urgente sin reconocer, píldora "1 urgente" |
| `--shadow-focus` | anillo 2 px `--fondo-0` + 2 px `--accent-500` | **Todo** foco visible (`focus-visible:shadow-focus`) |
| `--ease` | cubic-bezier(0.2, 0.8, 0.2, 1) | Transiciones de color |
| `--ease-resorte` (`ease-resorte`) | `linear()` con amortiguación crítica, sin rebote | Entradas, botones (se hunden en 80 ms, vuelven con el resorte), diálogos. Los gestos usan `lib/resorte.ts`, que parte del valor en pantalla y conserva la velocidad; rebota solo lo que se lanza con el dedo |
| `--dur-fast` / `--dur` / `--dur-slow` | 120 / 220 / 380 ms | Hover / estado / entrada de paneles |
| `.elevable` | sube 2 px y aclara el borde al hover | Tarjetas que son un enlace o un botón |
| `.escalonado` | hijos entran en cascada (40 ms) | Listas de tarjetas |
| `animate-pagina` | 460 ms | Cambio de ruta (`template.tsx` de ELEAM y Familia) |
| `animate-aparece` | resorte | Avisos, notificaciones, píldora urgente |
| `animate-respira` / `animate-pulso` | 2,4 s / 1,6 s, infinitos | Punto "en vivo" / anillo de alerta crítica |
| parpadeo | cada ~6 s | Ojos del isotipo `vivo` (pantalla de carga) |

### Accesibilidad de la superficie

| Preferencia | Qué cambia |
|---|---|
| `prefers-reduced-motion: reduce` | Sin pulsos, respiración, cascadas, parpadeo ni reflejo al puntero; la crítica queda con borde fijo; la cámara del gemelo salta y renderiza a demanda |
| `prefers-reduced-transparency: reduce` | Vidrio opaco, sin desenfoque ni aurora |
| `prefers-contrast: more` | Bordes `--border-strong` más visibles, texto secundario más claro, flotantes opacos |
| `forced-colors: active` | El vidrio pasa a borde del sistema; aurora, filo y luz ambiente se ocultan |
| `color-scheme` | `dark` u `light` según el tema: scrollbars, `option` y controles nativos |
| Los dos temas | Transparencia reducida y contraste alto tienen su bloque claro (blancos opacos, bordes y texto más fuertes) |

### Espaciado y layout

Escala de Tailwind (4 px). Ritmo: 4–8 dentro de un control, 12–16 dentro de una tarjeta, 16–24 entre tarjetas,
32+ entre secciones.

| Breakpoint | ELEAM | Familia |
|---|---|---|
| `< lg` (< 1024) | Barra superior en dos filas: logotipo + campana + perfil arriba, Turno · Residentes · Dispositivos en tres columnas abajo; panel del turno (Alertas · Plano) **antes** del gemelo; controles a 44 px | Pestañas fijas abajo; una columna |
| `≥ lg` (1024) | Barra superior de 64 px en tres columnas (marca y hora · navegación en píldora · urgentes, tema, campana y perfil); turno a alto completo: gemelo + panel derecho de 420 px + tira de residentes | Una columna centrada (máx. 960) |

---

## 2. Componentes

Todos en `apps/web/src/components`. Variantes y estados visibles en `/_sistema`.

### Base (`components/ui`)

| Componente | Variantes / props | Estados | Notas |
|---|---|---|---|
| `Button` | `variant`: primary · secondary · ghost · danger-soft · link. `size`: sm (36, 44 en `max-sm`) · md (44) · lg (52) · icon (44) · icon-sm (36, 44 en `max-sm`). `loading`, `asChild` | default, hover (primario: `accent-600` + `shadow-acento`), active (`scale(0.97)` con resorte), focus (anillo), disabled (40 %), loading (spinner, `aria-busy`, deshabilitado) | Primario = lima con `text-on-accent`. Un solo `primary` por vista; en listas de acciones repetidas (escenarios del simulador) se usa `secondary`. Familia usa `lg` para la acción principal. Ícono solo → `aria-label` |
| `Input`, `Textarea`, `Select` | — | `bg-campo` (hundido); default, hover (`accent-300`), focus (anillo), `aria-invalid` (borde `--crit`), disabled | Siempre dentro de `Campo` |
| `Campo` | `etiqueta`, `ayuda`, `error` | — | Render prop que entrega `id`, `aria-describedby` y `aria-invalid` al control |
| `Dialog` / `DialogContent` | `titulo`, `descripcion`, `lateral` (panel derecho, `max-w-md`) | abierto (centrado: `animate-aparece`; en teléfono es una hoja que sale desde abajo y se baja con el dedo desde el encabezado), cerrando | `vidrio-grueso` sobre `bg-velo` con desenfoque leve. Foco atrapado; Escape cierra; devuelve el foco al origen (D-028) |
| `Segmented` | `opciones {valor, texto, titulo}`, `etiqueta`, `tamano` sm · md | pista `bg-campo`; seleccionado `bg-accent-100` + texto `accent-700` + anillo interior `accent-200`; hover, focus | `ToggleGroup` de Radix: un solo valor, flechas para moverse, `aria-label` obligatorio |
| `Switch` | — | on, off, focus, disabled | Siempre con etiqueta visible |
| `Tip` | `texto`, `lado` | — | `vidrio-flotante`. Aparece a los 300 ms; nunca guarda información que no esté en otro lado |
| `Card`, `CardHeader`, `CardTitle`, `CardBody`, `Chip`, `Kbd`, `Separador` | — | — | `Card`: `vidrio bg-bg border rounded-lg shadow-1` |
| `Menu` (`menu.tsx`) | `MenuDisparador`, `MenuContenido` (`align`), `MenuItem`, `MenuGrupoRadio` + `MenuItemRadio`, `MenuEtiqueta`, `MenuSeparador` | abierto (`animate-aparece`), ítem resaltado `bg-surface-2`, radio elegido con punto de acento | DropdownMenu de Radix en `vidrio-flotante`: flechas, Escape y devolución del foco. Menú del perfil y "Agregar zona" del plano |

### Vesta (`components/vesta`)

| Componente | Props clave | Estados / comportamiento |
|---|---|---|
| `StatusBadge` | `estado`, `tamano` | Los 5 estados de la tabla de color; ícono + texto siempre |
| `SeveridadBadge` | `severidad` | Urgente (crítica), Atención, Aviso (info) |
| `PersonaAvatar` | `iniciales`, `estado`, `tamano` sm 32 · md 40 · lg 56 · xl 80 | Anillo del color del estado; crítica = anillo con `animate-pulso`; `sin_monitoreo` = candado |
| `AlertCard` / `AlertQueue` (`alertas.tsx`) | alerta, `onResolver`, filtros | Orden: severidad → antigüedad. Crítica sin reconocer: `border-crit/40 bg-crit-bg shadow-crit` + barra coral. Reconocida: barra atenuada y anillo neutro. Filtros Todas / Urgente / Atención con conteo |
| `ResolveDialog` | alerta | Tipo de resolución (radios) + nota obligatoria (máx. 500); error inline `role="alert"`; foco a la nota solo con puntero fino (D-029) |
| `ResidentStrip` | personas, `seleccionada` | Botón por residente: avatar + nombre + habitación; nombre completo y estado en `sr-only`. Camino accesible al gemelo |
| `MetricTile` | `etiqueta`, `icono`, `valor`, `unidad`, `serie`, `ts`, `noDisponible`, `grande` | Con dato + sparkline + "hace X min"; sin dato "—" sin unidad; no disponible en este reloj: explica por qué |
| `DeviceChip` | persona | Fuente · batería · latencia (o "En lote"); se expande a la matriz de capacidades |
| `SyncIndicator`, `EnVivo` | persona / estado | "En vivo" con punto que respira; "Sincronizado hace X min" para fuentes de consumo; "Reconectando…" |
| `TrendPanel` → `TrendChart` | métrica, rango 24 h · 7 d · 30 d | Línea 2 px `accent-500`; en barras (pasos) las calmas van en `accent-300` y la del foco (o la última) en `accent-500`; banda de rango esperado `--banda`, puntos fuera de rango en color de estado con anillo `--fondo-0`, crosshair + tooltip (también con teclado), vista de tabla |
| `Sparkline` | valores | 88 × 28 (110 en `grande`), último punto marcado |
| `Timeline` | eventos | Ícono por tipo, hora, "hace X", fuente; los eventos de alerta en `--crit` |
| `ConsentToggleRow`, `ConsentBanner` | alcance | Título, explicación y ejemplo por alcance |
| `ConsentimientoEditor` | persona | Asistente de 3 pasos; "Revocar todo" al final, con confirmación; auditoría opcional |
| `EmptyState` + `IlustracionCalma` | `titulo`, `descripcion`, acción | Lo que es + por qué está vacío + cómo empezar. La ilustración es la casa del isotipo en línea `accent-300`, ojos cerrados, bajo la luna |
| `PlanCard`, `PlanesVista` | plan | Plan actual marcado; límites en lenguaje simple |
| `Avisos` | — | Toasts abajo, `vidrio-flotante animate-aparece`; `aria-live="polite"`; tonos ok · info · error |

### Gemelo (`components/gemelo`)

| Modo | Plan | Cámara | Interacción |
|---|---|---|---|
| **2.5D** | ELEAM Base | Ortográfica isométrica fija (azimut 45°, polar 0,96 rad); zoom 0,8×–3,2×; selector de piso | Arrastrar para mover, rueda para acercar |
| **3D** | ELEAM Pro | Perspectiva orbital (FOV 35°), nunca bajo el piso; selector de piso | Arrastrar para girar, rueda para acercar |

- **Marcadores:** pines instanciados (`<Instances>`) con avatar DOM proyectado encima (D-018). Agrupados en grilla
  por zona sin taparse (≥ 1,2 m entre centros).
- **Entorno (`entorno.ts`, puro y determinista):** parcela con margen de 9 m, terreno con pasto y canto de tierra,
  vereda alrededor del edificio, sendero desde el hall al borde, árboles (copas de icosaedro deformado), coníferas,
  arbustos al pie de los muros y flores en el patio, sembrados con una semilla del sitio. Los lados que mira la cámara
  (este y sur) quedan despejados 4,5 m para no tapar el edificio. **Muebles** por tipo de zona: camas según
  `camas.length` con el respaldo lejos de la puerta, veladores y sillones; comedor con mesas y sillas; estar con sofá,
  alfombra y plantas; enfermería con mesón y camilla; baños con lavamanos; hall con recepción; bancas en el patio.
  Todo instanciado (`InstancedMesh`), con texturas procedurales en gris teñidas por el token (`texturas.ts`).
- **Superficie:** cielo en degradado CSS detrás de un canvas transparente; pisos por tipo de zona; muros de vidrio de
  noche (`--gemelo-muro-opacidad` 0,4) y blancos opacos de día; filo instanciado encima; losa bajo cada zona de los
  pisos superiores.
- **Alertas:** piso de la zona en `--gemelo-crit-piso`/`--gemelo-warn-piso` + anillo pulsante en `--crit-dot`. Con una crítica el canvas
  renderiza siempre; sin críticas, a demanda.
- **Seleccionar** un residente lleva la cámara a su piso y su zona, y abre su panel.
- **Botones de cámara:** Acercar, Alejar y Ver toda la residencia (44 px en el teléfono), también con el teclado.
- **Pisos (D-063):** separados entre sí; lo que queda bajo la losa de arriba se atenúa. Los rótulos no se enciman.
- **Sin WebGL (D-064):** `plano-simple.tsx`, el mismo plano en HTML.
- **Privacidad:** quien revocó la ubicación no aparece en el plano; su panel dice "Ubicación no autorizada por la persona."
- **Vista previa del plano:** con la pestaña Plano del turno abierta, el gemelo dibuja el borrador del editor al
  instante (chip "Vista previa del plano · sin guardar"); elegir una zona en la grilla lleva la cámara hasta ella.
- **Rendimiento:** p95 16,8 ms por cuadro con 60 residentes, árboles y muebles, en una Intel UHD 610, en los dos temas
  (`pnpm rendimiento`, `TEMA=claro|oscuro`).

### Shells (`components/shell`)

- **ELEAM (D-041):** sin barra lateral. Una barra superior de cápsulas de vidrio con tres vistas en una píldora
  (Turno · Residentes · Dispositivos; la activa en acento sólido; Turno lleva el conteo de alertas abiertas), "En vivo"
  y la hora virtual, la píldora "N urgente" con `shadow-crit`, `TemaBoton`, la campana y el **menú del perfil**: avatar
  con iniciales → nombre, rol y turno; chip con la residencia y su plan; "Mi perfil y plan"; "Registros" (bitácora,
  traslados y consentimientos); Apariencia (Claro · Oscuro · Como el sistema); Panel del simulador; Salir. Con una
  urgente abierta, `useTituloDocumento` pone `data-ambiente="alerta"` en `<html>` y la aurora se entibia (D-038).
- **Turno:** gemelo a la izquierda y un panel derecho con pestañas **Alertas · Plano** (Tabs de Radix, el contenido
  inactivo se conserva montado para no perder el borrador). Plano = `EditorPlano compacto` ("Agregar zona" en un menú,
  grilla de una columna, guardar). `?panel=plano` abre directo en el editor.
- **Registros (`/registro?ver=bitacora|traslados|consentimientos`, D-042):** una sola página con pestañas en píldora;
  las rutas antiguas redirigen conservando los parámetros.
- **Perfil (`/perfil`, D-043):** tarjeta de la persona, tarjeta de la residencia con su plan y Apariencia, accesos a
  Registros y al simulador, y "Plan de la residencia" con `PlanesVista` (`/planes` redirige a `/perfil#planes`).
- **Transiciones de página:** `template.tsx` envuelve cada ruta de ELEAM y Familia en `animate-pagina`.
- **Familia:** barra superior con logotipo y campana; en el teléfono, pestañas Hoy · Alertas · Círculo · Ajustes en un
  dock flotante de vidrio (píldora, respeta `safe-area-inset-bottom`), con la sección activa bajo una gota de vidrio que se puede arrastrar.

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
| Usar tokens por nombre (`bg-crit-bg`, `var(--accent-600)`) | Escribir un hex o un rgba en un componente |
| `text-on-accent` sobre el acento (tinta oscura sobre lima de noche, blanco sobre verde bosque de día) | `text-white` o `text-black` fijos sobre `bg-accent-500` |
| `.vidrio` en paneles; `.vidrio-flotante` solo en lo que flota | Desenfoque de fondo en cada tarjeta (cuesta GPU sobre el gemelo) |
| Grillas responsivas con `grid-cols-1` base | `grid sm:grid-cols-2` sin base: la columna `auto` crece con el contenido y desborda a 390 px |
| Un `primary` por vista; lo demás `secondary` o `ghost` | Varios botones lima compitiendo |
| Estado = ícono + texto (+ color) | Un punto de color como única señal |
| Dejar que la crítica sea lo único que se mueve en reposo; entradas cortas con resorte | Loops decorativos, aurora animada |
| `focus-visible:shadow-focus` en todo lo interactivo | `outline-none` sin reemplazo |
| Tablas anchas como lista de tarjetas en teléfono (D-062) | Desplazar una tabla de lado para leerla |
| 44 px táctiles en teléfono; 52 px la acción principal de Familia | Botones de 32 px en móvil |
| Mostrar los huecos de datos como huecos | Interpolar o inventar valores |
| `num()`, `hora()`, `hace()` de `lib/formato.ts` | `toFixed`, fechas armadas a mano |
| Filtrar por rol en el servidor | Ocultar datos sensibles solo con CSS |
| Acciones destructivas al final y con confirmación | "Revocar" al lado del título |

---

## 5. Capturas

Todas en `docs/capturas/` (`make capturas`). Escritorio a 1440 × 900, teléfono a 390 de ancho (página completa).
Tema oscuro en `nombre-ancho.png`; las pantallas clave también en claro, `nombre-claro-ancho.png` (inicio, turno,
turno-3d, plano, residentes, bitacora, perfil, dispositivos, familia-hoy, familia-persona).

| Pantalla | Escritorio | Teléfono |
|---|---|---|
| Turno (S02 en curso) | ![](capturas/turno-1440.png) | ![](capturas/turno-390.png) |
| Turno · tema claro | ![](capturas/turno-claro-1440.png) | ![](capturas/turno-claro-390.png) |
| Turno 3D (Santa Clara) | ![](capturas/turno-3d-1440.png) · ![](capturas/turno-3d-claro-1440.png) | ![](capturas/turno-3d-390.png) |
| Plano en el panel del turno | ![](capturas/plano-1440.png) | ![](capturas/plano-390.png) |
| Perfil y plan | ![](capturas/perfil-1440.png) · ![](capturas/perfil-claro-1440.png) | ![](capturas/perfil-390.png) |
| Ficha de residente | ![](capturas/residente-ficha-1440.png) | ![](capturas/residente-ficha-390.png) |
| Familia · Hoy | ![](capturas/familia-hoy-1440.png) | ![](capturas/familia-hoy-390.png) |
| Familia · Consentimiento | ![](capturas/familia-consentimiento-1440.png) | ![](capturas/familia-consentimiento-390.png) |
| Catálogo `/_sistema` | ![](capturas/sistema-1440.png) | ![](capturas/sistema-390.png) |

Resto de rutas: `inicio`, `entrar`, `residentes`, `dispositivos`, `bitacora`, `traslados`, `consentimientos` (las tres
en Registros), `familia-vinculada`, `familia-persona`, `familia-alertas`, `familia-circulo`, `familia-ajustes`,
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
