// alerta.check.mjs: el statechart de alerta.mmd como máquina pequeña, revisado visitando cada estado alcanzable
// (búsqueda en anchura, copiada de tinycharts/assets/examples/kettle.check.mjs). Escribe alerta.json.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const NAME = fileURLToPath(import.meta.url).replace(/\.check\.mjs$/, "");
const MMD = readFileSync(NAME + ".mmd", "utf8"), BODY = MMD.slice(MMD.indexOf("stateDiagram"));
const TITLE = (MMD.match(/title:\s*"?([^"\n]+)"?/) || [, "Untitled"])[1];
const STATES = [...BODY.matchAll(/^\s*(\w+):\s/gm)].map(m => m[1]);
const ARROWS = [...BODY.matchAll(/^\s*(\w+|\[\*\])\s*-->\s*(\w+|\[\*\])(?::\s*(.+))?$/gm)].map(m => ({ from: m[1], to: m[2], label: (m[3] || "").trim() }));
const START_AT = ARROWS.find(a => a.from === "[*]").to;
const FINAL = new Set(ARROWS.filter(a => a.to === "[*]").map(a => a.from));

const START = { at: START_AT, vista: false, avisada: false };
const EFFECT = {
  "se levanta de noche": {},
  "el reloj siente el golpe": {},
  "alguien la toma": { set: { vista: true } },
  "pasan 3 minutos [nadie la tomó]": { when: s => !s.vista, set: { avisada: true } },
  "la directora llama al turno": { set: { vista: true } },
  "resolver [alguien la vio]": { when: s => s.vista },
};
const RULES = {
  "Nunca se cierra sin que alguien la vea": { says: "Una alerta solo se resuelve después de que una persona la tomó.", ok: s => s.at !== "resuelta" || s.vista, guard: "alguien la vio" },
};
const MUTANTS = {
  "alguien la vio": [{ from: "abierta", to: "resuelta", label: "cerrarla desde el panel sin ir" }],
};

for (const a of ARROWS.filter(a => a.from !== "[*]" && a.to !== "[*]")) if (!EFFECT[a.label]) throw new Error(`.mmd arrow "${a.from} --> ${a.to}: ${a.label}" has no EFFECT`);
for (const l of Object.keys(EFFECT)) if (!ARROWS.some(a => a.label === l)) throw new Error(`EFFECT "${l}" is not an arrow in the .mmd`);
function moves(s, mutant = "") {
  const m = [];
  for (const a of ARROWS) if (a.from === s.at && a.to !== "[*]") { const e = EFFECT[a.label]; if (!e.when || e.when(s)) m.push([a.label, { ...s, ...(e.set || {}), at: a.to }]); }
  for (const a of MUTANTS[mutant] || []) if (a.from === s.at) m.push([a.label, { ...s, ...(a.set || {}), at: a.to }]);
  return m;
}
const key = s => JSON.stringify(s);
function search(mutant) {
  const seen = new Map([[key(START), null]]), q = [START]; let steps = 0; const bad = {};
  while (q.length) { const s = q.shift();
    for (const [r, R] of Object.entries(RULES)) if (!R.ok(s) && !bad[r]) bad[r] = s;
    for (const [ev, t] of moves(s, mutant)) { steps++; if (!seen.has(key(t))) { seen.set(key(t), [s, ev]); q.push(t); } } }
  const trail = s => { const p = []; for (let c = s; seen.get(key(c)); c = seen.get(key(c))[0]) p.unshift(seen.get(key(c))[1]); return p; };
  return { states: seen.size, steps, seen, bad: Object.fromEntries(Object.entries(bad).map(([r, s]) => [r, trail(s)])) };
}
const ok = search();
if (Object.keys(ok.bad).length) throw new Error("a rule breaks as built: " + JSON.stringify(ok.bad));
const reached = new Set([...ok.seen.keys()].map(k => JSON.parse(k).at));
const missing = STATES.filter(s => !reached.has(s));
if (missing.length) throw new Error("never reached: " + missing.join(", "));
for (const k of ok.seen.keys()) { const s0 = JSON.parse(k); const f = [s0], v = new Set([k]); let done = false;
  while (f.length && !done) { const s = f.shift(); done = FINAL.has(s.at); for (const [, t] of moves(s)) if (!v.has(key(t))) { v.add(key(t)); f.push(t); } }
  if (!done) throw new Error("stuck: no way on from " + k); }
const rules = [{ rule: "Cada paso puede ocurrir y ninguno es un callejón", says: `Los ${STATES.length} estados se alcanzan desde el inicio y desde todos se puede llegar a «resuelta».`, path: `Se cumple: ${STATES.length} alcanzados, ninguno atascado.` },
  ...Object.entries(RULES).map(([rule, R]) => { const no = search(R.guard).bad[rule];
    if (!no) throw new Error(`adding the "${R.guard}" mutant does not break "${rule}"`);
    return { rule, says: R.says, path: `Sin la guarda «${R.guard}» se rompe en ${no.length} pasos: ${no.join(", ")}.` }; })];
const out = { title: TITLE, checked: `Revisados todos los estados alcanzables (${ok.states} estados, ${ok.steps} pasos). Las ${rules.length} reglas se cumplen.`, rules };
writeFileSync(NAME + ".json", JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
