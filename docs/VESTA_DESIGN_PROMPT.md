# Prompt de diseño para Claude Code: Vesta Care

> Copia todo el bloque de abajo en Claude Code, en la raíz del repo `vesta-care/`, con `docs/VESTA_MVP_SPEC.md` ya presente.

---

````markdown
# Rol y objetivo

Eres el diseñador de producto y desarrollador frontend principal de **Vesta Care**, una plataforma chilena que monitorea a adultos mayores con datos de cualquier reloj inteligente. Tiene dos modos: **ELEAM** (residencias de larga estadía) y **Familia**.

Tu trabajo es definir e implementar el **sistema visual completo** de `apps/web` y aplicarlo a todas las pantallas de `docs/VESTA_MVP_SPEC.md` (sección 14), incluido el gemelo 3D (sección 10).

La especificación funcional manda. Este prompt define **cómo se ve, cómo se siente y cómo se valida**.

---

## 0. Antes de escribir código

1. Lee `docs/VESTA_MVP_SPEC.md` completo.
2. **Descubre tus skills disponibles** (lista las skills, slash commands y plugins instalados) y arma un plan de uso en `docs/DISENO_PLAN.md`. Usa **todas las que apliquen**. Como mínimo busca estas y úsalas si existen:

| Skill (si está disponible) | Para qué la usas aquí |
|---|---|
| `frontend-design` | Dirección estética, tipografía y composición: que no se vea como una plantilla genérica |
| `design:design-system` | Crear y documentar los tokens, los componentes y sus variantes y estados |
| `design:ux-copy` | Todos los textos: botones, estados vacíos, alertas, consentimiento y errores, en español de Chile |
| `design:accessibility-review` | Auditoría WCAG 2.1 AA de cada pantalla antes de darla por terminada |
| `design:design-critique` | Crítica estructurada de cada pantalla clave después de tu primera versión |
| `design:design-handoff` | Documentar specs de componentes en `docs/DISENO_SISTEMA.md` |
| `dataviz` | Gráficos de tendencias (FC, SpO2, pasos, sueño), mini-sparklines y tiles de métricas |
| `theme-factory` | Generar y validar el tema a partir de la paleta de la sección 2 |
| `webapp-testing` (Playwright) | Capturas de pantalla de cada ruta y escenario para revisar visualmente |
| `canvas-design` o generación SVG | Logotipo, ícono, favicon e imagen OG de Vesta Care |
| `skill-creator` | **Al final:** crear la skill de proyecto `vesta-ui` con las reglas de este sistema, para que cualquier agente futuro las respete |

   - Si una skill no existe, sigue sin ella y anótalo en el plan.
   - **No uses** skills de marca de terceros (por ejemplo, guías de marca de otra empresa): Vesta tiene su propia identidad.
   - Si tienes un servidor MCP de documentación o búsqueda, úsalo para verificar las APIs actuales de shadcn/ui, Tailwind, React Three Fiber y drei antes de usarlas.
3. Trabaja en este orden: **tokens → componentes base → layout shells → pantallas ELEAM → pantallas Familia → gemelo 3D → panel del simulador → QA visual y a11y → skill `vesta-ui`**.

---

## 1. Dirección de arte

**En una frase:** *sobrio pero moderno, suave pero llamativo.* Base blanca y luminosa, con **un solo acento lavanda en tono pastel oscuro** usado con intención. Tiene que sentirse como el producto médico más calmado que has visto, sin verse clínico ni frío.

- **Calma operativa:** la cuidadora de turno a las 3 AM ve en 1 segundo qué está bien y qué no. Nada compite con una alerta.
- **Calidez sin infantilizar:** las personas mayores no son "abuelitos" en la UI. Se les trata con respeto, con nombre y apellido.
- **Llamativo por contraste, no por ruido:** el acento aparece poco y en los lugares correctos (acción primaria, selección, foco, marca). Una alerta crítica destaca porque todo lo demás está en silencio.
- **Referentes de tono:** el orden de Linear, la suavidad de Headspace, la claridad de Apple Health. Sin copiar ninguno: busca una voz propia.
- **Evitar:**
  - Degradados morados genéricos de "IA".
  - Glassmorphism pesado.
  - Sombras duras.
  - Íconos de colores mezclados.
  - Rojo puro.
  - Animaciones que distraigan.
  - El estilo dashboard de admin por defecto.

---

## 2. Tokens (fuente de verdad; implementar como variables CSS + config de Tailwind)

Los contrastes ya están verificados contra blanco (WCAG). No cambies valores sin volver a verificar.

```css
:root {
  /* Base */
  --bg:            #FFFFFF;
  --surface:       #FAFAF8;   /* paneles y fondo de app, blanco cálido */
  --surface-2:     #F3F2EF;   /* hover y bandas */
  --border:        #E7E5E0;
  --border-strong: #D6D3CC;

  /* Texto */
  --text:          #1F2328;   /* 15.8:1 */
  --text-muted:    #5F6672;   /* 5.8:1 */
  --text-subtle:   #8A8F98;   /* solo para placeholders o texto ≥ 18px */

  /* Acento: lavanda humo (pastel oscuro) */
  --accent-50:     #F6F4FB;
  --accent-100:    #EEEBF6;
  --accent-200:    #DCD6EC;
  --accent-300:    #B9B0D6;   /* decorativo, NO para texto */
  --accent-500:    #7C6FAE;   /* marca, íconos grandes, gráficos (4.4:1, solo ≥ 18px o no-texto) */
  --accent-600:    #6A5D9C;   /* botón primario; texto blanco encima = 5.7:1 */
  --accent-700:    #574B85;   /* texto acento, links (7.6:1) */

  /* Estados (suaves, nunca chillones) */
  --ok:            #4A6B5B;  --ok-bg:       #EAF1ED;  --ok-dot:   #7FA393;   /* salvia */
  --warn:          #8A5A17;  --warn-bg:     #FBF1E2;  --warn-dot: #D9A35B;   /* ámbar */
  --crit:          #9E4744;  --crit-bg:     #FBEAE9;  --crit-dot: #D46A6A;   /* coral */
  --nodata:        #5F6672;  --nodata-bg:   #F1F1EF;                         /* gris */
  --info:          var(--accent-700); --info-bg: var(--accent-50);

  /* Forma y profundidad */
  --radius-sm: 8px;  --radius: 12px;  --radius-lg: 16px;  --radius-xl: 24px;
  --shadow-1: 0 1px 2px rgba(31,35,40,.04), 0 1px 1px rgba(31,35,40,.03);
  --shadow-2: 0 4px 16px rgba(31,35,40,.06), 0 1px 3px rgba(31,35,40,.04);
  --shadow-focus: 0 0 0 3px var(--accent-200);

  /* Movimiento */
  --ease: cubic-bezier(.2,.8,.2,1);
  --dur-fast: 120ms; --dur: 200ms; --dur-slow: 320ms;
}
```

**Reglas de color:**
- El acento cubre **≤ 10 % de la superficie** de cualquier pantalla.
- Los textos de estado usan el token oscuro (`--ok`, `--warn`, `--crit`) sobre su `-bg`. Los `-dot` son solo para puntos, anillos y 3D.
- **El estado nunca se comunica solo con color.** Siempre lleva ícono más etiqueta: ✓ Bien, ! Atención, ▲ Urgente, ⌀ Sin datos, 🔒 Sin monitoreo. Usa íconos de línea, no emojis.
- Modo oscuro: no está en el MVP. Igual, estructura los tokens para poder agregarlo.

---

## 3. Tipografía

- **Display y títulos:** `Plus Jakarta Sans` (600/700). Tiene carácter moderno sin ser fría.
- **Interfaz y texto:** `Inter` (400/500/600) con `font-feature-settings: "tnum", "cv11"`, para que las cifras queden alineadas en tablas y métricas.
- Carga ambas con `next/font`.

| Token | Tamaño / alto de línea | Uso |
|---|---|---|
| display | 36/44, 700 | Estado principal en modo Familia ("En casa") |
| h1 | 28/36, 700 | Título de página |
| h2 | 22/30, 600 | Sección |
| h3 | 18/26, 600 | Tarjeta |
| body | 16/24 | Base (**nunca menos de 16 en modo Familia**) |
| small | 14/20 | Metadatos |
| caption | 13/18, 500 | Etiquetas y chips (solo en modo ELEAM) |
| metric | 32/36, 600, tnum | Número grande en tiles |

---

## 4. Espaciado, layout y densidad

- Escala de espacios de 4 px: 4, 8, 12, 16, 24, 32, 48, 64.
- **Dos densidades:**
  - **ELEAM: "operativa".** Más información por pantalla y padding de 12–16. Está pensada para un desktop o tablet en la estación de enfermería.
  - **Familia: "tranquila".** Mucho aire, padding de 24–32, tarjetas grandes y *mobile-first* (375 px es la referencia).
- **Shell ELEAM:**
  - Sidebar izquierda colapsable de 240 px con el logo, la organización, la navegación y el usuario con su turno.
  - Topbar con un indicador "En vivo" (punto salvia que respira suave), la hora y el contador de alertas abiertas.
- **Shell Familia:**
  - Topbar simple y tab bar inferior en móvil (Hoy · Alertas · Círculo · Ajustes).
  - En desktop, un contenedor centrado de máximo 960 px.
- Áreas táctiles de **≥ 44 × 44 px**. En modo Familia, los botones primarios de **≥ 52 px de alto**.

---

## 5. Componentes (shadcn/ui como base, re-tematizado con los tokens)

Documenta cada componente con sus variantes y estados (default, hover, focus, disabled, loading, error) en `docs/DISENO_SISTEMA.md`, y muéstralos en una ruta interna `/_sistema` que funcione como catálogo vivo.

1. **Button:** `primary` (accent-600, texto blanco), `secondary` (borde, fondo blanco), `ghost`, `danger-soft` (crit-bg + crit). Radio de 12 px. Foco con `--shadow-focus`.
2. **StatusBadge:** punto, ícono y etiqueta para `ok | atencion | critica | sin_datos | sin_monitoreo`.
3. **PersonaAvatar:** círculo con iniciales sobre `accent-100` y texto `accent-700`. El anillo exterior lleva el color de estado. **No se usan fotos.**
4. **AlertCard:** severidad, persona, regla en lenguaje humano, zona, "hace 2 min" y acciones *Reconocer* / *Resolver*.
   - La crítica lleva una barra izquierda coral de 4 px y un pulso sutil en el punto (sin parpadeo del fondo).
   - La reconocida baja a la mitad de su opacidad y muestra quién la reconoció.
5. **AlertQueue:** lista ordenada con contadores por severidad, que permite filtrar.
6. **ResolveDialog:** selector de tipo (falsa alarma, atendida, derivada) y una nota corta obligatoria.
7. **MetricTile:** etiqueta, valor grande (tnum), unidad, sparkline de 24 h y "hace X min". Si la fuente no ofrece la métrica, muestra "No disponible con este reloj" con un ícono de info y un tooltip que explica por qué.
8. **TrendChart (dataviz):** línea suave en accent-500, banda de umbral en gris claro y puntos fuera de rango marcados en el color de estado. Ejes discretos y tooltip con la hora local.
9. **DeviceChip:** ícono de la familia de reloj, nombre de la fuente, batería y latencia. Incluye una mini matriz de capacidades al expandir.
10. **ConsentToggleRow:** título del alcance, explicación en 1 línea, un ejemplo de "quién ve qué" y un switch.
11. **ConsentBanner:** cuando se revocó un alcance ("Ubicación no autorizada por la persona"), en neutro y no en rojo.
12. **SyncIndicator:** "En vivo" para 4G, o "Sincronizado hace 25 min" para fuentes de consumo.
13. **EmptyState:** ilustración lineal mínima en accent-300, un título amable y una acción.
14. **PlanCard:** para la página de planes, con el plan actual destacado por borde accent-600.
15. **SimControl:** reloj virtual, segmented control de velocidad y tarjetas de escenarios (solo en `/demo/simulador`, con una estética de "consola" más técnica, pero dentro del sistema).

**Íconos:** Lucide, en trazo de 1.75 px, tamaños de 16, 20 y 24. Todo el producto usa una sola familia de íconos.

---

## 6. Gemelo 3D (React Three Fiber + drei)

**Estética: maqueta de arcilla pastel.** Que parezca un modelo arquitectónico de estudio hecho en arcilla, calmado y legible desde lejos.

- **Escena:**
  - Fondo `--surface`. Piso base blanco cálido.
  - Muros extruidos de **poca altura** (0.6 m en 2.5D y 1.2 m en 3D) para ver hacia adentro.
  - Materiales mate: `MeshStandardMaterial` con roughness alto y metalness 0.
- **Color por tipo de zona** (tonos muy claros, casi blancos):
  - Habitaciones: `#F4F2F8`
  - Áreas comunes: `#F2F5F3`
  - Enfermería: `#F7F3EE`
  - Pasillo: `#FAFAF8`
  - Patio exterior: césped desaturado `#E9EFE6`
- **Luz:** luz ambiental suave, una direccional con sombras blandas (`ContactShadows` o `AccumulativeShadows`) y un `Environment` neutro tenue. Nada de reflejos.
- **Cámara:**
  - 2.5D: ortográfica isométrica fija, con zoom y pan limitados.
  - 3D Pro: `OrbitControls` con límites de ángulo (nunca por debajo del piso) y un selector de piso que separa los pisos verticalmente con una animación suave.
- **Etiquetas:** nombres de zona con `Html` de drei, en `caption` gris, que se ocultan al alejar.
- **Marcadores de residente:**
  - Cápsula redondeada blanca con las iniciales y un anillo de color de estado en la base.
  - Con varios residentes en una zona, se ordenan en una grilla dentro de ella sin superponerse.
  - Usa `Instances` para el rendimiento (60 residentes a 60 fps).
- **Alertas:**
  - La zona afectada se tiñe con `--crit-bg` o `--warn-bg`.
  - Un anillo expansivo sale del marcador cada 1.6 s, con easing suave.
  - Al hacer clic en una alerta de la cola, la cámara viaja a la zona (`CameraControls`, unos 600 ms) y se abre un panel lateral.
- **Sin monitoreo:** marcador gris sólido con candado, sin anillo de estado.
- **Accesibilidad del 3D:** todo lo que muestra el 3D existe también en la tira de residentes y en la cola de alertas, que son navegables con teclado. El canvas lleva `aria-label` con un resumen ("12 residentes, 1 alerta urgente en Habitación 4").
- **Editor de plano:** vista cenital ortográfica con grilla visible de 1 m, piezas que se ajustan a la grilla, handles de redimensión y una paleta lateral de tipos de zona con sus colores.

---

## 7. Pantallas clave (diséñalas con este nivel de detalle)

### 7.1 ELEAM, `turno` (la más importante)
- Gemelo ocupando ~65 % del ancho, la cola de alertas a la derecha (~35 %) y abajo una tira horizontal de avatares con su estado.
- **Estado calmado** (S01, sin alertas): la cola muestra el estado vacío "Todo en calma · 11 residentes con señal · 1 sin monitoreo". El "En vivo" respira y el resto está quieto.
- **Estado de alerta** (S02):
  - La alerta crítica queda primera y H4 pulsa.
  - La topbar muestra "1 urgente".
  - El título del documento cambia a "(1) Vesta Care", para que se note aunque la pestaña esté en segundo plano.

### 7.2 ELEAM, `residentes/[id]`
- **Encabezado:** avatar, nombre completo, edad, habitación, StatusBadge y DeviceChip.
- **Grid de MetricTiles:** FC, SpO2, pasos y batería.
- **TrendChart** con selector 24 h / 7 d.
- **Timeline de eventos.**
- **Tarjeta de consentimiento:** quién otorgó, los alcances activos y un link al historial.
- **Familiares vinculados**, cada uno con su estado de Conexión Familia.

### 7.3 Familia, `hoy` (mobile-first)
- Saludo: "Hola, Carolina".
- Tarjeta héroe por persona:
  - Estado en `display`: **"En casa"**, **"Afuera desde 10:42"** o **"Necesita ayuda"**.
  - Debajo, el SyncIndicator, la batería y el nombre del reloj.
- Fila de 3 MetricTiles grandes.
- **Insights en lenguaje humano**, en tarjetas `accent-50`. Ejemplo: "Rosa durmió menos de 5 horas las últimas 3 noches". Nunca alarmistas ni diagnósticos.
- **Estado "Necesita ayuda" (S09):**
  - La tarjeta cambia a `crit-bg`.
  - Muestra el botón grande "Llamar a Elena" y "Ver ubicación".
  - Agrega la acción secundaria "Ya la contacté".

### 7.4 `familiar_vinculado` (Conexión Familia)
- Usa la estética de modo Familia, con la etiqueta "En Residencia Los Aromos" y el estado "En la residencia".
- **Sin plano ni ubicación exacta.**
- Si no está activa, muestra una tarjeta de invitación cálida que explica qué ganaría y no presiona.

### 7.5 Consentimiento
- **Tono:** claro, sin letra chica, como hablarle a una persona.
- Cada alcance usa un ConsentToggleRow con un ejemplo concreto.
- El flujo del representante va en pasos (Stepper de 3 pasos).
- El botón "Revocar todo" es `danger-soft` y siempre visible.

### 7.6 Entrada demo `/`
- Hero con el logo, una frase de valor y dos tarjetas grandes: "Soy una residencia" / "Cuido a un familiar".
- Debajo, la lista de usuarios demo para entrar con un clic.

### 7.7 Planes
- Cuatro PlanCards con Familia/ELEAM como toggle.
- Destaca que ELEAM Base es $0 y que la Conexión Familia le comparte ingresos a la residencia.

---

## 8. Movimiento

- Transiciones de 120–320 ms con `--ease`.
- Entrada de tarjetas: fade + 4 px de desplazamiento, con stagger de 30 ms.
- **Pulso crítico:** anillo de escala 1 → 1.8 y opacidad .5 → 0, cada 1.6 s.
- Respetar `prefers-reduced-motion`: sin pulsos (se usa un borde fijo) y sin viajes de cámara (se usa un corte directo).

---

## 9. Voz y textos (usa `design:ux-copy`)

- **Idioma:** español de Chile, tuteo, cálido y directo. Sin anglicismos innecesarios ni jerga técnica hacia la familia.
- Se nombra a las personas por su nombre: "Sergio se cayó en Habitación 4", nunca "Residente r08: evento FALL".
- **Alertas:** primero el hecho y después la acción. Ejemplo: "Posible caída · Sergio Lillo · Habitación 4 · hace 1 min".
- **Umbrales:** cada vez que se muestren, agrega la leyenda "Umbrales de ejemplo: ajústalos con el equipo de salud".
- **Estados vacíos optimistas:** "Todo en calma por ahora".
- **Prohibido:** lenguaje infantilizante ("abuelito"), alarmismo ("¡PELIGRO!") y culpa ("No respondiste la alerta").

---

## 10. Marca

- **Nombre:** Vesta Care. Vesta es la diosa romana del hogar y su fuego.
- **Isotipo:** una forma simple que combine un **techo/hogar** con una **llama suave** o un pulso, en un solo trazo redondeado y en accent-600. Diseña 3 opciones en SVG, elige una y justifica la elección en `DISENO_PLAN.md`.
- **Logotipo:** "Vesta" en Plus Jakarta Sans 700 + "Care" en 500 con color `--text-muted`.
- Genera el favicon (SVG + PNG 32/180) y una imagen OG de 1200×630 con la escena del gemelo.

---

## 11. Calidad y validación (no está terminado hasta que pase esto)

1. **Capturas:** con `webapp-testing`/Playwright, toma capturas de cada ruta en 1440 px y 390 px, y de los escenarios S01, S02, S06, S07, S09 y S11 en su momento clave. Guárdalas en `docs/capturas/`.
2. **Crítica:** corre `design:design-critique` sobre `turno`, `hoy` y consentimiento. Aplica los cambios y deja el antes/después en `DISENO_PLAN.md`.
3. **Accesibilidad:** corre `design:accessibility-review` en todas las pantallas. Que no quede ningún problema AA abierto. Verifica la navegación con teclado de la cola de alertas y del ResolveDialog.
4. **Consistencia:** busca colores hardcodeados (`#` fuera de los tokens) y elimínalos.
5. **Rendimiento:** el gemelo a 60 fps con 60 residentes. Si cae, revisa la instanciación y las sombras.
6. **Handoff:** `docs/DISENO_SISTEMA.md` completo con los tokens, los componentes, los do/don't y las capturas.
7. **Skill:** con `skill-creator`, crea `.claude/skills/vesta-ui/SKILL.md` con las reglas de este sistema (tokens, voz, estados y 3D) para que cualquier tarea futura de UI las cumpla.

## Definition of Done del diseño
- [ ] Tokens implementados, sin colores hardcodeados.
- [ ] Catálogo `/_sistema` con todos los componentes y sus estados.
- [ ] Todas las rutas de la sección 14 de la spec diseñadas y con datos sembrados visibles.
- [ ] Gemelo 2.5D y 3D con la estética de arcilla pastel, alertas animadas y reduced-motion.
- [ ] Capturas, crítica y auditoría a11y documentadas.
- [ ] Marca (isotipo, logotipo, favicon, OG).
- [ ] Skill `vesta-ui` creada.
````
