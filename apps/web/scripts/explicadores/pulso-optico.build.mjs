// Fig 6 · El pulso, con luz (skill "anima", anatomía literal). Genera public/explicadores/pulso-optico.html.
// Un corte de la piel de la muñeca bajo la tapa del reloj: la luz verde de un LED entra a la dermis, parte la absorbe la
// sangre y el resto vuelve al fotodiodo. Con cada latido la arteriola se ensancha, absorbe un poco más y la señal baja:
// esa onda pequeña (≈1,4 % de la luz que vuelve) es el pulso.
// Escala: 1 unidad = 20 µm (unitsPerMicron = 0,05). Grosores de capas con fuente; la tapa del reloj y la arteriola son esquemáticas.
// Uso: node scripts/explicadores/pulso-optico.build.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "./kit/iso-kit.mjs";
import { kitScript } from "./kit/inline-kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "..", "public", "explicadores", "pulso-optico.html");
const WIDTH = 640;
const HEIGHT = 380;
const UM = 0.05; // unidades por micrómetro

// ---------------------------------------------------------------- biología (con fuente, ver FUENTES)
const EPIDERMIS = 100 * UM; // 0,1 mm [2]
const DERMIS = 1200 * UM; // ~1,2 mm en la muñeca [4]
const HIPODERMIS = 600 * UM; // se muestra solo una parte
const MODELO = { ppm: 72, acdc: 0.014, onda: 525 }; // AC/DC típico 1,4 % [3]; luz verde 525 nm [1]

const X0 = -150, X1 = 150, Y0 = -55, Y1 = 55;
const Z_EPI = 0, Z_DER = -EPIDERMIS, Z_HIP = -EPIDERMIS - DERMIS, Z_FONDO = Z_HIP - HIPODERMIS;
const TAPA_H = 16;
const LED_X = -75, FD_X = 25; // separación LED–fotodiodo ≈ 2 mm [1]
const ART = { x: -25, z: Z_DER - 42, r: 4 }; // arteriola dérmica, esquemática
const block = (x0, x1, z0, z1, r = 0) => ({ plan: { x: x0, y: Y0, w: x1 - x0, d: Y1 - Y0, r }, z: z0, h: z1 - z0 });

const P = k.fitProjection(k.boxCorners({ x: X0, y: Y0, w: X1 - X0, d: Y1 - Y0, r: 0 }, Z_FONDO, TAPA_H + 2), WIDTH, HEIGHT, { pad: 30, azimuth: 28, elevation: 24 });
const at = (p) => k.iso(p, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (pts, style) => k.dotsSvg(pts, style);
const cara = (pts) => `M${pts.map((p) => at([p[0], Y1, p[1]]).map((v) => v.toFixed(1)).join(" ")).join("L")}`; // polilínea en la cara de corte (y = Y1)

// ---------------------------------------------------------------- piel
function piel() {
  const out = [`<path class="iso-halo" d="${k.haloOf({ x: X0, y: Y0, w: X1 - X0, d: Y1 - Y0, r: 0 }, Z_FONDO, 4, P)}"/>`];
  const hip = block(X0, X1, Z_FONDO, Z_HIP), der = block(X0, X1, Z_HIP, Z_DER), epi = block(X0, X1, Z_DER, Z_EPI);
  out.push(`<g class="vc-hip">${S(k.slabOf(hip.plan, hip.z, hip.h, P, 1), { tone: "lo" })}</g>`);
  out.push(`<g class="vc-der">${S(k.slabOf(der.plan, der.z, der.h, P, 1), { tone: "mid" })}</g>`);
  out.push(`<g class="vc-epi">${S(k.slabOf(epi.plan, epi.z, epi.h, P, 1), { tone: "hi" })}</g>`);
  // lóbulos de grasa en el corte de la hipodermis
  const lobulos = [];
  for (let i = 0; i < 9; i++) lobulos.push(k.sideRing([X0 + 18 + i * 33, Y1, Z_FONDO + 15 + (i % 2) * 6], 11 + (i % 3), "y", P, 24));
  out.push(L(lobulos.join(""), { tone: "faint" }));
  // papilas dérmicas: la línea ondulada entre epidermis y dermis, sobre el corte
  const papilas = [];
  for (let x = X0; x <= X1; x += 2) papilas.push([x, Z_DER + 1.6 * Math.sin((x - X0) / 9)]);
  out.push(`<path class="iso-line" data-tone="mid" data-free="end" d="${cara(papilas)}"/>`);
  // capilares en asa dentro de cada papila
  const asas = [];
  for (let x = X0 + 14; x < X1 - 6; x += 28) asas.push(cara([[x - 2, Z_DER - 9], [x - 2, Z_DER - 1], [x + 2, Z_DER - 1], [x + 2, Z_DER - 9]]));
  out.push(`<path class="iso-line vc-capilar" d="${asas.join("")}"/>`);
  // plexo vascular superficial: las asas nacen y terminan en él
  out.push(`<path class="iso-line vc-capilar" data-free="end" d="${cara([[X0, Z_DER - 9], [X1, Z_DER - 9]])}"/>`);
  // plexo venoso profundo (secciones pequeñas, fijas)
  out.push(`<g class="vc-vena">${[[-110, Z_HIP + 8, 2.6], [60, Z_HIP + 10, 3], [120, Z_HIP + 7, 2.2]].map(([x, z, r]) => `<path d="${k.sideRing([x, Y1, z], r, "y", P, 18)}Z"/>`).join("")}</g>`);
  // regla de escala de 1 mm sobre la cara lateral (x = X1)
  const t = [];
  for (let i = 0; i <= 5; i++) { const z = Z_EPI - i * 10; t.push(k.segment([X1, Y1 - 2, z], [X1, Y1 - (i % 5 === 0 ? 8 : 5), z], P)); }
  out.push(L(t.join(""), { tone: "mid" }));
  out.push(L(k.segment([X1, Y1 - 2, Z_EPI], [X1, Y1 - 2, Z_EPI - 50], P), { tone: "mid" }));
  return out.join("");
}

// ---------------------------------------------------------------- tapa del reloj (esquemática) con LED y fotodiodo
function tapa() {
  const out = [];
  const plan = { x: -120, y: Y0, w: 240, d: Y1 - Y0, r: 0 };
  out.push(`<g data-part="tapa">`);
  out.push(S(k.slabOf(plan, 0, TAPA_H, P, 1, 0.6), { tone: "mid", inner: L(k.sideSeam(plan, TAPA_H - 5, P, 1), { tone: "faint" }) }));
  for (const [x, w, cls] of [[LED_X, 14, "vc-led"], [FD_X, 16, "vc-fd"]]) {
    out.push(`<path class="${cls}" d="${cara([[x - w / 2, 0.2], [x + w / 2, 0.2], [x + w / 2, 6], [x - w / 2, 6]])}Z"/>`);
  }
  out.push(`<path class="iso-line" data-tone="lo" d="${cara([[-40, 0.4], [-10, 0.4]])}"/>`); // barrera óptica entre LED y fotodiodo
  out.push(D([at([-110, Y1, TAPA_H - 2.5]), at([110, Y1, TAPA_H - 2.5])], { size: 0.5 }));
  out.push(`</g>`);
  return out.join("");
}

// ---------------------------------------------------------------- caminos de la luz (en el plano de corte)
const banana = (x0, x1, prof, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [x0 + (x1 - x0) * u, -prof * Math.sin(Math.PI * u) ** 0.8]; });
const CAMINOS = [
  { pts: banana(LED_X + 3, FD_X - 4, 14), pasa: false },
  { pts: banana(LED_X + 1, FD_X - 2, 30), pasa: false },
  { pts: banana(LED_X, FD_X, 48), pasa: true }, // cruza la arteriola: este es el que «late»
  { pts: banana(LED_X - 2, FD_X + 3, 62), pasa: true },
];
const perdido = [[LED_X - 3, 0], [LED_X - 20, -22], [LED_X - 34, -40]]; // luz que se dispersa y no vuelve
function luz() {
  const out = CAMINOS.map((c, i) => `<path class="iso-line vc-foton" data-pasa="${c.pasa}" data-i="${i}" data-flow d="${cara(c.pts)}"/>`);
  out.push(`<path class="iso-line vc-foton vc-perdido" data-flow data-free="end" d="${cara(perdido)}"/>`);
  out.push(`<path data-part="arteriola" class="vc-arteriola" d="${k.sideRing([ART.x, Y1, ART.z], ART.r, "y", P, 28)}Z"/>`);
  out.push(D([at([LED_X, Y1, 0.2]), at([FD_X, Y1, 0.2])], { size: 0.6, tone: "hi" }));
  return out.join("");
}

const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label: "Corte de la piel de la muñeca bajo la tapa del reloj. De arriba a abajo: la tapa con un LED verde y un fotodiodo, la epidermis, la dermis con capilares y una arteriola, y la grasa de la hipodermis. La luz verde entra, se dispersa en la dermis y una parte vuelve al fotodiodo; con cada latido la arteriola se ensancha, absorbe más luz y la señal baja un poco.",
  body: [piel(), luz(), tapa()],
});

// ---------------------------------------------------------------- vida
const live = `
const P = ${JSON.stringify(P)};
const M = ${JSON.stringify(MODELO)};
const ART = ${JSON.stringify(ART)}, Y1 = ${Y1};
const stage = document.querySelector(".iso-stage");
const art = stage.querySelector('[data-part="arteriola"]');
const tapa = stage.querySelector('[data-part="tapa"]');
const pasan = [...stage.querySelectorAll('.vc-foton[data-pasa="true"]')];
const traza = document.querySelector("[data-traza]");
const readout = document.querySelector("[data-readout]");
const botones = [...document.querySelectorAll("[data-modo]")];
const still = matchMedia("(prefers-reduced-motion: reduce)");
const N = 240, hist = new Float32Array(N);
let modo = "reposo", ppm = M.ppm, fase = 0, t = 0, visible = false, frame = 0, last = 0, tour = true, idle = 0, h0 = 0;
const fmt = (n, d = 1) => n.toLocaleString("es-CL", { minimumFractionDigits: d, maximumFractionDigits: d });
// la onda del pulso en la muñeca: subida sistólica rápida, muesca dícrota y bajada lenta (forma típica de PPG)
const onda = (u) => Math.exp(-(((u - 0.16) / 0.07) ** 2)) + 0.35 * Math.exp(-(((u - 0.42) / 0.09) ** 2));
const ruido = (s) => { const x = Math.sin(s * 12.9898) * 43758.5453; return x - Math.floor(x) - 0.5; };
function paso(dt) {
  t += dt;
  fase = (fase + dt * ppm / 60) % 1;
  const p = onda(fase);
  const mov = modo === "movimiento" ? 1 : 0;
  const artefacto = mov * (0.05 * Math.sin(t * 7.3) + 0.03 * Math.sin(t * 17.1) + 0.02 * ruido(Math.floor(t * 30)));
  const luz = 1 - M.acdc * p + artefacto; // luz que vuelve al fotodiodo, relativa a la de reposo
  hist.copyWithin(0, 1); hist[N - 1] = luz;
  art.setAttribute("d", sideRing([ART.x, Y1, ART.z], ART.r * (1 + 0.22 * p), "y", P, 28) + "Z");
  pasan.forEach((n) => n.style.opacity = String(1 - 0.55 * p));
  tapa.setAttribute("transform", translateAlong(P, [0, 0, mov ? 2.2 + 2 * Math.sin(t * 7.3) : 0]));
  return { p, luz, mov };
}
function dibujar(s) {
  const lo = Math.min(...hist), hi = Math.max(...hist), rango = Math.max(hi - lo, 0.02);
  let d = "";
  for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 300, y = 6 + (1 - (hist[i] - lo) / rango) * 40; d += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1); }
  traza.setAttribute("d", d);
  const ac = (hi - lo) / ((hi + lo) / 2) * 100;
  const txt = s.mov ? "Mano en movimiento: lectura en pausa" : ppm + " lpm · AC/DC " + fmt(ac) + " % · " + M.onda + " nm";
  if (readout.textContent !== txt) readout.textContent = txt;
}
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60; last = now;
  if (tour) { idle += dt; if (idle > 6) { idle = 0; poner(modo === "reposo" ? "movimiento" : "reposo", false); } }
  dibujar(paso(dt));
  frame = visible && !still.matches ? requestAnimationFrame(tick) : 0;
}
const run = () => { if (!frame && visible && !still.matches) { last = 0; frame = requestAnimationFrame(tick); } };
function poner(m, deUsuario = true) {
  modo = m;
  botones.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === m)));
  if (deUsuario) { tour = false; clearTimeout(h0); h0 = setTimeout(() => { tour = !still.matches; idle = 0; run(); }, 9000); }
  if (still.matches) quieto(); else run();
}
function quieto() { for (let i = 0; i < N; i++) { fase = (i / N) * 3 % 1; const p = onda(fase); hist[i] = 1 - M.acdc * p + (modo === "movimiento" ? 0.05 * Math.sin(i / 3) : 0); } fase = 0.16; const p = onda(fase); art.setAttribute("d", sideRing([ART.x, Y1, ART.z], ART.r * (1 + 0.22 * p), "y", P, 28) + "Z"); dibujar({ p, mov: modo === "movimiento" }); }
botones.forEach((b) => b.addEventListener("click", () => poner(b.dataset.modo)));
stage.addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp" || e.key === "ArrowRight") ppm = Math.min(120, ppm + 4);
  else if (e.key === "ArrowDown" || e.key === "ArrowLeft") ppm = Math.max(48, ppm - 4);
  else if (e.key === "Enter" || e.key === " ") poner(modo === "reposo" ? "movimiento" : "reposo");
  else return;
  e.preventDefault(); stage.setAttribute("aria-valuenow", String(ppm)); stage.setAttribute("aria-valuetext", ppm + " latidos por minuto"); tour = false; if (still.matches) quieto();
});
new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; if (visible) run(); }, { rootMargin: "120px 0px" }).observe(stage);
still.addEventListener("change", () => (still.matches ? quieto() : run()));
for (let i = 0; i < N; i++) hist[i] = 1;
if (still.matches) { tour = false; quieto(); }
`;

const css = `
.iso[data-theme="light"]{
  --anatomy-page:#fafaf8;--anatomy-card:#ffffff;--anatomy-text:#5f6672;--anatomy-strong:#1f2328;--anatomy-muted:#8a8f98;
  --anatomy-paper:#ffffff;--anatomy-face:#ffffff;--anatomy-top:#ffffff;
  --anatomy-shade-0:#dcd8e4;--anatomy-shade-1:#e6e3ec;--anatomy-shade-2:#eeebf2;--anatomy-shade-3:#f5f3f8;
  --anatomy-hi:#2c2a36;--anatomy-mid:#8a8796;--anatomy-lo:#b9b5c4;--anatomy-faint:#dcd8e4;--anatomy-lit:#574b85;
  --anatomy-halo:#8a8496;--anatomy-dot:#4a4658;
}
body{font-family:Inter,ui-sans-serif,system-ui,sans-serif}
.vc-epi .iso-top{fill:#f6e4d8}.vc-epi .iso-shade{fill:#ecd3c3}
.vc-der .iso-top{fill:#f3d6cf}.vc-der .iso-shade[data-shade]{fill:#eecbc2}
.vc-hip .iso-top{fill:#f7ecc9}.vc-hip .iso-shade[data-shade]{fill:#f1e2b4}
.vc-capilar{stroke:#d46a6a;stroke-width:.8}
.vc-vena path{fill:#8c6f9e;stroke:#5f538f;stroke-width:.4}
.vc-arteriola{fill:#d46a6a;stroke:#a84848;stroke-width:.5}
.vc-led{fill:#4fbf74;stroke:#2f7d4a;stroke-width:.4}
.vc-fd{fill:#2c2a36;stroke:#1f2328;stroke-width:.4}
.vc-foton{stroke:#3fa765;stroke-width:1.1;stroke-dasharray:2 3.2;transition:opacity .12s linear}
.vc-perdido{opacity:.45}
.iso-line.vc-foton[data-flow]{animation:vc-fluye 1.1s linear infinite}
@keyframes vc-fluye{to{stroke-dashoffset:-10.4}}
.vc-controles{display:flex;gap:6px;justify-content:center;margin:2px 0 8px}
.vc-controles button{font:500 12.5px/1 Inter,system-ui,sans-serif;border:1px solid #dcd8e4;background:#fff;color:#1f2328;border-radius:999px;padding:7px 12px;cursor:pointer}
.vc-controles button[aria-pressed="true"]{background:#7c6fae;border-color:#7c6fae;color:#fff}
.vc-controles button:focus-visible,.iso-stage:focus-visible{outline:3px solid #b9b0d6;outline-offset:2px}
.vc-traza{display:block;width:min(420px,90%);height:56px;margin:0 auto 4px}
.vc-traza path{fill:none;stroke:#2c2a36;stroke-width:1.4;vector-effect:non-scaling-stroke}
.vc-traza text{font:10px Inter,system-ui,sans-serif;fill:#8a8f98}
.vc-pie{margin:0 0 6px;text-align:center;font-size:11.5px;color:#8a8f98}
.vc-fuentes{font-size:12px;color:#8a8f98;margin:10px 2px 0}
.vc-fuentes ol{margin:4px 0 0;padding-left:18px}
.iso-stage{outline:none;border-radius:12px}
@media (prefers-reduced-motion:reduce){.iso-line.vc-foton[data-flow]{animation:none}.vc-foton{transition:none}}
`;

const body = k.plateHtml({
  fig: "Fig 6",
  title: "El pulso, con luz",
  hint: "Flechas: cambia el pulso · Enter: mueve la mano",
  readout: `${MODELO.ppm} lpm · AC/DC 1,4 % · ${MODELO.onda} nm`,
  keys: [
    { mark: "green", label: "Luz verde de 525 nm: entra a la piel y una parte vuelve al fotodiodo [1]" },
    { mark: "red", label: "Sangre: con cada latido la arteriola se ensancha y absorbe un poco más" },
    { mark: "raised", label: "Capas de la piel: epidermis ≈ 0,1 mm [2], dermis ≈ 1–2 mm [4]" },
  ],
  caption:
    "Corte esquemático de la muñeca, 1 mm = 50 unidades del dibujo; la tapa del reloj y el tamaño de la arteriola no están a escala, y su ensanchamiento está exagerado para que se vea. La luz que vuelve cambia solo un 1–2 % con cada latido [3]: el reloj cuenta esas ondas para estimar el pulso. Si la mano se mueve, la tapa se separa de la piel, entra luz de afuera y la lectura se pone en pausa. Educativo, no es consejo médico: Vesta no diagnostica.",
  body: `<div class="iso-stage" tabindex="0" role="slider" aria-label="Corte de la muñeca con el sensor óptico. Flechas arriba y abajo cambian el pulso; Enter alterna mano quieta y en movimiento." aria-valuemin="48" aria-valuemax="120" aria-valuenow="${MODELO.ppm}" aria-valuetext="${MODELO.ppm} latidos por minuto">${svg}</div>
<div class="vc-controles" role="group" aria-label="Estado de la mano"><button data-modo="reposo" aria-pressed="true">Mano quieta</button><button data-modo="movimiento" aria-pressed="false">Mano en movimiento</button></div>
<svg class="vc-traza" viewBox="0 0 300 52" preserveAspectRatio="none" role="img" aria-label="Señal del fotodiodo en los últimos segundos, invertida: cada pico es un latido"><path data-traza d="M0 26L300 26"/></svg><p class="vc-pie">Señal del fotodiodo, invertida: cada pico es un latido.</p>`,
});

const fuentes = `<div class="vc-fuentes"><b>Fuentes</b><ol>
<li>Tamura T, Maeda Y, Sekine M, Yoshida M. Wearable photoplethysmographic sensors—past and present. <i>Electronics</i>. 2014;3(2):282–302. Luz verde (~525 nm) en la muñeca, separación LED–fotodiodo y artefactos de movimiento.</li>
<li>Sandby-Møller J, Poulsen T, Wulf HC. Epidermal thickness at different body sites. <i>Acta Derm Venereol</i>. 2003;83(6):410–413. Epidermis de ~0,1 mm.</li>
<li>Lima AP, Beelen P, Bakker J. Use of a peripheral perfusion index derived from the pulse oximetry signal as a noninvasive indicator of perfusion. <i>Crit Care Med</i>. 2002;30(6):1210–1213. Índice de perfusión (AC/DC) con mediana de 1,4 % en adultos sanos, medido en el dedo.</li>
<li>Oltulu P, Ince B, Kökbudak N, Findik S, Kiliç F. Measurement of epidermis, dermis, and total skin thicknesses from six different body regions. <i>Turk J Plast Surg</i>. 2018;26(2):56–61. Dermis de 1–2 mm según la zona.</li>
</ol></div>`;

writeFileSync(OUT, k.pageHtml({ title: "El pulso, con luz · Vesta", theme: "light", body: body + fuentes, script: kitScript() + live, width: 760 }).replace('<html lang="en">', '<html lang="es-CL">').replace("</style>", css + "</style>"));
console.log("wrote", OUT);
