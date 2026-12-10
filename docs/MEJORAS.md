# Mejoras propuestas

Lo que haría después del MVP, ordenado por prioridad. El MVP cumple la spec y el prompt de diseño (ver `PROGRESO.md`);
esto es lo que falta para pasar de una demo convincente a un piloto con residentes reales, y después a un producto.

**Prioridad:** P0 = antes de cualquier piloto con personas reales · P1 = primeros meses de piloto · P2 = producto.
**Esfuerzo:** S (días) · M (1–3 semanas) · L (1–2 meses).

---

## P0 · Antes de un piloto real

### Seguridad y sesiones
| Mejora | Por qué | Esfuerzo |
|---|---|---|
| Quitar `/auth/demo-login` y el atajo `/entrar` fuera de `DEMO_MODE` (D-022); login real con correo + enlace mágico o OTP, y SSO para las residencias | Hoy cualquiera con un correo demo entra | M |
| Token en cookie `httpOnly` + `SameSite=Strict` en vez de `localStorage` | Un XSS hoy se lleva la sesión | S |
| WebSocket sin el token en la URL (queda en logs de proxies): autenticar con la cookie o con un primer mensaje | Fuga del token | S |
| Servidor TCP de relojes con TLS y lista de IMEI permitidos por organización; límite de tasa por dispositivo | Hoy acepta tramas de cualquier IP | M |
| Rotación de claves JWT y expiración corta con renovación | — | S |

### Protección de datos (Chile)
| Mejora | Por qué | Esfuerzo |
|---|---|---|
| Revisión con asesoría legal frente a la Ley 21.719 de protección de datos personales (datos de salud = datos sensibles) y la Ley 20.584 de derechos del paciente | La nueva ley aumenta exigencias y multas; verificar fechas de vigencia y obligaciones concretas con un abogado | M |
| Evaluación de impacto, registro de actividades de tratamiento y política de retención (p. ej. eventos finos 90 días, agregados 2 años) | Hoy el historial no caduca | M |
| Derechos de acceso, rectificación, portabilidad y supresión desde la app de Familia (exportar todo en un ZIP legible) | — | M |
| Cifrado en reposo de signos vitales y ubicación; secretos en un gestor (no `.env`) | — | M |
| Auditoría inmutable: cadena de hashes en `auditoria` y exportación firmada | Hoy un admin de base de datos puede reescribirla | S |

### Confiabilidad de las alertas
| Mejora | Por qué | Esfuerzo |
|---|---|---|
| **Vigía de la ingesta** ("dead man's switch"): si una organización deja de recibir datos de todas sus fuentes por N minutos, alerta al equipo de Vesta y a la dirección | En un sistema de alertas, el silencio es el peor fallo: hoy se parece a "todo en calma" | S |
| Notificaciones reales: Web Push + app con FCM/APNs; SMS o llamada automática como respaldo de las críticas no reconocidas | Hoy las notificaciones viven en la app abierta | L |
| Cadena de escalamiento configurable por residencia (cuidadora → enfermera → dirección → familia), con horarios de turno | Hoy es fija: 3 min → directora | M |
| Cola durable por persona (Redis Streams o Postgres `SKIP LOCKED`) en vez del lock global (D-016); idempotencia por `(fuente, id_externo)` en la cola | Escala y sobrevive a reinicios sin perder eventos | M |
| Números de secuencia en los mensajes del WebSocket: el cliente detecta huecos y pide un snapshot | Hoy un mensaje perdido en una reconexión no se nota hasta el siguiente cambio | S |
| Validar los SUPUESTOS de los adaptadores con cada proveedor: `LEN` del 4G genérico (D-004), pasos acumulados (D-005), caídas de HealthKit (D-009) | Son inferencias desde la spec | M |
| Umbrales revisados por un equipo de salud y versionados por persona (quién los cambió y por qué) | La UI ya dice "umbrales de ejemplo" | M |

### Infraestructura y pruebas
| Mejora | Por qué | Esfuerzo |
|---|---|---|
| CI (GitHub Actions): pytest contra **Postgres real** (D-001), Vitest, ESLint, ruff, `next build` y Playwright con axe en cada PR | Hoy todo corre local y sobre SQLite | S |
| Regresión visual: capturas de `/_sistema` y de las pantallas clave comparadas por píxel en CI | Un cambio de token puede romper 20 pantallas sin fallar un test | S |
| Observabilidad: OpenTelemetry (trazas de ingesta → regla → WS), métricas de latencia por fuente y de tiempo hasta reconocer, alertas operativas | El panel del simulador ya muestra latencias; falta en producción | M |
| Despliegue con entornos (preview por PR, staging con simulador, producción sin él) y migraciones automáticas | — | M |

---

## P1 · Primeros meses de piloto

### Turno (ELEAM)
- **Entrega de turno:** al cerrar el turno, un resumen generado de lo que pasó (alertas, quién las atendió, residentes
  a vigilar) que la siguiente cuidadora confirma. Es el momento donde más información se pierde hoy en las residencias. (M)
- **Asignación:** tomar una alerta ("voy yo") para que dos cuidadoras no corran a la misma pieza, y ver quién la tiene. (S)
- **Rondas programadas** con check-in por residente desde el teléfono de la cuidadora, que alimentan la bitácora. (M)
- **Modo estación:** pantalla completa, sonido de alerta configurable y distinguible por severidad, reconocer con un
  toque grande, protector de pantalla que nunca tapa una crítica. (M)
- ~~Modo oscuro para el turno noche~~ — hecho (D-036, D-040): oscuro y claro con los mismos tokens.
- **Tema automático por hora del turno:** pasar a oscuro al empezar el turno noche y a claro en la mañana, según el
  horario de la residencia, salvo que la persona haya elegido uno. (S)
- **App de la cuidadora** (PWA) con notificaciones y la ficha del residente en la mano. (L)

### Familia
- **Resumen semanal** por correo o en la app: sueño, actividad, alertas, comparado con su propia semana anterior. (S)
- **Compartir con el médico:** PDF con tendencias de 30 días y eventos relevantes, con consentimiento explícito. (S)
- **Recordatorio de carga** cuando la batería baja y el reloj no se ha cargado a la hora de siempre. (S)
- **PWA instalable** con notificaciones y funcionamiento sin red para lo último que se vio. (M)
- **Invitar al círculo** con correo real y aceptación; hoy la invitación es simulada. (S)

### Accesibilidad y diseño
- Pruebas con lectores de pantalla reales (VoiceOver iOS, TalkBack, NVDA) y con personas mayores y cuidadoras; axe cubre
  cerca de un tercio de los problemas. (M)
- Revisión a 200 % y 400 % de zoom, `forced-colors` (alto contraste de Windows) y tamaños de texto del sistema. (S)
- **Gemelo navegable sin mouse:** lista de zonas con flechas (zona → residentes) sincronizada con la cámara, además de la
  tira de residentes. Descripción textual del estado del plano para lectores de pantalla. (M)
- Sonidos de alerta accesibles (patrón, no solo tono) y vibración en móvil. (S)
- Agregar la ficha de residente, el panel Plano y los traslados a la suite axe (hoy cubre 8 pantallas × 2 temas). (S)
- ~~Variante "vidrio de día"~~ — hecho (D-040): botón sol/luna en las barras y Apariencia en el perfil de ELEAM y en
  Ajustes de Familia. Pendiente: capturas del tema claro en la regresión visual por píxel. (S)
- **Gemelo más real:** sombras suaves de contacto bajo muebles y árboles, ventanas y puertas con marco en los muros,
  ciclo de luz según la hora virtual (atardecer al final del turno de tarde), y más tipos de mueble desde el editor
  (dejar que la residencia ubique camas y mesas). (M)
- **Editor del plano en el panel:** arrastrar zonas desde la grilla compacta al gemelo grande (hoy se edita en la
  grilla y el gemelo es vista previa), y deshacer/rehacer con historial visible. (M)
- **Explicadores con el tema nuevo:** las láminas de `public/explicadores/*.html` (anatomy, machine, teardown, anima,
  factory, SeeCode) siguen en el estilo claro anterior; regenerarlas con fondo bosque y acento lima, o enmarcarlas en
  una tarjeta clara a propósito. (M)
- Medir `backdrop-filter` en PCs de estación reales (GPU integrada vieja) con el gemelo abierto; si baja de 60 fps,
  `useBrillo` y el desenfoque se apagan con una clase en `<html>` según un benchmark corto al cargar. (S)

### Datos
- **Línea base personal:** comparar a cada persona con su propio patrón (sueño, pasos, FC en reposo) en vez de solo con
  umbrales fijos; los avisos de Familia ya hablan en ese tono. (L)
- Series de tiempo en TimescaleDB (o particiones de Postgres) con agregados continuos para 7/30 días y retención
  automática; hoy el seed simula días gruesos (D-008). (M)

---

## P2 · Producto

- **Cadenas de residencias:** panel multi-sitio para una dirección regional, con comparativas de tiempos de respuesta. (L)
- **Más fuentes:** Apple Watch nativo (no solo HealthKit en lote), Fitbit, Garmin, Withings, sensores de cama y de
  puerta. El adaptador puro + normalizador ya lo permite. (M cada uno)
- **Internacionalización:** el copy vive en componentes; extraerlo a catálogos (es-CL primero) antes de sumar es-MX o
  pt-BR. Los formatos ya pasan por `Intl`. (M)
- **Facturación** de Conexión Familia y planes de residencia (hoy los planes son configuración). (M)
- **API para socios** (fichas clínicas, sistemas de enfermería) con webhooks de alertas. (L)
- **Editor de plano** con importación desde un plano en PDF o imagen (trazado asistido) y beacons arrastrables. (L)

---

## Deuda técnica conocida

| Tema | Detalle | Esfuerzo |
|---|---|---|
| Explicador `reloj-4g` sin red | Carga three.js desde CDN porque el kit de la skill `machine` apunta a three 0.170 y la app usa 0.187 (D-032). Copiar la versión exacta a `public/vendor` y apuntar el import ahí. | S |
| Película del explicador de caídas | `teardown` puede grabar un video de 60 fps con música; no se hizo porque el render por software tarda ~10 s por cuadro. Grabarla en una máquina con GPU. | S |
| Simulación de dotación | El explicador `factory` libera alertas a intervalo fijo (takt); con llegadas de Poisson y ráfagas nocturnas (caídas en cadena) la espera sería más realista. | S |
| TinyCharts | El statechart de alertas quedó como borrador por licencia no comercial (D-033). Con licencia comercial, publicarlo en `/explica/ciclo-alerta` junto al de SeeCode. | S |
| React Compiler | Las reglas de ESLint del compilador ya pasan en cero; activar `babel-plugin-react-compiler` y quitar los `useMemo`/`memo` manuales que sobren. | S |
| Chunk de three.js | 959 KB sin comprimir. Revisar qué trae drei (solo se usan `CameraControls` e `Instances`) y si conviene `three/webgpu` más adelante. | S |
| Formularios | Validación duplicada entre cliente y servidor; compartir esquemas (Pydantic → JSON Schema → zod generado). | M |
| Tipos de la API | `lib/tipos.ts` se escribe a mano; generarlo desde el OpenAPI de FastAPI para que no se desfasen. | S |
| Textos en componentes | Centralizar el copy repetido (estados, reglas, alcances ya están en `lib/formato.ts`; faltan toasts y vacíos). | S |
