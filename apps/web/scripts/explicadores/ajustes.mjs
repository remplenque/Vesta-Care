// Último paso de los explicadores: deja en español, sin descargas de terceros y legibles en el teléfono los HTML que
// generan los kits. Es idempotente: se puede correr las veces que haga falta.
// Uso: node scripts/explicadores/ajustes.mjs
//
// lib/three-0.170.js es three@0.170.0 más los complementos que usa el kit, empaquetado con esbuild (ESM, minificado).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "public", "explicadores");

/** Cada reemplazo tiene que calzar (o estar ya hecho): si el kit cambia, avisa en vez de dejar algo a medias. */
function editar(archivo, cambios) {
  const ruta = join(DIR, archivo);
  let s = readFileSync(ruta, "utf8");
  for (const [de, a] of cambios) {
    if (s.includes(de)) s = s.replaceAll(de, a);
    else if (!s.includes(a)) throw new Error(`${archivo}: no aparece ${JSON.stringify(de.slice(0, 80))}`);
  }
  writeFileSync(ruta, s);
  console.log("ok", archivo);
}
/** Estilos propios al final del <head>, marcados para no repetirlos. */
function estilos(archivo, css) {
  const ruta = join(DIR, archivo);
  const s = readFileSync(ruta, "utf8").replace(/<style id="vesta-ajustes">[\s\S]*?<\/style>/, "");
  // El primer </head> real: los kits llevan otra plantilla HTML dentro de su propio código.
  const i = s.indexOf("</head>");
  writeFileSync(ruta, `${s.slice(0, i)}<style id="vesta-ajustes">${css}</style>${s.slice(i)}`);
  console.log("ok", archivo, "(estilos)");
}

// ---------------------------------------------------------------- reloj: motor 3D propio en vez de un CDN
const ADDONS = [
  "controls/OrbitControls.js",
  "postprocessing/EffectComposer.js",
  "postprocessing/RenderPass.js",
  "postprocessing/GTAOPass.js",
  "postprocessing/UnrealBloomPass.js",
  "postprocessing/OutputPass.js",
  "postprocessing/ShaderPass.js",
  "loaders/RGBELoader.js",
  "geometries/RoundedBoxGeometry.js",
  "shaders/HorizontalBlurShader.js",
  "shaders/VerticalBlurShader.js",
  "utils/BufferGeometryUtils.js",
];
const LIB = "/explicadores/lib/three-0.170.js";
editar("reloj-4g.html", [
  [
    `  "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"
`,
    `  "three": "${LIB}",
${ADDONS.map((a) => `  "three/addons/${a}": "${LIB}"`).join(",\n")}
`,
  ],
  // Las letras llegan cuando puedan: sin internet, la página no espera por ellas.
  [`&display=swap" rel="stylesheet">`, `&display=swap" rel="stylesheet" media="print" onload="this.media='all'">`],
  // En el teléfono los números van abajo: el reloj sube para que no lo tapen.
  [
    "this.camera.setViewOffset(innerWidth, innerHeight, -(v.frameX ?? 0) * innerWidth, 0, innerWidth, innerHeight)",
    "this.camera.setViewOffset(innerWidth, innerHeight, innerWidth <= 760 ? 0 : -(v.frameX ?? 0) * innerWidth, innerWidth <= 760 ? innerHeight * 0.24 : 0, innerWidth, innerHeight)",
  ],
]);
// La barra «/machine …» es la instrucción con que se generó la pieza: a quien la mira no le dice nada.
estilos(
  "reloj-4g.html",
  `
.lab-prompt,.lab-pills{display:none!important}
@media (max-width:760px){.lab-no,.lab-title{display:none}.lab-side{bottom:136px}.lab-metric{margin-top:0}}
@media (pointer:coarse){.lab-modes kbd{display:none}.lab-modes button{min-height:40px}}`,
);

// ---------------------------------------------------------------- diagramas: controles y avisos en español
const T = (en, es) => [en, es];
const DIAGRAMA = [
  T(`aria-label="Diagram controls"`, `aria-label="Controles del diagrama"`),
  T(`placeholder="Find node…" aria-label="Find node"`, `placeholder="Buscar…" aria-label="Buscar en el diagrama"`),
  T(`title="Previous step (←)" aria-label="Previous step"`, `title="Paso anterior (←)" aria-label="Paso anterior"`),
  T(`title="Next step (→)" aria-label="Next step"`, `title="Paso siguiente (→)" aria-label="Paso siguiente"`),
  T(`title="Replay animation">Replay<`, `title="Repetir la animación">Repetir<`),
  T(`title="Toggle motion">Live<`, `title="Animar o pausar">En vivo<`),
  T(`title="Trace a route: pick two nodes">Path<`, `title="Trazar una ruta: elige dos piezas">Ruta<`),
  T(`title="Highlight one kind">Lens<`, `title="Resaltar un tipo de pieza">Resaltar<`),
  T(`title="Overview map">Map<`, `title="Mapa general">Mapa<`),
  T(`title="Zoom out" aria-label="Zoom out"`, `title="Alejar" aria-label="Alejar"`),
  T(`title="Zoom in" aria-label="Zoom in"`, `title="Acercar" aria-label="Acercar"`),
  T(`title="Full screen (F)">Full screen<`, `title="Pantalla completa (F)">Pantalla completa<`),
  T(`title="Dark mode"><span class="sc-switch" aria-hidden="true"></span>Dark<`, `title="Modo oscuro"><span class="sc-switch" aria-hidden="true"></span>Oscuro<`),
  T(`aria-haspopup="true">Export<`, `aria-haspopup="true">Exportar<`),
  T(`>GIF (animated)<`, `>GIF (animado)<`),
  T(`>SVG (vector)<`, `>SVG (vectorial)<`),
  T(`>Copy PNG<`, `>Copiar PNG<`),
  T(`<summary>Sources (`, `<summary>Fuentes (`),
  T(`<h4>Sources</h4>`, `<h4>Fuentes</h4>`),
  T(`textContent = on ? 'Live' : 'Still'`, `textContent = on ? 'En vivo' : 'En pausa'`),
  T("`Step ${stepAt} of ${maxStep}, the end. ◀ goes back, Replay animates.` : `Step ${stepAt} of ${maxStep}. ▶ or → for next.`", "`Paso ${stepAt} de ${maxStep}, el final. ◀ vuelve, Repetir anima.` : `Paso ${stepAt} de ${maxStep}. ▶ o → para seguir.`"),
  T("`Focus: ${label(id)}. ${rel.length} connection${rel.length === 1 ? '' : 's'}. Shift-click another node for a route. Esc closes.`", "`${label(id)}: ${rel.length} ${rel.length === 1 ? 'conexión' : 'conexiones'}. Mayús + clic en otra pieza traza una ruta. Esc cierra.`"),
  T(`data-act="close" aria-label="Close"`, `data-act="close" aria-label="Cerrar"`),
  T(`data-act="copy">Copy link<`, `data-act="copy">Copiar enlace<`),
  T(`textContent = 'Copied'`, `textContent = 'Copiado'`),
  T(`<h4>Reach</h4>`, `<h4>Alcance</h4>`),
  T(`>Upstream <b>`, `>Antes <b>`),
  T(`>Downstream <b>`, `>Después <b>`),
  T("<h4>Outgoing · ", "<h4>Salen · "),
  T("<h4>Incoming · ", "<h4>Llegan · "),
  T("`${wanted === 'down' ? 'Downstream' : 'Upstream'} of ${label(id)}: ${r.count} node${r.count === 1 ? '' : 's'} across ${r.hops} hop${r.hops === 1 ? '' : 's'}.`", "`${wanted === 'down' ? 'Después' : 'Antes'} de ${label(id)}: ${r.count} ${r.count === 1 ? 'pieza' : 'piezas'} en ${r.hops} ${r.hops === 1 ? 'paso' : 'pasos'}.`"),
  T("`No route from ${label(a)} to ${label(b)}.`", "`No hay ruta de ${label(a)} a ${label(b)}.`"),
  T(`class="is-primary">▶ Play<`, `class="is-primary">▶ Recorrer<`),
  T(`aria-label="Previous stop"`, `aria-label="Parada anterior"`),
  T(`aria-label="Next stop"`, `aria-label="Parada siguiente"`),
  T(`data-act="overview">Overview<`, `data-act="overview">Ver todo<`),
  T("Route: ${journey.ids.map(label).join(' → ')}. Press Play or → to walk it.", "Ruta: ${journey.ids.map(label).join(' → ')}. Recorrer o → para avanzar."),
  T(`'❚❚ Pause' : index >= ids.length - 1 ? '↻ Replay' : '▶ Play'`, `'❚❚ Pausar' : index >= ids.length - 1 ? '↻ Repetir' : '▶ Recorrer'`),
  T("`Stop ${j + 1} of ${journey.ids.length}: ", "`Parada ${j + 1} de ${journey.ids.length}: "),
  T("`Journey complete: ", "`Recorrido completo: "),
  T(`'Path: click the start node.'`, `'Ruta: elige la pieza de inicio.'`),
  T("`Path from ${label(id)}: now click the end node.`", "`Ruta desde ${label(id)}: ahora elige la de llegada.`"),
  T("`Lens: ${name} (${ns.size} node${ns.size === 1 ? '' : 's'}). Choose it again to clear.`", "`${name}: ${ns.size} ${ns.size === 1 ? 'pieza' : 'piezas'}. Elígelo otra vez para quitarlo.`"),
  T("`${found.length} match${found.length === 1 ? '' : 'es'}${found.length ? ', Enter to focus' : ''}`", "`${found.length} ${found.length === 1 ? 'resultado' : 'resultados'}${found.length ? ', Enter para verlo' : ''}`"),
  T(`on ? 'Exit full screen' : 'Full screen'`, `on ? 'Salir de pantalla completa' : 'Pantalla completa'`),
  T(`'Full screen: Esc or F to exit'`, `'Pantalla completa: Esc o F para salir'`),
  T(`'Export failed: '`, `'No se pudo exportar: '`),
  T(`'PNG copied to clipboard.'`, `'PNG copiado.'`),
  T(`{ focal: 'Focal', backend: 'Service', store: 'Store', external: 'External', input: 'Input', optional: 'Optional', security: 'Security', muted: 'Context',`, `{ focal: 'Central', backend: 'Servicio', store: 'Datos', external: 'Externo', input: 'Entrada', optional: 'Opcional', security: 'Seguridad', muted: 'Contexto',`),
  T(`{ default: 'Call / flow', primary: 'Primary path', link: 'HTTP / API', async: 'Async', return: 'Return', muted: 'Secondary', rel: 'Relation',`, `{ default: 'Flujo', primary: 'Camino principal', link: 'HTTP / API', async: 'En diferido', return: 'Respuesta', muted: 'Secundario', rel: 'Relación',`),
  // Parte con el tema de Vesta (el mismo origen comparte la preferencia) en vez del tema del sistema.
  T(
    `let theme = params.get('theme') || store.get('theme') || 'auto';`,
    `let theme = params.get('theme') || (() => { try { return { claro: 'light', oscuro: 'dark' }[localStorage.getItem('vesta-tema')]; } catch (e) { return null; } })() || store.get('theme') || 'auto';`,
  ),
  // Exportar en GIF o video: las librerías van en lib/, no en un CDN (D-066).
  T("https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js", "/explicadores/lib/gifenc-1.0.3.js"),
  T("https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.mjs", "/explicadores/lib/mp4-muxer-5.2.2.js"),
  T("https://cdn.jsdelivr.net/npm/webm-muxer@5.1.4/build/webm-muxer.mjs", "/explicadores/lib/webm-muxer-5.1.4.js"),
];
editar("arquitectura.html", [...DIAGRAMA, T("/ws/orgs/{org}?token=", "/ws/orgs/{org} (cookie de sesión)")]);
editar("ciclo-alerta.html", DIAGRAMA);

// ---------------------------------------------------------------- teléfono: nada encimado ni fuera del marco
const LAMINA = `
@media (max-width:560px){
.iso-plate{padding-bottom:86px}
.iso-plate-corner{white-space:normal;line-height:1.35;max-width:100%}
.iso-plate-corner[data-corner="hint"]{bottom:34px}
.iso-plate-corner[data-corner="readout"]{left:0;right:auto;text-align:left}
}`;
estilos("como-funciona.html", LAMINA);
estilos("pulso-optico.html", `${LAMINA}\n@media (pointer:coarse){.iso-plate-corner[data-corner="hint"]{display:none}}`);
estilos(
  "deteccion-caidas.html",
  `
@media (max-width:820px){
.vc-tour{top:10px;max-width:calc(100% - 28px);white-space:nowrap;letter-spacing:.6px;font-size:9px}
.vc-cab{top:48px}.vc-cab h1{font-size:18px;margin:6px 0 0}
.vc-etapas{top:112px;left:10px;right:10px;display:grid;grid-template-columns:repeat(4,1fr)}
.vc-etapas li{padding:30px 6px 6px;font-size:12px;line-height:1.25;text-align:center}
.vc-etapas li::before{left:50%;top:6px;transform:translateX(-50%)}
}`,
);
estilos("dotacion-turno.html", `.fs-prompt{display:none!important}.fs-corner.bl{color:var(--fs-ink)}\n@media (max-width:860px){.fs-corner.tr,.fs-corner.br{display:none!important}}`);
