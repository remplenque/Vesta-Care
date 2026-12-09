// Fig 7 · La noche, como una línea (skill "factory"). Genera public/explicadores/dotacion-turno.html.
// Construye la página con el build de la skill y después traduce su HUD al español de Chile.
// Cada reemplazo debe encontrar su texto: si la skill cambia, el script falla en vez de dejar inglés a medias.
// Uso: node scripts/explicadores/dotacion-turno.build.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SPEC = join(HERE, "dotacion-turno", "spec.js");
const OUT = join(HERE, "..", "..", "public", "explicadores", "dotacion-turno.html");
const SKILL = process.env.FACTORY_SKILL ?? join(homedir(), ".claude", "skills", "factory");

execFileSync("node", [join(SKILL, "scripts", "build.mjs"), SPEC, OUT], { stdio: "inherit" });

const ES = [
  ['<html lang="en">', '<html lang="es-CL">'],
  ["click a station to change it &nbsp;·&nbsp; drag to orbit", "toca una estación para cambiarla &nbsp;·&nbsp; arrastra para girar"],
  ['<span class="fs-lab">Throughput</span>', '<span class="fs-lab">Tareas atendidas</span>'],
  ["<small>${esc(unit)} / day</small>", "<small>${esc(unit)} / noche</small>"],
  ["target ${fmt(plan.perDay)} / day", "meta ${fmt(plan.perDay)} / noche"],
  ['<span class="fs-lab">Takt</span>', '<span class="fs-lab">Llega una cada</span>'],
  ['<span class="fs-lab">WIP</span>', '<span class="fs-lab">Abiertas</span>'],
  ['<span class="fs-lab">Lead time</span>', '<span class="fs-lab">Hasta cerrar</span>'],
  ['style="margin-bottom:9px">Bottleneck</div>', 'style="margin-bottom:9px">Cuello de botella</div>'],
  ['id="fs-bn">measuring</div>', 'id="fs-bn">midiendo</div>'],
  [
    '<span style="--c:var(--fs-busy)">busy</span><span style="--c:var(--fs-block)">blocked</span><span style="--c:var(--fs-starve)">starved</span><span style="--c:var(--fs-down)">down</span>',
    '<span style="--c:var(--fs-busy)">ocupada</span><span style="--c:var(--fs-block)">bloqueada</span><span style="--c:var(--fs-starve)">sin tareas</span><span style="--c:var(--fs-down)">detenida</span>',
  ],
  ['data-a="close">close</button>', 'data-a="close">cerrar</button>'],
  ["<label>Machines</label>", "<label>Personas</label>"],
  ['title="no more floor space"', 'title="no caben más en el turno"'],
  ["<output>${fmt(capDay)}/d</output>", "<output>${fmt(capDay)}/noche</output>"],
  ["<label>Cycle time</label>", "<label>Tiempo por tarea</label>"],
  ["<label>Buffer</label>", "<label>Cola máxima</label>"],
  [
    "`Forecast, 3 production days, same engine: <b>${fmt(r.perDay)}</b> ${esc(unit)}/day, bottleneck <b>",
    "`Pronóstico de 3 noches, mismo motor: <b>${fmt(r.perDay)}</b> ${esc(unit)}/noche; cuello de botella <b>",
  ],
  ["'Forecasting…'", "'Calculando…'"],
  ["`day ${c.day} · ", "`noche ${c.day} · "],
  [" · shift ${c.shift}`", "`"],
  ["`last ${fmt(span / 60)} min` : 'last 4 h'", "`últimos ${fmt(span / 60)} min` : 'últimas 4 h'"],
  ["% of target`", "% de la meta`"],
  ["% busy · ", "% ocupada · "],
  ["% down · ", "% detenida · "],
  ["'machines' : 'machine'", "'personas' : 'persona'"],
  ["/day x ${fmt(st.ct)} s", "/noche x ${fmt(st.ct)} s"],
  ["Math.round(v).toLocaleString('en-US')", "Math.round(v).toLocaleString('es-CL')"],
  ["return v.toFixed(1).replace(/\\.0$/, '')", "return v.toFixed(1).replace(/\\.0$/, '').replace('.', ',')"],
  ["return v.toFixed(2).replace(/0+$/, '').replace(/\\.$/, '')", "return v.toFixed(2).replace(/0+$/, '').replace(/\\.$/, '').replace('.', ',')"],
];

let html = readFileSync(OUT, "utf8");
const faltan = [];
for (const [en, es] of ES) {
  if (!html.includes(en)) faltan.push(en);
  else html = html.split(en).join(es);
}
if (faltan.length) {
  console.error("No encontré estos textos en la página de la skill:\n  " + faltan.join("\n  "));
  process.exit(1);
}
writeFileSync(OUT, html);
console.log(`traducida ${OUT} (${ES.length} reemplazos)`);
