// Fig 1 · Cómo funciona Vesta (skill "anatomy"). Genera public/explicadores/como-funciona.html.
// Una mesa de clasificación: cada dato del reloj es una ficha que viaja por una cinta, pasa por la
// compuerta de consentimiento y el peine de duplicados, cruza la barrera de reglas y llega al centro
// que la reparte a la pantalla del turno y al teléfono de la familia.
// Uso: node scripts/explicadores/como-funciona.build.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "./kit/iso-kit.mjs";
import { kitScript } from "./kit/inline-kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "..", "public", "explicadores", "como-funciona.html");

const WIDTH = 640;
const HEIGHT = 330;

// ---------------------------------------------------------------- modelo (los números que muestra la figura)
const MODELO = {
  velocidad: 46, // unidades/s de la cinta (solo animación)
  xInicio: -116,
  xCompuerta: -56,
  xPeine: -30,
  xBarrera: 25,
  xCentro: 118,
  latencia4g: [1.1, 3.3], // s, p50 ≈ 2 s medido por el simulador (sim/estado)
  latenciaLote: [6, 24], // min, Health Connect sincroniza en lote
  cadencia4g: 1.15, // s entre fichas del reloj 4G
  cadenciaLote: 10, // s entre lotes del teléfono
};
const SECUENCIA = ["fc", "fc", "pasos", "ubicacion", "fc", "duplicado", "fc", "pasos", "spo2", "fc", "bateria", "duplicado"];

// ---------------------------------------------------------------- mundo
const PLATE = { x: -172, y: -72, w: 344, d: 144, r: 10 };
const PLATE_H = 10;
const FOOT_H = 5;
const BELT = { x: -122, y: -6, w: 238, d: 12, r: 2 };
const RULER = { x: -6, y: 15, w: 112, d: 6, r: 1 };
const TRAY = { x: -68, y: 14, w: 50, d: 30, r: 4 };
const PORTAL_X = -74;
const CAB = { x: -4, y: -56, w: 58, d: 26, r: 3 };
const CAB_H = 22;
const LAMPS = [
  { regla: "R01", x: 6 },
  { regla: "R02", x: 19 },
  { regla: "R05", x: 32 },
  { regla: "R08", x: 45 },
];
const HUB = [132, 0];
const HUB_R = 15;
const MON = { x: 112, y: -66, w: 54, d: 7, r: 1.5 };
const MON_Z = [16, 46];
const FON = { x: 128, y: 26, w: 18, d: 32, r: 4 };
const FON_Z = 7;
const WATCH = { x: -160, y: -9, w: 18, d: 18, r: 5 };
const WATCH_Z = 8;
const PHONE = { x: -158, y: -60, w: 16, d: 28, r: 3.5 };
const PHONE_Z = 7;

const P = k.fitProjection(
  [...k.boxCorners(PLATE, -PLATE_H - FOOT_H, 0), [PORTAL_X, 0, 42], [MON.x + MON.w, MON.y, MON_Z[1] + 2], [MON.x, MON.y, MON_Z[1] + 2]],
  WIDTH,
  HEIGHT,
  { pad: 26, azimuth: 40 },
);

const at = (p) => k.iso(p, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (pts, style) => k.dotsSvg(pts, style);
const byDepth = (pts) => [...pts].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));
const poly = (pts) => `M${pts.map((p) => at(p).map((v) => v.toFixed(1)).join(" ")).join("L")}Z`;

// ---------------------------------------------------------------- piezas estáticas
function base() {
  const out = [`<path class="iso-halo" d="${k.haloOf(PLATE, -PLATE_H - FOOT_H, PLATE_H, P)}"/>`];
  for (const [x, y] of byDepth(k.corners(PLATE, 24))) {
    out.push(S(k.cylinder(x, y, 7.5, -PLATE_H - FOOT_H, 1.6, P, 28), { tone: "lo" }));
    out.push(S(k.cylinder(x, y, 5.8, -PLATE_H - FOOT_H + 1.6, FOOT_H - 1.6, P, 28), { tone: "mid" }));
  }
  out.push(S(k.slabOf(PLATE, -PLATE_H, PLATE_H, P, 8, 1.6), { tone: "mid", inner: L(k.sideSeam(PLATE, -PLATE_H / 2, P, 8), { tone: "faint" }) }));
  out.push(L(k.planOutline(k.insetPlan(PLATE, 5), 0, P), { tone: "faint" }));
  const screws = k.corners(PLATE, 10);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.2, 0, P, 16)).join(""), { tone: "lo" }));
  out.push(D(screws.map(([x, y]) => at([x, y, 0])), { size: 0.5 }));
  // placa de identificación con tres líneas de texto grabado
  const label = { x: -150, y: 46, w: 54, d: 16, r: 1.5 };
  out.push(S(k.slabOf(label, 0, 0.6, P, 3), { tone: "lo", crease: "none" }));
  out.push(k.faceTextSvg(k.topMatrix([label.x + 4, label.y + 6], 0.6, P, "x"), "VESTA · MESA DE DATOS", { size: 2.6, tone: "mid" }));
  for (const [i, w] of [[0, 40], [1, 30]]) out.push(L(k.lineOnTop([label.x + 4, label.y + 9.5 + i * 3], [label.x + 4 + w, label.y + 9.5 + i * 3], 0.6, P), { tone: "faint", free: true }));
  out.push(D([[label.x + 2, label.y + 2], [label.x + label.w - 2, label.y + 2], [label.x + 2, label.y + label.d - 2], [label.x + label.w - 2, label.y + label.d - 2]].map(([x, y]) => at([x, y, 0.6])), { size: 0.4 }));
  return out.join("");
}

function cinta() {
  const out = [];
  // rodillos extremos y cinta
  for (const x of [BELT.x - 4, BELT.x + BELT.w]) out.push(S(k.slabOf({ x, y: BELT.y - 4, w: 4, d: BELT.d + 8, r: 1.2 }, 0, 6, P, 3, 0.4), { tone: "mid" }));
  out.push(S(k.slabOf(BELT, 0, 3, P, 3, 0.4), { tone: "lo" }));
  // juntas de la cinta: líneas transversales que terminan en sus bordes
  const juntas = [];
  for (let x = BELT.x + 8; x < BELT.x + BELT.w - 4; x += 8) juntas.push(k.lineOnTop([x, BELT.y], [x, BELT.y + BELT.d], 3, P));
  out.push(L(juntas.join(""), { tone: "faint" }));
  // rieles laterales
  for (const y of [BELT.y - 4, BELT.y + BELT.d]) {
    out.push(S(k.slabOf({ x: BELT.x, y, w: BELT.w, d: 4, r: 1 }, 0, 5, P, 3, 0.4), { tone: "mid" }));
    out.push(D([BELT.x + 10, 0, BELT.x + BELT.w - 10].map((x) => at([x, y + 2, 5])), { size: 0.4 }));
  }
  // regla con marcas cada 5, mayor cada 25
  out.push(S(k.slabOf(RULER, 0, 0.6, P, 3), { tone: "lo", crease: "none" }));
  const t = k.topTicks(RULER.x + 3, RULER.x + RULER.w - 3, 5, 5, RULER.y + 0.6, 0.6, [1.8, 3.4], P);
  out.push(L(t.minor, { tone: "lo" }), L(t.major, { tone: "mid" }));
  return out.join("");
}

function fuentes() {
  const out = [];
  // teléfono (Health Connect) sobre su atril, atrás
  out.push(`<path class="iso-halo" d="${k.haloOf(PHONE, 0, PHONE_Z, P)}" style="filter:blur(4px)"/>`);
  out.push(S(k.slabOf({ x: PHONE.x + 2, y: PHONE.y + 4, w: PHONE.w - 4, d: PHONE.d - 8, r: 2 }, 0, PHONE_Z - 2, P, 3, 0.4), { tone: "mid" }));
  out.push(S(k.slabOf(PHONE, PHONE_Z - 2, 2, P, 6, 0.6), { tone: "hi" }));
  out.push(`<path class="vc-pantalla" d="${poly([[PHONE.x + 2, PHONE.y + 3, PHONE_Z], [PHONE.x + PHONE.w - 2, PHONE.y + 3, PHONE_Z], [PHONE.x + PHONE.w - 2, PHONE.y + PHONE.d - 5, PHONE_Z], [PHONE.x + 2, PHONE.y + PHONE.d - 5, PHONE_Z]])}"/>`);
  out.push(L(k.ring(PHONE.x + PHONE.w / 2, PHONE.y + PHONE.d - 2.4, 1.1, PHONE_Z, P, 12), { tone: "lo" }));
  // reloj 4G en su cuna, a la izquierda
  out.push(S(k.slabOf({ x: WATCH.x - 2, y: WATCH.y - 4, w: WATCH.w + 4, d: WATCH.d + 8, r: 3 }, 0, 4, P, 4, 0.5), { tone: "mid" }));
  out.push(L(k.planOutline(k.insetPlan({ x: WATCH.x - 2, y: WATCH.y - 4, w: WATCH.w + 4, d: WATCH.d + 8, r: 3 }, 2), 4, P, 4), { tone: "faint" }));
  for (const y of [WATCH.y - 14, WATCH.y + WATCH.d]) out.push(S(k.slabOf({ x: WATCH.x + 3, y, w: WATCH.w - 6, d: 14, r: 2 }, 4, 2, P, 3, 0.3), { tone: "lo" }));
  out.push(D([[WATCH.x + WATCH.w / 2, WATCH.y + WATCH.d + 8], [WATCH.x + WATCH.w / 2, WATCH.y + WATCH.d + 11]].map(([x, y]) => at([x, y, 6])), { size: 0.45, tone: "lo" }));
  out.push(`<g class="vc-reloj">${S(k.slabOf(WATCH, 4, WATCH_Z - 4, P, 8, 0.8), { tone: "hi", lit: true })}</g>`);
  out.push(`<path class="vc-pantalla" d="${k.planOutline(k.insetPlan(WATCH, 2.6), WATCH_Z, P, 8)}"/>`);
  out.push(L(k.ring(WATCH.x + WATCH.w / 2, WATCH.y + WATCH.d / 2, 3.4, WATCH_Z, P, 24), { tone: "mid" }));
  // corona y botón SOS en el costado +x
  out.push(S(k.cylinder(WATCH.x + WATCH.w + 1.4, WATCH.y + 6, 1.6, 5, 2.2, P, 14), { tone: "mid" }));
  out.push(`<g class="vc-sos">${S(k.cylinder(WATCH.x + WATCH.w + 1.2, WATCH.y + 12.5, 1.9, 5, 2.4, P, 16), { tone: "hi" })}</g>`);
  // tolva al inicio de la cinta
  const tolva = { x: BELT.x - 10, y: -12, w: 10, d: 24, r: 2 };
  out.push(S(k.slabOf(tolva, 0, 9, P, 3, 0.5), { tone: "mid" }));
  out.push(L(k.planOutline(k.insetPlan(tolva, 2), 9, P, 3), { tone: "lo" }));
  return out.join("");
}

function compuertaAtras() {
  const out = [];
  out.push(S(k.cylinder(PORTAL_X, -16, 2.6, 0, 36, P, 18), { tone: "mid" }));
  out.push(L(k.sideArc(PORTAL_X, -16, 2.6, 12, P, 10), { tone: "faint" }));
  // empujadores (consentimiento y duplicados), detrás de la cinta, sobre su guía
  for (const x of [MODELO.xCompuerta, MODELO.xPeine]) {
    out.push(S(k.slabOf({ x: x - 7, y: -24, w: 14, d: 10, r: 1.5 }, 0, 6, P, 3, 0.4), { tone: "mid" }));
    out.push(S(k.cylinder(x, -21, 1.2, 6, 2, P, 12), { tone: "lo" }));
  }
  // bandeja de descarte (delante de la cinta)
  out.push(S(k.slabOf(TRAY, 0, 3, P, 6, 0.6), { tone: "mid" }));
  out.push(L(k.planOutline(k.insetPlan(TRAY, 2.5), 3, P, 6), { tone: "lo" }));
  out.push(D(k.corners(TRAY, 4).map(([x, y]) => at([x, y, 3])), { size: 0.4 }));
  return out.join("");
}

function empujadores() {
  return [[MODELO.xCompuerta, "empuja-consent"], [MODELO.xPeine, "empuja-dup"]]
    .map(([x, parte]) => `<g data-part="${parte}">${S(k.slabOf({ x: x - 1, y: -20, w: 2, d: 6, r: 0.5 }, 5, 1.6, P, 2), { tone: "mid", crease: "none" })}${S(k.slabOf({ x: x - 5, y: -14, w: 10, d: 3, r: 0.8 }, 3.4, 5, P, 2, 0.3), { tone: "hi" })}</g>`)
    .join("");
}

function reglas() {
  const out = [];
  out.push(`<path class="iso-halo" d="${k.haloOf(CAB, 0, CAB_H, P)}" style="filter:blur(5px)"/>`);
  out.push(S(k.slabOf(CAB, 0, CAB_H, P, 4, 0.8), { tone: "mid", inner: L(k.sideSeam(CAB, 7, P, 4), { tone: "faint" }) }));
  out.push(L(k.planOutline(k.insetPlan(CAB, 3), CAB_H, P, 4), { tone: "faint" }));
  // rejilla de ventilación: ranuras cerradas en la tapa
  const ranuras = [];
  for (let i = 0; i < 5; i++) {
    const y = CAB.y + 4 + i * 2.2;
    ranuras.push(k.planOutline({ x: CAB.x + CAB.w - 14, y, w: 9, d: 1, r: 0.5 }, CAB_H, P, 2));
  }
  out.push(L(ranuras.join(""), { tone: "lo" }));
  for (const l of LAMPS) {
    out.push(S(k.cylinder(l.x, CAB.y + 10, 4, CAB_H, 1.2, P, 24), { tone: "lo" }));
    out.push(`<g class="vc-lampara" data-regla="${l.regla}">${S(k.cylinder(l.x, CAB.y + 10, 3, CAB_H + 1.2, 2.6, P, 24, 0.4), { tone: "hi" })}</g>`);
    out.push(k.faceTextSvg(k.topMatrix([l.x, CAB.y + 19], CAB_H, P, "x"), l.regla, { size: 2.5, tone: "mid", anchor: "middle" }));
  }
  // barrera óptica: poste trasero
  out.push(S(k.cylinder(MODELO.xBarrera, -15, 2.4, 0, 14, P, 16), { tone: "mid" }));
  out.push(S(k.cylinder(MODELO.xBarrera, -15, 3, 14, 3, P, 16), { tone: "mid" }));
  out.push(k.wireSvg(at([MODELO.xBarrera, -17, 6]), at([CAB.x + 29, CAB.y + CAB.d, 5]), { tone: "lo", via: [at([MODELO.xBarrera, -28, 0.4]), at([CAB.x + 29, -28, 0.4])] }));
  return out.join("");
}

function centroYPantallas() {
  const out = [];
  // monitor del turno (ELEAM), atrás a la derecha, pantalla hacia +y
  out.push(`<path class="iso-halo" d="${k.haloOf({ x: MON.x + 16, y: MON.y - 6, w: 22, d: 16, r: 3 }, 0, 4, P)}" style="filter:blur(4px)"/>`);
  out.push(S(k.slabOf({ x: MON.x + 16, y: MON.y - 6, w: 22, d: 16, r: 3 }, 0, 3, P, 4, 0.5), { tone: "mid" }));
  out.push(S(k.slabOf({ x: MON.x + 24, y: MON.y - 2, w: 6, d: 4, r: 1 }, 3, MON_Z[0] - 3, P, 2, 0.3), { tone: "mid" }));
  out.push(S(k.slabOf(MON, MON_Z[0], MON_Z[1] - MON_Z[0], P, 3, 0.5), { tone: "mid" }));
  const yF = MON.y + MON.d + 0.05;
  const vidrio = (x0, x1, z0, z1) => poly([[x0, yF, z0], [x1, yF, z0], [x1, yF, z1], [x0, yF, z1]]);
  out.push(`<path class="vc-pantalla" d="${vidrio(MON.x + 3, MON.x + MON.w - 3, MON_Z[0] + 3, MON_Z[1] - 3)}"/>`);
  // el gemelo en miniatura: seis recintos; uno se enciende con la alerta
  for (let i = 0; i < 6; i++) {
    const c = i % 3;
    const f = Math.floor(i / 3);
    const x0 = MON.x + 7 + c * 15;
    const z0 = MON_Z[0] + 6 + (1 - f) * 11;
    out.push(`<path class="vc-recinto"${i === 4 ? ' data-part="recinto-alerta"' : ""} d="${vidrio(x0, x0 + 12, z0, z0 + 8)}"/>`);
  }
  // centro de distribución (hub)
  out.push(`<path class="iso-halo" d="${k.haloOf({ x: HUB[0] - HUB_R, y: HUB[1] - HUB_R, w: HUB_R * 2, d: HUB_R * 2, r: HUB_R }, 0, 6, P)}" style="filter:blur(4px)"/>`);
  out.push(S(k.cylinder(HUB[0], HUB[1], HUB_R, 0, 4, P, 64, 0.6), { tone: "mid" }));
  out.push(S(k.cylinder(HUB[0], HUB[1], HUB_R - 3, 4, 3, P, 56, 0.6), { tone: "hi" }));
  const tk = k.radialTicks(HUB[0], HUB[1], HUB_R - 4, 36, 6, 7, [1, 2.2], P);
  out.push(L(tk.minor, { tone: "lo" }), L(tk.major, { tone: "mid" }));
  out.push(`<g data-part="centro">${L(k.ring(HUB[0], HUB[1], 3, 7, P, 20), { tone: "mid" })}</g>`);
  out.push(D([at([HUB[0], HUB[1], 7])], { size: 0.6, tone: "hi" }));
  // cables del centro a las pantallas
  out.push(k.wireSvg(at([HUB[0] - 2, HUB[1] - HUB_R + 1, 2]), at([MON.x + 27, MON.y + 2, 1.5]), { tone: "lo", via: [at([HUB[0] - 2, -30, 0.4]), at([MON.x + 27, -30, 0.4])] }));
  return out.join("");
}

function telefonoFamilia() {
  const out = [];
  out.push(`<path class="iso-halo" d="${k.haloOf(FON, 0, FON_Z, P)}" style="filter:blur(4px)"/>`);
  out.push(S(k.slabOf({ x: FON.x + 3, y: FON.y + 5, w: FON.w - 6, d: FON.d - 10, r: 2 }, 0, FON_Z - 2.4, P, 3, 0.4), { tone: "mid" }));
  out.push(S(k.slabOf(FON, FON_Z - 2.4, 2.4, P, 8, 0.6), { tone: "hi" }));
  out.push(`<path class="vc-pantalla" data-part="fon-pantalla" d="${poly([[FON.x + 2.2, FON.y + 3.5, FON_Z], [FON.x + FON.w - 2.2, FON.y + 3.5, FON_Z], [FON.x + FON.w - 2.2, FON.y + FON.d - 6, FON_Z], [FON.x + 2.2, FON.y + FON.d - 6, FON_Z]])}"/>`);
  out.push(`<path class="vc-recinto" data-part="fon-tarjeta" d="${poly([[FON.x + 4, FON.y + 7, FON_Z], [FON.x + FON.w - 4, FON.y + 7, FON_Z], [FON.x + FON.w - 4, FON.y + 15, FON_Z], [FON.x + 4, FON.y + 15, FON_Z]])}"/>`);
  out.push(L(k.ring(FON.x + 7.5, FON.y + 11, 2, FON_Z, P, 16), { tone: "mid" }));
  for (const [i, w] of [[0, 9], [1, 7], [2, 9]]) out.push(L(k.lineOnTop([FON.x + 4, FON.y + 19 + i * 2.6], [FON.x + 4 + w, FON.y + 19 + i * 2.6], FON_Z, P), { tone: "lo", free: true }));
  out.push(L(k.ring(FON.x + FON.w / 2, FON.y + FON.d - 3, 1.2, FON_Z, P, 12), { tone: "lo" }));
  out.push(k.wireSvg(at([HUB[0] + 2, HUB[1] + HUB_R - 1, 2]), at([FON.x + FON.w / 2, FON.y + 5, 1.5]), { tone: "lo" }));
  return out.join("");
}

function adelante() {
  const out = [];
  // poste delantero del pórtico y travesaño (encima de las fichas)
  out.push(S(k.cylinder(PORTAL_X, 16, 2.6, 0, 36, P, 18), { tone: "mid" }));
  out.push(L(k.sideArc(PORTAL_X, 16, 2.6, 12, P, 10), { tone: "faint" }));
  const viga = { x: PORTAL_X - 4, y: -19, w: 8, d: 38, r: 1.5 };
  out.push(S(k.slabOf(viga, 36, 5, P, 3, 0.5), { tone: "mid", inner: L(k.sideSeam(viga, 38.5, P, 3), { tone: "faint" }) }));
  out.push(D([at([PORTAL_X, -15, 41]), at([PORTAL_X, 15, 41])], { size: 0.45 }));
  out.push(k.faceTextSvg(k.topMatrix([PORTAL_X, 0], 41, P, "y"), "INGESTA", { size: 2.6, tone: "mid", anchor: "middle" }));
  // barrera óptica: poste delantero y su haz
  out.push(S(k.cylinder(MODELO.xBarrera, 15, 2.4, 0, 14, P, 16), { tone: "mid" }));
  out.push(S(k.cylinder(MODELO.xBarrera, 15, 3, 14, 3, P, 16), { tone: "mid" }));
  out.push(`<path data-part="haz" class="iso-line vc-haz" d="${k.segment([MODELO.xBarrera, -12.6, 9], [MODELO.xBarrera, 12.6, 9], P)}"/>`);
  out.push(D([at([MODELO.xBarrera, -12.6, 9]), at([MODELO.xBarrera, 12.6, 9])], { size: 0.55, tone: "hi" }));
  return out.join("");
}

// ---------------------------------------------------------------- fichas (paquetes de datos)
const FICHA = S(k.cylinder(0, 0, 3.6, 0, 2.6, P, 24, 0.3), { tone: "hi" });
const N_FICHAS = 22;
const fichas = Array.from({ length: N_FICHAS }, (_, i) => `<g class="vc-ficha" data-i="${i}" style="display:none">${FICHA}</g>`).join("");

// Enlaces inalámbricos: del reloj y del teléfono a la tolva
const enlaces = [
  k.wireSvg(at([WATCH.x + WATCH.w / 2, WATCH.y + WATCH.d / 2, WATCH_Z + 0.2]), at([BELT.x - 5, 0, 9]), { tone: "lo", dashed: true, flow: true, ends: "both", via: [at([-138, 0, 22])] }),
  k.wireSvg(at([PHONE.x + PHONE.w / 2, PHONE.y + PHONE.d / 2, PHONE_Z + 0.2]), at([BELT.x - 5, -8, 9]), { tone: "lo", dotted: true, ends: "both", via: [at([-136, -36, 26])] }),
].join("");

// Tres capas, como en las figuras con shader: atrás (estática), móvil (fichas y empujadores) y adelante.
// Así cada cuadro solo repinta la capa pequeña que se mueve.
const capa = (body, className) => k.figureSvg({ width: WIDTH, height: HEIGHT, label: "", body, className }).replace(/ role="img"[^>]*?aria-label=""/, ' aria-hidden="true"');
const svgAtras = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  className: "vc-atras",
  label:
    "Una mesa de clasificación que explica Vesta. Un reloj 4G y un teléfono envían fichas, que son datos. Las fichas viajan por una cinta, pasan bajo el pórtico de ingesta donde un empujador descarta las que no tienen permiso y otro las repetidas, cruzan una barrera óptica conectada a un gabinete con cuatro lámparas de reglas y llegan a un centro que las reparte a la pantalla del turno y al teléfono de la familia. Al detectar una caída se enciende la lámpara R02 y ambas pantallas muestran la alerta.",
  body: [base(), cinta(), fuentes(), reglas(), compuertaAtras(), centroYPantallas()],
});
const svgMovil = capa([empujadores(), `<g data-part="fichas">${fichas}</g>`], "vc-movil");
const svgAdelante = capa([adelante(), telefonoFamilia(), enlaces], "vc-adelante");
const svg = `<div class="vc-capas">${svgAtras}${svgMovil}${svgAdelante}</div>`;

// ---------------------------------------------------------------- vida
const live = `
const P = ${JSON.stringify(P)};
const M = ${JSON.stringify(MODELO)};
const SEC = ${JSON.stringify(SECUENCIA)};
const stage = document.querySelector(".iso-stage");
const svg = stage;
const capa = svg.querySelector('[data-part="fichas"]');
const nodos = [...capa.querySelectorAll(".vc-ficha")];
const empuja = { ubicacion: svg.querySelector('[data-part="empuja-consent"]'), duplicado: svg.querySelector('[data-part="empuja-dup"]') };
const lamparas = Object.fromEntries([...svg.querySelectorAll(".vc-lampara")].map((n) => [n.dataset.regla, n]));
const haz = svg.querySelector('[data-part="haz"]');
const recinto = svg.querySelector('[data-part="recinto-alerta"]');
const tarjeta = svg.querySelector('[data-part="fon-tarjeta"]');
const sos = svg.querySelector(".vc-sos");
const readout = document.querySelector("[data-readout]");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const REGLA = { caida: "R02", sos: "R01", fc_alta: "R05" };
const fichas = [];
let guardados = 0, descartados = 0, ultima = "esperando datos";
let reloj = 0, prox4g = 0.2, proxLote = 2.5, idx = 0, proxCaida = 9, alerta = 0, haciendo = 0;
let visible = false, frame = 0, last = 0;
const empujes = { ubicacion: 0, duplicado: 0 };
const azar = (a, b) => a + Math.random() * (b - a);
const fmt = (n, d = 1) => n.toLocaleString("es-CL", { minimumFractionDigits: d, maximumFractionDigits: d });

function nueva(tipo, fuente, retraso = 0) {
  const libre = nodos.find((n) => !n._usada);
  if (!libre) return;
  libre._usada = true;
  libre.dataset.tipo = tipo;
  libre.style.display = "";
  libre.style.opacity = "1";
  fichas.push({ nodo: libre, tipo, fuente, x: M.xInicio - retraso, y: 0, z: 3, vy: 0, fase: "cinta", t: 0,
    lat: fuente === "4g" ? azar(M.latencia4g[0], M.latencia4g[1]) : azar(M.latenciaLote[0], M.latenciaLote[1]) });
}
function caida() {
  nueva("caida", "4g");
  sos.setAttribute("data-on", "");
  setTimeout(() => sos.removeAttribute("data-on"), 600);
}
function texto() {
  return guardados + " guardados · " + descartados + " descartados · " + ultima;
}
function paso(dt) {
  reloj += dt;
  if (reloj >= prox4g) { nueva(SEC[idx++ % SEC.length], "4g"); prox4g = reloj + M.cadencia4g; }
  if (reloj >= proxLote) { for (let i = 0; i < 4; i++) nueva("lote", "lote", i * 9); proxLote = reloj + M.cadenciaLote; }
  if (reloj >= proxCaida) { caida(); proxCaida = reloj + 16; }
  for (const k2 of Object.keys(empujes)) empujes[k2] = Math.max(0, empujes[k2] - dt);
  alerta = Math.max(0, alerta - dt);
  haciendo = Math.max(0, haciendo - dt);
  for (let i = fichas.length - 1; i >= 0; i--) {
    const f = fichas[i];
    f.t += dt;
    if (f.fase === "cinta") {
      f.x += M.velocidad * dt;
      const descarta = (f.tipo === "ubicacion" && f.x >= M.xCompuerta) || (f.tipo === "duplicado" && f.x >= M.xPeine);
      if (descarta) {
        f.x = f.tipo === "ubicacion" ? M.xCompuerta : M.xPeine;
        f.fase = "empujada"; f.t = 0; empujes[f.tipo] = 0.45;
        descartados++;
        ultima = f.tipo === "ubicacion" ? "ubicación sin permiso: descartada" : "dato repetido: descartado";
      } else if (f.x >= M.xBarrera && !f.medida) {
        f.medida = true; haciendo = 0.25;
        if (REGLA[f.tipo]) { lamparas[REGLA[f.tipo]].setAttribute("data-on", ""); setTimeout(() => lamparas[REGLA[f.tipo]].removeAttribute("data-on"), 2600); }
      } else if (f.x >= M.xCentro) {
        guardados++;
        ultima = f.tipo === "caida" ? "caída → R02, en pantalla en " + fmt(f.lat) + " s"
          : f.fuente === "lote" ? "lote Android: llegó " + Math.round(f.lat) + " min después"
          : "4G: " + fmt(f.lat) + " s del reloj a Vesta";
        if (f.tipo === "caida") alerta = 4.5;
        f.fase = "fin"; f.t = 0;
      }
    } else if (f.fase === "empujada") {
      f.y = Math.min(f.y + 70 * dt, 28);
      if (f.y > 14) f.z = Math.max(f.z - 30 * dt, 3);
      if (f.y >= 28) { f.fase = "bandeja"; f.t = 0; }
    } else if (f.fase === "bandeja") {
      f.nodo.style.opacity = String(Math.max(0, 1 - f.t / 1.6));
      if (f.t > 1.6) { f.fase = "fuera"; }
    } else if (f.fase === "fin") {
      f.x += M.velocidad * 0.5 * dt;
      f.nodo.style.opacity = String(Math.max(0, 1 - f.t / 0.5));
      if (f.t > 0.5) f.fase = "fuera";
    }
    if (f.fase === "fuera") { f.nodo._usada = false; f.nodo.style.display = "none"; fichas.splice(i, 1); }
  }
}
let ordenPrevio = "";
function dibujar() {
  const orden = [...fichas].sort((a, b) => depthOf([a.x, a.y, 0], P) - depthOf([b.x, b.y, 0], P));
  for (const f of orden) f.nodo.setAttribute("transform", translateAlong(P, [f.x, f.y, f.z]));
  const clave = orden.map((f) => f.nodo.dataset.i).join(",");
  if (clave !== ordenPrevio) { ordenPrevio = clave; for (const f of orden) capa.appendChild(f.nodo); }
  for (const [tipo, n] of Object.entries(empuja)) n.setAttribute("transform", translateAlong(P, [0, Math.sin(Math.min(1, empujes[tipo] / 0.45) * Math.PI) * 9, 0]));
  haz.toggleAttribute("data-on", haciendo > 0);
  recinto.toggleAttribute("data-on", alerta > 0);
  tarjeta.toggleAttribute("data-on", alerta > 0);
  const t = texto();
  if (readout.textContent !== t) readout.textContent = t;
}
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60;
  last = now;
  paso(dt);
  dibujar();
  frame = visible && !still.matches ? requestAnimationFrame(tick) : 0;
}
const run = () => { if (!frame && visible && !still.matches) { last = 0; frame = requestAnimationFrame(tick); } };
function quieto() {
  // movimiento reducido: una escena fija y explicativa, sin animación
  fichas.length = 0; nodos.forEach((n) => { n._usada = false; n.style.display = "none"; });
  [["fc", -100], ["pasos", -78], ["fc", -12], ["lote", 6], ["caida", 40], ["fc", 78]].forEach(([tipo, x]) => { nueva(tipo, "4g"); fichas[fichas.length - 1].x = x; });
  nueva("ubicacion", "4g"); Object.assign(fichas[fichas.length - 1], { x: M.xCompuerta, y: 26, fase: "bandeja" });
  lamparas.R02.setAttribute("data-on", ""); alerta = 99; guardados = 12; descartados = 2; ultima = "caída → R02, en pantalla en 1,4 s";
  dibujar();
}
new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; if (visible) run(); }, { rootMargin: "120px 0px" }).observe(stage);
const disparar = () => { if (still.matches) { ultima = "caída → R02, en pantalla en " + fmt(azar(1, 2)) + " s"; dibujar(); return; } caida(); proxCaida = reloj + 16; run(); };
stage.addEventListener("click", disparar);
stage.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); disparar(); } });
still.addEventListener("change", () => { if (still.matches) quieto(); else run(); });
if (still.matches) quieto(); else dibujar();
`;

const css = `
.iso[data-theme="light"]{
  --anatomy-page:#fafaf8;--anatomy-card:#ffffff;--anatomy-text:#5f6672;--anatomy-strong:#1f2328;--anatomy-muted:#8a8f98;
  --anatomy-paper:#ffffff;--anatomy-face:#ffffff;--anatomy-top:#ffffff;
  --anatomy-shade-0:#dcd8e4;--anatomy-shade-1:#e6e3ec;--anatomy-shade-2:#eeebf2;--anatomy-shade-3:#f5f3f8;
  --anatomy-lit-top:#f6f4fb;--anatomy-lit-shade:#e9e6f2;
  --anatomy-hi:#2c2a36;--anatomy-mid:#8a8796;--anatomy-lo:#b9b5c4;--anatomy-faint:#dcd8e4;--anatomy-lit:#574b85;
  --anatomy-halo:#8a8496;--anatomy-dot:#4a4658;
  --anatomy-red:#d46a6a;--anatomy-green:#7fa393;--anatomy-blue:#7c6fae;
}
body{font-family:Inter,ui-sans-serif,system-ui,sans-serif}
.vc-pantalla{fill:#2c2a36;stroke:#1f2328;stroke-width:.5}
.vc-recinto{fill:#4b4760;transition:fill .4s}
.vc-recinto[data-on]{fill:#d46a6a}
.vc-ficha .iso-top{fill:#b9b0d6}
.vc-ficha .iso-shade{fill:#9d92c8}
.vc-ficha[data-tipo="lote"] .iso-top{fill:#dcd6ec}
.vc-ficha[data-tipo="lote"] .iso-shade{fill:#c4bcdf}
.vc-ficha[data-tipo="caida"] .iso-top{fill:#d46a6a}
.vc-ficha[data-tipo="caida"] .iso-shade{fill:#b85454}
.vc-ficha[data-tipo="ubicacion"] .iso-top,.vc-ficha[data-tipo="duplicado"] .iso-top{fill:#e9e7e2}
.vc-ficha[data-tipo="ubicacion"] .iso-shade,.vc-ficha[data-tipo="duplicado"] .iso-shade{fill:#d6d3cc}
.vc-lampara .iso-top{transition:fill .3s}
.vc-lampara[data-on] .iso-top{fill:#d46a6a}
.vc-lampara[data-on] .iso-shade{fill:#c25e5e}
.vc-sos .iso-top{fill:#e7b3b3}
.vc-sos[data-on] .iso-top{fill:#d46a6a}
.vc-haz{stroke:#b9b0d6;stroke-dasharray:1.2 1.6;stroke-width:.7}
.vc-haz[data-on]{stroke:#7c6fae;stroke-dasharray:none;stroke-width:1}
.vc-capas{position:relative}
.vc-capas>svg{display:block;will-change:transform}
.vc-capas>svg+svg{position:absolute;inset:0;pointer-events:none}
.iso-stage{cursor:pointer;outline:none;border-radius:12px}
.iso-stage:focus-visible{box-shadow:0 0 0 3px #b9b0d6}
@media (prefers-reduced-motion:reduce){.vc-recinto,.vc-lampara .iso-top{transition:none}}
`;

const body = k.plateHtml({
  fig: "Fig 1",
  title: "Cómo funciona Vesta",
  hint: "Toca para simular una caída",
  readout: "0 guardados · 0 descartados · esperando datos",
  keys: [
    { mark: "lit", label: "El reloj 4G: envía cada dato en unos 2 s" },
    { mark: "dotted", label: "El teléfono Android o Apple: envía en lote, con minutos de retraso" },
    { mark: "red", label: "Una posible caída: regla R02, alerta urgente" },
    { mark: "raised", label: "Empujadores: lo que no tiene permiso o viene repetido no se guarda" },
  ],
  caption:
    "Cada dato del reloj es una ficha. En la ingesta se normaliza, se descarta si la persona no autorizó ese tipo de dato y se ignora si llegó dos veces. La barrera de reglas compara cada ficha con las reglas R01 a R11; si una se cumple, se enciende su lámpara y el centro envía la alerta, en vivo, a la pantalla del turno y al teléfono de la familia.",
  body: `<div class="iso-stage" tabindex="0" role="button" aria-label="Mesa de datos de Vesta. Presiona Enter para simular una caída y ver cómo viaja la alerta.">${svg}</div>`,
});

writeFileSync(OUT, k.pageHtml({ title: "Cómo funciona Vesta", theme: "light", body, script: kitScript() + live, width: 760 }).replace("<html lang=\"en\">", "<html lang=\"es-CL\">").replace("</style>", css + "</style>"));
console.log("wrote", OUT);
