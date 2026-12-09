# Decisiones

Registro de lo que la spec (`VESTA_MVP_SPEC.md`) y el prompt de diseño (`VESTA_DESIGN_PROMPT.md`) no fijaban, o
que se resolvió distinto a lo recomendado. Cada entrada dice qué se eligió, por qué y qué cuesta. Los IDs `D-0xx`
están citados en el código: no los renumeres.

## Backend, datos y simulador

### D-001 · SQLite como respaldo local; Postgres en docker compose
- **Contexto:** la spec pide PostgreSQL 16 en docker compose. La máquina de desarrollo no tenía docker.
- **Decisión:** el código habla SQLAlchemy 2 async y corre igual sobre Postgres (`docker compose up`, `DATABASE_URL`
  con `postgresql+psycopg`) y sobre SQLite (`make dev`, archivo `var/vesta.db`). Las migraciones Alembic sirven a ambos.
- **Costo:** los tests y la demo local corren sobre SQLite. Los tipos JSON y los UUID se guardan de forma portable.
  Falta un CI que corra la suite contra Postgres real (ver MEJORAS).

### D-002 · Identificadores deterministas
- **Decisión:** los UUID del seed salen de `uuid5(tipo, ref)`. Las URLs usan el slug de la organización
  (`org-los-aromos`, `org-fam-gonzalez`…).
- **Por qué:** `make seed` y `/sim/reset` reconstruyen la base en segundos y los enlaces, capturas y tests siguen
  apuntando a lo mismo.

### D-003 · El reloj virtual vive en la API
- **Decisión:** la API es dueña de la hora virtual (`RelojVirtual` en memoria) y de la velocidad (x1, x10, x60, x360).
  El simulador la lee de `/sim/estado` y se ajusta. Todo `ts` de evento, regla y ventana sostenida usa esa hora.
- **Por qué:** un solo reloj evita que el simulador y el motor de reglas discrepen al acelerar.

### D-004 · Tramas del reloj 4G genérico: se delimita por corchetes
- **Contexto:** en los ejemplos de la spec (6.3) el campo `LEN` no cuadra con el largo real del contenido.
- **Decisión:** `extraer_tramas` corta por `[` … `]` y trata `LEN` como informativo. Soporta tramas fragmentadas y
  concatenadas en el mismo paquete TCP.
- **SUPUESTO:** validar con el proveedor real si `LEN` es confiable; si lo es, se vuelve a usar como delimitador.

### D-005 · Pasos acumulados → incrementos
- **Decisión:** el reloj 4G reporta pasos acumulados del día (`LK`). El normalizador los convierte en incrementos
  (`_pasos_incrementales`), con reinicio a medianoche local. Así todas las fuentes guardan lo mismo y las sumas
  diarias no cuentan dos veces.

### D-006 · Iniciar un escenario salta hacia adelante
- **Decisión:** si un escenario empieza a una hora fija (p. ej. 03:10), el reloj salta a la **próxima** ocurrencia de esa
  hora en America/Santiago; nunca retrocede. Al saltar se reinician las rachas de las ventanas sostenidas y se corre la
  "última señal" de cada reloj.
- **Por qué:** retroceder rompería el orden de los eventos guardados. Sin correr la última señal, saltar siete horas
  dejaría a todos "sin datos" (R08) de golpe.

### D-007 · Plano ↔ GPS
- **Decisión:** el centro del rectángulo que envuelve el plano (zonas del primer piso + exterior) coincide con la
  lat/lon del sitio. Metros locales con proyección equirectangular; `x` al este, `y` al norte.
- **Por qué:** basta para geocercas de una residencia (cientos de metros). No sirve para distancias de kilómetros.

### D-008 · Historial del seed: 24 h finas + días gruesos
- **Decisión:** las últimas 24 h se generan con la cadencia real de cada fuente. Los días anteriores van en grano grueso
  (FC por hora, pasos por hora, SpO2 cada 6 h, sueño por noche): 30 días para la familia y para Jorge, 7 para el resto.
- **Por qué:** las tendencias de 7 y 30 días no aparecen vacías y `make seed` sigue tardando segundos.

### D-009 · Caídas de HealthKit no son en tiempo real
- **Decisión:** `NumberOfTimesFallen` es un conteo diario. Si es mayor que 0, el adaptador emite `alerta.caida` con
  `tiempo_real: false`. La regla la registra como información del día y no como emergencia.

### D-010 · S10 deja a Jorge antes del traslado
- **Decisión:** iniciar S10 devuelve a Jorge (r01) a su casa, cuidado por Rodrigo en la org Familia Araya. El traslado
  se hace por la UI (Rodrigo pide, Paula acepta), como lo hace el e2e.
- **Por qué:** el seed ya trae a Jorge en Los Aromos (el traslado ocurrió hace 2 días) para que su ficha tenga historia.

### D-011 · `familia_gratis` no recibe en vivo lo no crítico
- **Decisión:** en el plan gratis, las alertas de atención e información se ven al abrir la app pero no llegan por
  WebSocket ni notificación. SOS y caídas llegan siempre en vivo.
- **Por qué:** es la diferencia de valor con el plan pagado sin dejar a nadie sin enterarse de una emergencia.

### D-012 · Estado de una persona
Precedencia: `sin_monitoreo` (sin reloj o sin consentimiento) > `critica` > `sin_datos` > `atencion` > `ok`. Una persona
con una crítica abierta y el reloj sin señal se muestra crítica: lo urgente gana.

### D-013 · Ciclo de vida de las alertas
- Las repeticiones de la misma regla y persona actualizan la alerta abierta (contador) en vez de crear otra. Si sube la
  severidad, sube la alerta; una reconocida que pasa a crítica vuelve a "abierta".
- Escalamiento: una crítica de ELEAM sin reconocer a los **3 min virtuales** marca `escalada_en` y notifica a la
  directora.
- Se resuelven solas: R08 cuando vuelve la señal, R04 cuando la persona vuelve a casa (`tipo_resolucion: automatica`).
- **R09 (batería):** abre en información bajo 15 % y sube a atención bajo 5 %. El escenario S04 lo comprueba.

### D-014 · Filtrado por rol en el servidor
El `familiar_vinculado` (Claudia) recibe solo a su persona y solo si la Conexión Familia está activa y la residencia
comparte con la familia. Se quitan zona, habitación, cama, lat/lon y `afuera_desde`; solo ve alertas críticas y nunca
eventos de ubicación. El plano solo llega a roles de ELEAM. Todo se filtra antes de enviar, no en la UI.

### D-015 · Latencias simuladas
Relojes 4G: `recibido_en = ts + 1–10 s`. Fuentes de consumo (Health Connect, HealthKit): llegan en lotes con horas de
sincronización deterministas; lo que aún no "subió" no existe para la API. La latencia de ingesta por fuente se ve en
el panel del simulador.

### D-016 · Ingesta serializada
Un `asyncio.Lock` global ordena la ingesta. A la escala de la demo (decenas de eventos por segundo) no se nota y hace
que los escenarios sean reproducibles. En producción se reemplaza por una cola por persona (ver MEJORAS).

## Web

### D-017 · Stack web más reciente que el recomendado
Next.js 16.5 (App Router, Turbopack), React 19.3, Tailwind CSS 4.3, `radix-ui` (paquete unificado) y componentes propios
estilo shadcn escritos a mano sobre los tokens (`components/ui`). three 0.187 con React Three Fiber 9 y drei 10.
Zustand 5 para el estado en vivo y TanStack Query 5 para REST. `radix-ui` va en `optimizePackageImports` porque no está
en la lista por defecto de Next.

### D-018 · Etiquetas del gemelo en una capa DOM proyectada
- **Contexto:** `<Html>` de drei crea un nodo React por etiqueta y lo reposiciona en cada cuadro.
- **Decisión:** los avatares y los nombres de zona viven en una sola capa DOM sobre el canvas. Un `Proyector` dentro de
  `useFrame` proyecta los anclajes 3D y escribe `transform` directamente en los elementos (sin render de React).
- **Por qué:** los avatares son botones reales (foco, teclado, lector de pantalla) y el costo no crece con el número de
  residentes: 60 residentes dan los mismos 16,7 ms por cuadro que 12 (ver PROGRESO, rendimiento).

### D-019 · tailwind-merge conoce la escala tipográfica
`cn()` usa `extendTailwindMerge` con `text-display…text-metric` como tamaños y `shadow-1/2/focus` como sombras. Sin
esto, `cn("text-caption text-muted")` borraba el tamaño al tratarlo como color.

### D-020 · Gráficos propios en SVG con eje de tiempo real
`TrendChart` y `Sparkline` son SVG propios (sin librería de gráficos). El eje X es tiempo real, no índices: los huecos
de datos (reloj sin señal, lotes) se ven como huecos y no se interpolan. La paleta se validó con la skill `dataviz`.

### D-021 · Plus Jakarta Sans con `word-spacing: 0.08em`
Los títulos usan tracking negativo; con el espacio angosto de Jakarta las palabras se pegaban ("BuenasTardes"). Se
compensa en `h1, h2, h3, .font-display`.

### D-022 · Atajo de demo `/entrar?como=<correo>&ir=<ruta>`
Entra con el usuario demo y abre la ruta. Solo tiene sentido con `DEMO_MODE`; lo usan los e2e, las capturas y las
presentaciones. En producción se elimina junto con `/auth/demo-login`.

### D-023 · Catálogo en `/_sistema`
En App Router, una carpeta que empieza con `_` es privada y no genera ruta. La carpeta se llama `%5Fsistema` para que
la URL sea `/_sistema`, como pide el prompt de diseño.

### D-024 · Editor de plano en SVG 2D con vista previa 3D
Las zonas se dibujan y mueven en un lienzo SVG cenital (preciso, con grilla y teclado) y el gemelo 3D muestra el
resultado al lado. Editar directamente en 3D era más vistoso pero impreciso con mouse y casi inusable con teclado.

### D-025 · Colores literales que quedan
Todo color de la UI sale de un token. Quedan tres literales, a propósito:
- `themeColor: "#FAFAF8"` en `app/layout.tsx`: la meta etiqueta no acepta `var()`; es el valor de `--surface`.
- `"#ffffff"` en `components/gemelo/colores.ts`: respaldo en el servidor y si un token no existe; three.js necesita un
  color resuelto, no una variable CSS.
- Los explicadores de `public/explicadores` son HTML autocontenidos con su propia paleta (copiada de los tokens).

### D-026 · Contraste: `--text-subtle` más oscuro y avatar de alerta reconocida sin opacidad
- `--text-subtle` pasó de `#8a8f98` (3,3:1) a `#696e78` (≥ 4,5:1 sobre `--surface-2`). Una prueba de Vitest
  (`src/app/tokens.test.ts`) vigila los pares texto/fondo.
- Una alerta reconocida ya no baja la opacidad del avatar (las iniciales quedaban bajo AA). Se distingue por el anillo
  neutro (`sin_datos`) y la barra lateral atenuada, que es decorativa.

### D-027 · Áreas táctiles de 44 px solo en pantallas chicas
Los botones `sm`, `icon-sm`, los filtros de la cola y la píldora de urgencias suben a 44 px con `max-sm:`. En escritorio
mantienen 36 px (mouse, pantalla de estación densa). Los pines del gemelo quedan fuera de la regla: en teléfono el
camino accesible a cada residente es la tira de residentes, con botones de 44 px.

### D-028 · Foco al cerrar diálogos controlados
Radix devuelve el foco al `Trigger`, pero nuestros diálogos se abren controlados y sin Trigger, y a veces con un campo en
`autoFocus` (entonces Radix ni siquiera llama a `onOpenAutoFocus`). `DialogContent` recuerda el último elemento enfocado
fuera de un diálogo y le devuelve el foco al cerrar. El e2e de teclado lo comprueba con Escape en "Resolver".

### D-029 · `autoFocus` en la nota de resolución solo con puntero fino
En teléfono el teclado en pantalla tapaba el diálogo al abrir. Con mouse o trackpad el campo sí recibe el foco.

### D-030 · Mensajes del WebSocket agrupados por cuadro
Con el reloj a x60 llegan decenas de mensajes por segundo. `useSocketOrg` los encola y los aplica juntos en un
`requestAnimationFrame` (un solo render). Las alertas se aplican al tiro, y con la pestaña oculta no se espera el cuadro
(no los hay).

### D-031 · Textos de hora: "desde las 10:42"
En es-CL se dice "afuera desde las 10:42", no "desde 10:42". Los e2e aceptan ambas formas para no amarrarse al copy.

## Explicadores y skills

### D-032 · Explicadores como HTML autocontenido
Cada explicador (`/explica/<slug>`) es un HTML en `public/explicadores` generado por un script en
`scripts/explicadores` (`pnpm explicadores`) y mostrado en un `iframe` con su ficha. No comparten bundle con la app.
- **Kit de anatomy copiado** en `scripts/explicadores/kit` para que el build no dependa de la carpeta de la skill.
- **reloj-4g (machine)** carga three.js desde CDN (el kit apunta a three 0.170; la app usa 0.187). Sin red no se ve.
- **deteccion-caidas (teardown)** sin película de 60 fps: el render por software del entorno tarda ~10 s por cuadro.
- **dotacion-turno (factory)**: el HUD de la skill está en inglés; el build reemplaza 30 textos exactos por español
  y pasa los números a formato es-CL.

### D-033 · TinyCharts solo como borrador interno
La licencia de TinyCharts no permite uso comercial sin plan pagado. El statechart del ciclo de una alerta quedó en
`docs/borradores/tinycharts` como borrador; en el producto, "La vida de una alerta" se hizo con SeeCode
(`docs/diagramas/ciclo-alerta.json`), con la marca de Vesta guardada en `.seecode/`.

### D-034 · Skills de diseño que no existen en el entorno
`frontend-design`, `theme-factory` y `webapp-testing` no estaban instaladas. Se cubrieron con el prompt de diseño
como guía, los tokens propios y Playwright directo (e2e, axe y capturas). Ver `DISENO_PLAN.md`.

## Pruebas

### D-035 · Vitest para lógica pura de la web
Vitest (`pnpm test`) cubre formato es-CL, geometría del gemelo (60 residentes sin taparse) y contraste de tokens. Los
flujos completos son Playwright: un e2e por escenario S01–S11 y una suite de accesibilidad con axe.
