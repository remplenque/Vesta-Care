---
name: vesta-ui
description: Reglas del sistema de diseño de Vesta Care (tokens, componentes, voz es-CL, estados, accesibilidad, gemelo 3D y privacidad por rol) para cualquier cambio de interfaz en apps/web. Úsala siempre que vayas a crear o modificar una pantalla, componente, texto visible, color, gráfico, diálogo, toast, estado vacío o el gemelo 2.5D/3D de Vesta, aunque el pedido no diga "diseño" (por ejemplo "agrega un botón para…", "muestra la batería en…", "cambia el mensaje de error", "nueva página de familia", "el panel se ve raro en el teléfono").
---

# Vesta UI

Vesta Care monitorea personas mayores con relojes que ya tienen. Lo usan dos públicos muy distintos:

- **La cuidadora de turno noche** (ELEAM), en la pantalla de la estación a las 3 AM: tiene que ver en un segundo qué
  está bien y qué no.
- **La familia**, en el teléfono, a veces asustada: necesita saber si su mamá está bien y qué hacer si no.

Todo lo que sigue sale de esa idea: **calma operativa**. Una alerta crítica destaca porque todo lo demás está en
silencio. Si un cambio agrega ruido (otro color, otra animación, otro botón primario), probablemente está mal.

La superficie es **"Vidrio de bosque"** (D-036…D-039): tema oscuro verde casi negro, aurora quieta de fondo, paneles
de vidrio translúcido con un filo de luz, y lima brillante solo para lo que se toca. Es deliberadamente distinta de las
fichas clínicas planas del rubro (FichaEleam y similares): no vuelvas a tablas planas sin vidrio.

Hay **dos temas** (D-040): el oscuro y el claro "vidrio de día" (vidrio blanco, texto verde casi negro, acento verde
bosque `#1F7A4D`). Son los **mismos tokens** con otro valor bajo `html[data-tema="claro"]`, así que un componente nunca
pregunta en qué tema está: si usas tokens, funciona en los dos. Revisa siempre los dos (`TEMA=claro` en los scripts).

Fuentes completas: `docs/DISENO_SISTEMA.md` (tokens, componentes, do/don't) y `docs/DECISIONES.md` (el porqué de cada
desvío, con IDs `D-0xx` citados en el código). Catálogo vivo: ruta `/_sistema`.

## 1. Color: solo tokens

Los valores viven en `apps/web/src/app/globals.css` (`:root` + `@theme inline`). En componentes se usan por nombre:
`bg-bg`, `text-muted`, `border-border-strong`, `bg-crit-bg`, `text-accent-700`, o `var(--token)` donde Tailwind no
llega (three.js usa `color("--token")` de `components/gemelo/colores.ts`, que resuelve la variable).

- **Superficies translúcidas, gemelo opaco.** Los tokens de UI (`--bg`, `--surface`, `--campo`, `--*-bg`) son rgba.
  Lo que lee three.js (`--gemelo-*`, `--zona-*`) tiene que ser **hex opaco**: `THREE.Color` no entiende rgba y pinta
  negro sin avisar.

- Nunca escribas un hex ni un rgba en un componente. Si falta un color, agrégalo como token en `globals.css` **en los
  dos bloques** (`:root` y `:root[data-tema="claro"]`, y en `@theme inline` si Tailwind lo necesita) y documéntalo en
  `DISENO_SISTEMA.md`. `text-white/…` o `bg-black/…` sueltos desaparecen en uno de los dos temas; si algo debe ser
  oscuro en ambos (la consola del simulador), usa un token fijo como `--terminal`.
- **Acento** (`accent-*`: lima `#BDF26B` de noche, verde bosque `#1F7A4D` de día): acción primaria, selección, foco y
  marca. Nunca para salud: "bien" es jade (`--ok`). Texto **sobre** el acento siempre `text-on-accent` (tinta oscura de
  noche, blanco de día), nunca `text-white` ni `text-black` fijos. Texto de
  acento sobre vidrio: `text-accent-700`. Bordes hover de controles: `accent-300`.
- **Estados** (`ok`, `warn`, `crit`, `nodata`, `info`): cada uno trae texto + fondo + punto. Texto sobre su fondo,
  compuesto sobre el panel en el peor caso de la aurora, cumple AA; `src/app/tokens.test.ts` lo verifica. Si cambias
  un valor (o la aurora, o `--bg`), corre `pnpm test`: prueba los pares en los dos temas.
- **Tema:** `useTema()` / `elegirTema()` de `lib/tema.ts`; el botón es `TemaBoton` (`components/shell/tema-boton.tsx`).
  El script que evita el parpadeo vive en `lib/tema-script.ts` (módulo de servidor: no lo importes desde `"use client"`
  para usarlo en el layout).

## 1b. Vidrio y movimiento

| Clase | Dónde | Por qué |
|---|---|---|
| `vidrio bg-bg border border-border rounded-lg shadow-1` | Toda tarjeta o panel | Tinte + filo + reflejo al puntero; **sin** desenfoque (barato) |
| `vidrio-flotante capsula` | Barra superior y dock (píldoras) | Vidrio fino. Único lugar, con la fila siguiente, con `backdrop-filter` (D-039, D-054) |
| `vidrio-flotante vidrio-grueso flota` | Diálogos, menús, popovers, tooltips, toasts | Casi opaco: aguanta texto. Nunca vidrio sobre vidrio |
| `<Lente />` | Primer hijo de una pista `relative` con opciones `z-[1]` | Marca lo elegido; `enLista` dentro de un `<ul>`, `arrastrable` para tomarla. No pintes fondo en la opción activa |
| `sin-filo` | Cabeceras | El borde recto ya separa; el filo sobra |
| `elevable` | Tarjetas que son enlace o botón | Sube 2 px al hover |
| `escalonado` | Contenedor de una lista de tarjetas | Entrada en cascada |
| `animate-aparece` | Avisos, popovers, píldora urgente | Entrada con resorte |
| `shadow-crit` / `shadow-acento` | Alerta urgente sin reconocer / elección o hover del primario | Halo de color |

- Sobre el gemelo (canvas WebGL vivo) **no** uses `vidrio-flotante`: usa `vidrio bg-[var(--vidrio-grueso)]`.
- No animes la aurora ni agregues loops decorativos. En reposo solo se mueve lo urgente; el resto entra una vez y se
  queda quieto.
- `prefers-reduced-transparency`, `prefers-contrast`, `forced-colors` y `prefers-reduced-motion` ya están cubiertos en
  `globals.css`; si inventas una superficie nueva, agrégala ahí también.

## 2. Estados de salud

| Estado | Texto visible | Componente |
|---|---|---|
| `ok` | Bien | `StatusBadge` |
| `atencion` | Atención | `StatusBadge` |
| `critica` | Urgente | `StatusBadge`, anillo `animate-pulso` en `PersonaAvatar` |
| `sin_datos` | Sin datos | `StatusBadge` |
| `sin_monitoreo` | Sin monitoreo | `StatusBadge` + candado en el avatar |

El estado **nunca** depende solo del color: ícono + texto, o texto `sr-only` cuando no hay espacio. Hay daltónicos
entre las cuidadoras y las pantallas de estación son viejas. Precedencia (D-012): `sin_monitoreo` > `critica` >
`sin_datos` > `atencion` > `ok`.

## 3. Componentes antes que markup nuevo

Busca primero en `components/ui` (Button, Campo + Input/Textarea/Select, Dialog, Menu, Segmented, Switch, Tip, Card, Chip)
y en `components/vesta` (StatusBadge, PersonaAvatar, AlertCard/AlertQueue, ResolveDialog, ResidentStrip, MetricTile,
DeviceChip, SyncIndicator, TrendPanel, Timeline, EmptyState, ConsentToggleRow…). Gráficos en `components/graficos`.

- **Un solo `Button variant="primary"` por vista.** El resto `secondary` o `ghost`; lo destructivo `danger-soft`, al
  final y con confirmación (en el consentimiento, "Revocar todo" va abajo, no junto al título).
- Usa `cn()` de `lib/cn.ts` para combinar clases: conoce la escala tipográfica propia (`text-caption`, `text-metric`…);
  con `twMerge` a secas, `text-caption text-muted` pierde el tamaño (D-019).
- Formato siempre con `lib/formato.ts`: `num()` (2.488 · 0,7), `hora()` (24 h, America/Santiago), `hace()`,
  `duracionSueno()`. Nada de `toFixed` ni fechas armadas a mano. Espacio duro entre número y unidad (`94 %`) y la
  unidad se oculta cuando no hay valor ("—", no "— %").
- Tipografía por token: `text-display/h1/h2/h3/body/small/caption/metric`. `tnum` en columnas y comparaciones.

## 4. Accesibilidad (WCAG 2.1 AA, sin excepciones abiertas)

- **Foco visible:** `focus-visible:shadow-focus focus-visible:outline-none`. Nunca `outline-none` solo.
- **Tablas en teléfono:** bajo 768 px pasan a lista de tarjetas (`useTelefono()`, D-062). La cifra de un signo vital nunca
  se trunca: cede el gráfico. Un componente que vive en columnas de distinto ancho mide el suyo (`@container`).
- **Áreas táctiles:** 44 × 44 px en teléfono. Los tamaños compactos de escritorio suben con `max-sm:` (`h-9 max-sm:h-11`,
  `size-9 max-sm:size-11`). La acción principal de Familia usa `size="lg"` (52 px).
- **Diálogos:** usa `DialogContent` (atrapa el foco, Escape cierra y devuelve el foco al origen aunque no haya Trigger,
  D-028). `autoFocus` solo con puntero fino: en el teléfono el teclado tapa el diálogo (D-029).
- **Anuncios:** alertas urgentes por `aria-live="assertive"` (ya existe en el turno); conteos y toasts `polite`.
- **Nombres accesibles:** el nombre de un botón contiene su texto visible (WCAG 2.5.3). Ícono solo → `aria-label`.
- **Formularios:** `Campo` entrega `id`, `aria-describedby` y `aria-invalid`; error inline con `role="alert"`. Campos
  de terceros (representante, familiar) con `autocomplete="off"` para que el navegador no ofrezca tus propios datos.
- **Movimiento:** todo respeta `prefers-reduced-motion` (el CSS global ya lo apaga; en el gemelo, el hook `useMovimientoReducido` de `gemelo.tsx`).
  Solo se anima lo urgente.

## 5. Voz (español de Chile)

Tú, frases cortas, verbos al principio de los botones. A las personas mayores se las nombra con nombre y apellido;
nunca "abuelito", "paciente" ni "usuario". Sin jerga clínica ("pulso", no FC; "oxígeno", no SpO2) ni técnica
("el reloj no envía datos", no "timeout").

| Situación | Patrón | Ejemplo |
|---|---|---|
| Error | Qué pasó + qué hacer | "Esta alerta ya no está. Puede que otra persona la haya resuelto." |
| Vacío | Qué es + por qué está vacío + cómo empezar | "Todo en calma por ahora · 10 residentes con señal" |
| Destructivo | Pregunta que nombra la acción; el botón la repite | "¿Revocar todo el consentimiento?" → "Revocar todo" |
| Hora | 24 h, "a las", "desde las" | "Afuera desde las 10:42" |
| Observación | Nunca diagnóstico | "Durmió menos de 5 horas las últimas 3 noches." |

Términos fijos: Urgente (no "crítico"), Reconocer, Resolver, Conexión Familia, Sincronizado hace X min.
Los mensajes de error de la API ya vienen escritos así (`HTTPException` en `apps/api`); si agregas uno, sigue el patrón.
`lib/api.ts` reemplaza los errores sin texto útil (red caída, 5xx, validación de FastAPI en inglés) por uno genérico.

## 6. Privacidad por rol

El servidor filtra (D-014); la UI nunca es la barrera. Aun así, la UI no debe insinuar lo que el rol no puede ver:

- `familiar_vinculado` (familia de un residente): solo su persona, solo alertas críticas, **sin** zona, habitación,
  cama, lat/lon ni "Ver ubicación". Ve "Llamar a la residencia".
- Quien revocó el alcance de ubicación no aparece en el gemelo; su panel dice "Ubicación no autorizada por la persona."
- No pongas signos vitales en logs ni en mensajes de error.

## 7. Gemelo 2.5D / 3D (`components/gemelo`)

- 2.5D (ELEAM Base): cámara ortográfica isométrica fija. 3D (Pro): orbital con pisos y beacons.
- Pisos de zona con tokens `--zona-*` (hex, con textura procedural de `texturas.ts`); una zona con alerta pasa a
  `--gemelo-crit-piso` / `--gemelo-warn-piso` con anillo pulsante. Muros: vidrio de noche
  (`--gemelo-muro-opacidad` < 1 → transparente, `depthWrite={false}`), opacos de día (= 1); filo instanciado encima.
  Intensidades de luz y opacidades son tokens numéricos (`numero("--gemelo-luz-sol")`).
- **Entorno** (`entorno.ts`, puro, probado en `entorno.test.ts`): parcela, sendero, árboles, coníferas, arbustos,
  flores y muebles salen del plano con una semilla del sitio. Mantén la regla de despeje: nada dentro del edificio ni
  sobre el sendero, y 4,5 m libres en los lados que mira la cámara (este y sur). Todo lo repetido va en `Instanciado`
  (`InstancedMesh` con matrices en `useLayoutEffect`), nunca un `<mesh>` por árbol o silla.
- El `Canvas` lleva `key` = modo + tema: al cambiar de tema se remonta y relee los tokens (la caché de `colores.ts` va
  por tema).
- **Rendimiento (meta: 60 fps con 60 residentes):** marcadores con `<Instances>`, geometrías en `useMemo`, componentes
  estáticos con `memo`, nada de `new Vector3()` dentro de `useFrame`. Las etiquetas y avatares son una capa DOM que el
  `Proyector` mueve escribiendo `transform` (D-018); no agregues `<Html>` de drei por residente.
- El estado mutable compartido vive en refs (`registroRef`), no en el render (reglas del React Compiler).
- Los pines no tienen 44 px: el camino accesible a cada residente es la `ResidentStrip`. Si agregas una acción en el
  gemelo, dale también un camino por teclado fuera del canvas.
- Usa siempre `<Gemelo>` de `@/components/gemelo`: carga three.js en diferido (no puede entrar al bundle inicial) y
  cae a `plano-simple.tsx` sin WebGL o si la escena falla. Lo que agregues al gemelo tiene que existir también ahí.
- Todo lo que va sobre el lienzo pasa por `capa.ts` para no encimarse; los botones se registran como espacio ocupado.

## 8. Layout

- ELEAM (D-041): **sin barra lateral**. Barra superior con Turno · Residentes · Dispositivos (nada más: no agregues
  vistas ahí); lo administrativo va al menú del perfil — Registros (bitácora, traslados, consentimientos en
  `/registro?ver=…`, D-042) y Mi perfil y plan (`/perfil`, D-043). En `< lg` la navegación es una segunda fila.
- Turno: gemelo + panel derecho con pestañas Alertas · Plano (D-044); en `< lg` el panel va **antes** del gemelo (lo
  urgente arriba). El editor del plano corre en modo `compacto` y el gemelo dibuja el borrador en vivo.
- Familia: una columna (máx. 960 px), pestañas en un dock flotante abajo, `pb-32` para no tapar contenido.
- **Grillas responsivas con base explícita:** `grid grid-cols-1 sm:grid-cols-2`, nunca `grid sm:grid-cols-2` a secas.
  Sin base, la columna implícita es `auto` y crece con el contenido más ancho (un `sr-only`, un texto largo): a 390 px
  la página desborda en horizontal.
- Textos largos: `min-w-0` en hijos flex + `truncate`/`line-clamp`. Títulos ya tienen `text-wrap: balance`.

## 9. Antes de dar un cambio por terminado

```bash
cd apps/web
pnpm typecheck && pnpm lint && pnpm test      # tipos, ESLint (reglas del React Compiler), Vitest
pnpm e2e                                       # escenarios S01–S11 + axe AA, teclado y áreas táctiles
pnpm capturas turno,familia-hoy                # mira las capturas que tocaste, a 1440 y 390
                                               # (las de 390 deben medir 390 de ancho: si no, algo desborda)
```

Necesitas la API, el simulador y la web arriba (`make dev` en la raíz). Mira las capturas: el validador no ve un
"94 %" partido en dos líneas. Si tomaste una decisión que no está en `docs/DECISIONES.md`, agrégala con el siguiente
`D-0xx`.
