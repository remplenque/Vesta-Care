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
  severidad, sube la alerta; una reconocida que pasa a crítica vuelve a "abierta" (y desde D-047, también si el hecho
  se repite).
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
*Reemplazada por D-037 (Atkinson Hyperlegible).* Los títulos usan tracking negativo; con el espacio angosto de Jakarta las palabras se pegaban ("BuenasTardes"). Se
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

## Rediseño "Vidrio de bosque"

### D-036 · Tema oscuro de vidrio con aurora quieta
Vesta se diferencia de las fichas clínicas del rubro (claras, blancas, de tabla) con un tema oscuro verde bosque:
la pantalla de la estación queda encendida de noche y no debe encandilar, y el teléfono de la familia se lee mejor de
noche. La "vida" viene de la aurora de fondo, del filo de luz de cada panel y de un reflejo que sigue al puntero, no
de animaciones en loop. La aurora es **estática**: animar capas detrás de `backdrop-filter` obliga a recomponer toda
la pantalla en cada cuadro, y los PCs de estación tienen GPU integrada que además dibuja el gemelo.

### D-037 · Marca de `main` recoloreada y Atkinson Hyperlegible
Se retomó la dirección de marca de `main` (`design/Dirección recomendada`): el símbolo "casa que conversa", el
logotipo en Atkinson Hyperlegible 800 y "Care" en el color de acento. El cuerpo del símbolo pasa a lima `#BDF26B` con
tinta verde casi negra. Atkinson Hyperlegible Next (texto) y Mono (cifras técnicas) reemplazan a Inter y Plus Jakarta
Sans: la diseñó el Braille Institute para baja visión, distingue bien `Il1` y `O0`, y le da a Vesta una voz propia.
El lima es solo de acción, selección, foco y marca; "bien" es jade (`--ok`) para que el acento nunca se lea como salud.

### D-038 · Luz ambiente cuando hay una urgente
Con una alerta urgente abierta, `useTituloDocumento` pone `data-ambiente="alerta"` en `<html>` y una capa coral fija
(`body::after`) sube de opacidad: toda la habitación se entibia, se ve de reojo desde lejos y no depende de mirar la
cola. Es un solo cambio de opacidad (no un loop), se apaga al resolver y desaparece con `forced-colors`.

### D-039 · Desenfoque solo en lo que flota
`.vidrio` (tarjetas y paneles) es tinte translúcido + filo, sin `backdrop-filter`; `.vidrio-flotante` (barras,
diálogos, menús, popovers, dock) sí desenfoca. El panel de residente que se abre sobre el gemelo usa el color del vidrio
flotante sin desenfoque, porque desenfocar un canvas WebGL vivo cuesta un cuadro entero. `prefers-reduced-transparency`
vuelve todo opaco.

## Tema claro, barra superior y gemelo con entorno

### D-040 · Tema claro "vidrio de día" junto al oscuro
El oscuro sigue siendo la identidad, pero de día y en oficinas con luz la pantalla oscura cansa y algunas residencias
la piden clara. El claro es **el mismo sistema con otros valores**: los mismos tokens bajo `html[data-tema="claro"]`,
vidrio blanco, texto verde casi negro y verde bosque `#1F7A4D` como acento (la lima no llega a 3:1 sobre blanco; queda
en la casa del logotipo). Sin preferencia guardada sigue `prefers-color-scheme`; elegir en el menú del perfil o con el
botón sol/luna la guarda en `localStorage["vesta-tema"]`. Un script en el `<head>` fija el atributo antes del primer
pintado para no parpadear. `tokens.test.ts` y la suite axe corren en los dos temas. Los colores del gemelo también
cambian: de noche maqueta de vidrio bajo la luna, de día maqueta de arquitectura de muros blancos sobre pasto.

### D-041 · Barra superior en vez de barra lateral en ELEAM
La barra lateral ocupaba 240 px del gemelo y mezclaba vistas del turno con registros y planes que se usan poco. Arriba
quedan solo las tres vistas del día a día (Turno, Residentes, Dispositivos) en una píldora centrada; lo demás pasa al
menú del perfil. En el teléfono la navegación es una segunda fila de tres columnas, siempre visible (sin menú
hamburguesa que esconda el turno).

### D-042 · Bitácora, traslados y consentimientos en una vista "Registros"
Son tres registros administrativos que se revisan, no se vigilan. Juntos en `/registro?ver=…` con pestañas, accesibles
desde el menú del perfil y el perfil; las rutas antiguas redirigen y conservan sus parámetros (`?persona=`), así que
los enlaces de la ficha de residente y del simulador siguen funcionando.

### D-043 · Planes dentro del perfil
El plan es de la residencia, no del turno: se ve como chip en el menú del perfil y completo en `/perfil` junto a la
cuenta y la apariencia. `/planes` redirige a `/perfil#planes`.

### D-044 · El plano se edita en el panel derecho del turno, con vista previa en vivo
Editar el plano en una página aparte obligaba a imaginar el resultado. Ahora es la pestaña "Plano" del panel derecho
del turno: el editor compacto (agregar zona en un menú, grilla de una columna) y el gemelo grande al lado dibujando el
borrador al instante, con un chip "Vista previa del plano · sin guardar". La pestaña Alertas sigue a un clic y el
editor se queda montado para no perder el borrador. Sin rol de dirección, el editor se ve pero no guarda (banner).

### D-045 · Gemelo con entorno: pasto, árboles, sendero y muebles
Una maqueta flotando en un fondo liso se leía como un diagrama. El entorno (`entorno.ts`) es **puro y determinista**
(semilla del sitio con mulberry32), así que la misma residencia siempre tiene los mismos árboles y se puede probar:
nada dentro del edificio ni sobre el sendero, y los lados que mira la cámara isométrica (este y sur) despejados 4,5 m
para que ningún árbol tape una habitación. Los muebles salen del plano (camas = `camas.length`, respaldo lejos de la
puerta) para que la cuidadora reconozca cada pieza. Todo va instanciado y las texturas son procedurales en gris
teñidas por token (sin descargas): con 60 residentes el p95 sigue en 16,8 ms en una Intel UHD 610.

### D-046 · En Vercel la API se coordina por Postgres, sin procesos permanentes
En Vercel la API corre como función (Fluid compute): puede haber varias instancias a la vez, cada una se pausa cuando
no atiende nada y ninguna vive más de 300 s por petición en Hobby. Los Daemons sí corren siempre, pero la cuota Hobby
no alcanza para uno 24/7. Por eso el simulador base corre **dentro** de la API (`SIM_EN_PROCESO`) y
`vesta/coordinacion.py` hace que varias instancias se porten como un proceso:

- El control de la demo (reloj virtual, escenario activo con los pasos ya hechos, relojes silenciados) vive en la tabla
  `vesta_coordinacion`. Cada instancia lo relee cada segundo, y al instante si otra avisa por `NOTIFY`.
- Una sola instancia es **líder** (arriendo de 8 s, renovado cada 2 s) y hace el trabajo de fondo: generador base,
  escenarios, reglas temporales y escalamiento. Solo compiten las instancias con un WebSocket abierto: sin nadie
  mirando la demo no avanza ni gasta. Si la líder cae a mitad de un escenario, la siguiente lo retoma sin repetir pasos.
- El arriendo se renueva en un bucle propio y liviano. Lo pesado (recargar el estado, volver al seed, generar) va en
  otro bucle: si compartieran bucle, una recarga lenta dejaría vencer el arriendo y habría dos líderes.
- Los cambios del estado en vivo (personas, alertas, plano, payloads crudos) viajan por `LISTEN/NOTIFY` en avisos de
  menos de 8000 bytes. Una instancia que estuvo pausada o perdió el `LISTEN` rehace su estado desde la base.
- Si otra instancia adelanta el reloj (escenario con hora fija), cada instancia corre sus rachas y su última señal,
  como en D-006; sin eso la líder abriría alertas falsas de "sin datos".
- Al volver después de 10 min sin nadie, la demo sigue desde la hora real, a x1 y sin escenario. Después de 12 h
  vuelve al seed, para que el historial de las últimas 24 h tenga datos.
- La conexión directa de Neon (`DATABASE_URL_UNPOOLED`) es obligatoria: `LISTEN` y los candados de sesión
  (`pg_advisory_lock`, para crear tablas y sembrar una sola vez) no funcionan detrás del pooler.
- El WebSocket se cierra con código 4000 a los `WS_MAX_S` (280 s) y el cliente se reconecta al tiro, antes del corte
  de la plataforma.

Sin `COORDINAR_INSTANCIAS` (dev, tests, docker compose) nada de esto corre y la API es un proceso único como antes.

### D-047 · Un hecho nuevo o más grave vuelve a pedir atención desde cero
Si una alerta sube a crítica, o si se repite un SOS, una caída o una fuga **después** de reconocida, la alerta vuelve a
"abierta": se borra quién la reconoció (queda en la auditoría como `reabrir_alerta`), se avisa otra vez a la familia y
los 3 min del escalamiento corren desde ese momento (`pide_atencion_desde`, dentro de `detalle`), no desde la apertura.
Una lectura repetida (pulso, oxígeno) no la reabre, y un evento atrasado de antes de reconocerla tampoco.

### D-048 · Retirar un permiso también oculta lo ya medido
Sin el alcance vigente, la API no entrega pulso, oxígeno, sueño, pasos, tendencias ni eventos de ese tipo, aunque sean
de antes. Los datos no se borran: si la persona vuelve a autorizar, reaparecen.

### D-049 · Lo que ve quien no es del equipo
Las organizaciones de familia (que son la casa de alguien) solo las ve quien pertenece a ellas; las residencias siguen
visibles para elegir destino de un traslado. El familiar vinculado no ve traslados, camas libres ni el plan. Un reloj
registrado en otra organización no se puede tomar con solo saber su número.

### D-050 · Lecturas imposibles, adelantadas o atrasadas
- **Imposibles** (pulso 0 o 999, batería 500 %, oxígeno −40 %, posición fuera del mapa, `NaN`): se descartan y se
  cuentan en `descartados` de la respuesta de ingesta. Los rangos están en `RANGOS_POSIBLES` (`domain/catalogo.py`): son
  límites de lo que un reloj puede medir, no umbrales clínicos.
- **Adelantadas** más de 5 min respecto de cuando llegan (en tiempo virtual si la demo va acelerada): también se
  descartan; si no, congelarían el dato en vivo. Un SOS o una caída **nunca** se descartan: se les corrige la hora o se
  les quita la posición.
- **Atrasadas**: quedan en el historial, pero no cambian lo que se ve ahora ni abren alertas (batería, muñeca, pulso,
  oxígeno, sueño y salidas de la geocerca). Los SOS y caídas atrasados sí alertan.
- R05/R06: con más de `fc_hueco_max_min` (20 min) sin lecturas, la ventana de "sostenido" parte de cero.

### D-051 · El representante siempre puede volver a otorgar
Quien representaba a la persona en la última versión del consentimiento (aunque esté revocada) puede verlo y otorgar una
nueva, incluso si ya no ve ningún otro dato. El resto de la información sigue cerrada hasta que lo haga.

### D-052 · R10 avisa una vez por noche y episodio
Si el equipo resuelve "reloj fuera de la muñeca de noche", no se reabre mientras la persona siga sin ponérselo esa noche.
Vuelve a avisar si se lo pone y se lo saca otra vez, o la noche siguiente.

### D-053 · Acciones que chocan entre sí se rechazan con explicación
Un traslado se acepta solo hacia una cama que existe y está libre, y se responde una sola vez; rechazarlo avisa a quien
lo pidió. El plano no se puede guardar si quita la pieza o la cama donde vive alguien. Las invitaciones piden un correo
válido, no se repiten y, mientras están pendientes, ocupan cupo del plan de la familia.

### D-054 · Vidrio líquido: solo la capa que flota
La barra, el dock, los menús y los diálogos son una capa de vidrio que flota sobre el contenido; las tarjetas quedan
quietas y sin desenfoque. La barra se separó en cápsulas y lo que pasa por debajo se desvanece en vez de chocar con una
línea. Lo elegido lo marca una gota que viaja con un resorte propio (sin dependencias nuevas) y que se puede arrastrar.
En teléfono los diálogos son hojas que se bajan con el dedo. Todo gesto tiene su alternativa de un toque o de teclado, y
con menos movimiento, menos transparencia o más contraste el vidrio pasa a sólido y nada se desliza.

### D-055 · Al cambiar de casa, la ubicación empieza de cero
Una posición anterior a la llegada no dice si la persona está aquí: se ignora hasta que el reloj mande una nueva. Antes,
quien se mudaba aparecía "Afuera" porque su última posición era de la casa anterior.

### D-056 · Una alerta no revela más ubicación que la ficha
Quien no puede ver dónde está la persona tampoco lo lee en el texto, la zona ni las coordenadas de una alerta. La
excepción sigue siendo la emergencia, según los permisos vigentes. Rige igual en la API, el canal en vivo y el CSV.

### D-057 · Un reloj recién puesto está "esperando", no "sin señal"
Mientras un reloj asignado no haya hablado nunca, la persona aparece "Esperando la primera señal" y no hereda la última
señal del reloj anterior. Quien no tiene reloj dice "Sin reloj", no una hora inventada.

### D-058 · Las tendencias cuentan días completos de Chile
Los rangos de 7 y 30 días parten a medianoche local: el primer día ya no es un pedazo que baja el promedio.

### D-059 · La familia administra su círculo y sus solicitudes
Quien cuida como principal puede quitar el acceso a un cuidador de apoyo, cancelar una invitación (libera el cupo al
tiro) y retirar un traslado que nadie ha respondido. Todo pide confirmación salvo cancelar la invitación, que se puede
volver a enviar, y queda en la auditoría.

### D-060 · Un permiso vacío es una revocación
No se puede guardar un consentimiento sin ningún permiso: para no compartir nada está "Revocar todo", que lo explica.

### D-061 · Al cambiar de persona no se ven datos de la anterior
Al paginar o cambiar de rango se mantiene el dato previo para que la pantalla no parpadee, pero solo si es de la misma
persona u organización (`conPrevio`, `lib/previo.ts`). Un corte de red ya no cierra la sesión: se ofrece reintentar.

### D-062 · En el teléfono, una tabla ancha es una lista
Residentes y Bitácora pasan a tarjetas bajo 768 px (`useTelefono`). La cifra de un signo vital nunca se corta: si falta
ancho, cede el gráfico que la acompaña.

### D-063 · Los pisos se apilan separados y lo tapado se atenúa
Con dos pisos, el segundo quedaba dibujado dentro del primero. Ahora hay aire entre losas en 2.5D y en 3D, el selector
de piso está en las dos vistas y elegir a alguien lleva a su piso. Un pin bajo la losa de arriba se ve atenuado
(`data-tapado`); los rótulos se separan entre sí y de los botones (`capa.ts`).

### D-064 · Sin WebGL el turno sigue funcionando
Si el equipo no puede dibujar en 3D, o la escena falla, el turno muestra un plano plano en HTML (`plano-simple.tsx`) con
las mismas personas, zonas y alertas. Un error del gemelo nunca bota la página.

### D-065 · Dos personas pueden editar el plano sin pisarse
El servidor numera las versiones. El editor manda la `base` desde la que partió y, si otra persona guardó entremedio,
responde 409: se elige entre ver la versión nueva o seguir con la propia. El servidor rechaza medidas absurdas (más de
200 m por lado).

### D-066 · Los explicadores no bajan código de terceros
El despiece del reloj cargaba three.js desde un CDN y sin él quedaba en blanco. Va empaquetado en
`public/explicadores/lib`. `scripts/explicadores/ajustes.mjs` es el último paso de `pnpm explicadores`: traduce los
controles de los kits, sigue el tema de Vesta y acomoda el teléfono. No edites los HTML a mano.

### D-067 · La sesión no queda al alcance de la página
El token dejó `localStorage` y viaja en una cookie `HttpOnly`, `SameSite=Strict`. Salir la invalida en el servidor
(`sesiones_cerradas`), en todas las pestañas. Alrededor de eso:
- **Origen:** la API rechaza cambios y WebSockets que vengan de otro sitio, y cuerpos de más de 1 MB.
- **Entrada:** tras 8 intentos fallidos por cuenta y equipo (40 por cuenta, 60 por IP) hay que esperar hasta 15 min. La
  cuenta vive en memoria: con varias instancias, el límite es por instancia.
- **Contraseñas:** PBKDF2 con 600.000 vueltas; las antiguas se actualizan solas al entrar.
- **Páginas:** solo corren scripts con el nonce de la visita y solo se conversa con la propia API. Los explicadores, que
  llevan sus scripts en línea, tienen una política aparte (`next.config.ts`).
- **Fuera de la demo:** sin un `JWT_SECRET` propio la API no parte, `/ingest` exige `INGEST_KEY` y no hay `/docs`.

### D-068 · Un corte de conexión se dice siempre
Una red caída no cierra el WebSocket, así que la pantalla podía seguir "en vivo" con datos viejos. Ahora el cliente
pregunta si no oye nada en 12 s, y a los 3 s de corte aparece una franja en todas las vistas y tamaños con la edad de lo
que se ve y "Reintentar ahora". Si la sesión vence, la entrada lo explica y al volver se sigue en la misma pantalla.

### D-069 · Un error espera a que lo lean
Los avisos de error duran 12 s (los demás, 5) y la cuenta se detiene mientras el puntero o el foco están encima.
