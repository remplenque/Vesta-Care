// Capturas de los escenarios en su momento clave → docs/capturas/escenario-<id>-<pantalla>-<ancho>.png.
// Requiere la API (:8000) y la web (:3000) arriba (make dev). Cada escenario vuelve al seed, acelera el reloj
// hasta el instante que importa, lo devuelve a x1 y fotografía lo que vería quien está de turno o la familia.
// Uso: pnpm capturas:escenarios  (o node scripts/capturas-escenarios.mjs S02,S09)
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = process.env.WEB_URL ?? "http://localhost:3000";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "docs", "capturas");
mkdirSync(OUT, { recursive: true });

const ESCRITORIO = { viewport: { width: 1440, height: 900 } };
const TELEFONO = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (ruta, data, tk) => {
  const r = await fetch(`${WEB}/api/${ruta}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(tk ? { authorization: `Bearer ${tk}` } : {}) },
    body: JSON.stringify(data ?? {}),
  });
  if (!r.ok) throw new Error(`${ruta} → ${r.status}`);
  return r.json();
};
const tokens = new Map();
const token = async (email) => {
  if (!tokens.has(email)) tokens.set(email, (await post("auth/demo-login", { email, password: "vesta1234" })).token);
  return tokens.get(email);
};
const get = async (ruta, como) => {
  const r = await fetch(`${WEB}/api/${ruta}`, { headers: { authorization: `Bearer ${await token(como)}` } });
  if (!r.ok) throw new Error(`${ruta} → ${r.status}`);
  return r.json();
};
/** Repite `f` hasta que devuelva algo verdadero (o se acabe el plazo). */
const hasta = async (f, plazo = 40_000) => {
  const fin = Date.now() + plazo;
  while (Date.now() < fin) {
    const v = await f().catch(() => null);
    if (v) return v;
    await espera(400);
  }
  throw new Error("no llegó el momento clave a tiempo");
};
const velocidad = (x) => post("sim/velocidad", { x });
const iniciar = async (eid) => {
  await post("sim/reset");
  tokens.clear();
  return new Date((await post(`sim/escenarios/${eid}/iniciar`)).escenario_activo.inicio);
};

const nav = await chromium.launch();
let errores = 0;
async function foto(eid, pantalla, como, ruta, tam, antes) {
  const ancho = tam.viewport.width;
  const ctx = await nav.newContext({ ...tam, deviceScaleFactor: 1, locale: "es-CL", timezoneId: "America/Santiago", reducedMotion: "reduce" });
  const page = await ctx.newPage();
  // Tema oscuro fijo: sin preferencia guardada, Playwright (esquema claro por defecto) abriría el claro.
  await page.addInitScript((t) => localStorage.setItem("vesta-tema", t), process.env.TEMA ?? "oscuro");
  page.on("pageerror", (e) => (errores++, console.error(`${eid}/${pantalla}: ${e.message}`)));
  await page.goto(`${WEB}/entrar?como=${encodeURIComponent(como)}${ruta ? `&ir=${encodeURIComponent(ruta)}` : ""}`);
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"), { timeout: 60_000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }); // indicador de next dev
  await page.waitForTimeout(1_200);
  if (antes) await antes(page);
  const archivo = join(OUT, `escenario-${eid}-${pantalla}-${ancho}.png`);
  await page.screenshot({ path: archivo, fullPage: ancho === 390, timeout: 60_000 });
  console.log("captura", archivo);
  await ctx.close();
}

const AROMOS = "org-los-aromos";
const ESCENARIOS = {
  // Una hora virtual de día normal: la pantalla del turno queda en calma, sin críticas.
  async S01() {
    const inicio = await iniciar("S01");
    await velocidad(360);
    await hasta(async () => new Date((await (await fetch(`${WEB}/api/sim/estado`)).json()).ahora) - inicio > 60 * 60_000);
    await velocidad(1);
    await foto("S01", "turno", "jessica@losaromos.demo", `/eleam/${AROMOS}/turno`, ESCRITORIO);
  },
  // La caída de Sergio recién llegó: primera en la cola del turno y «Necesita ayuda» en el teléfono de Claudia.
  async S02() {
    await iniciar("S02");
    // La de Sergio: la semilla ya trae una caída resuelta (Teresa) que no cuenta.
    await hasta(async () => (await get(`orgs/${AROMOS}/alertas`, "paula@losaromos.demo")).some((a) => a.regla === "R02_CAIDA" && a.persona_nombre === "Sergio Lillo"));
    await velocidad(1);
    await foto("S02", "turno", "paula@losaromos.demo", `/eleam/${AROMOS}/turno`, ESCRITORIO);
    await foto("S02", "turno", "paula@losaromos.demo", `/eleam/${AROMOS}/turno`, TELEFONO);
    await foto("S02", "familia", "claudia@familia.demo", null, TELEFONO);
  },
  // Eduardo revocó la ubicación: el panel lo dice y el gemelo no lo muestra.
  async S06() {
    const inicio = await iniciar("S06");
    await velocidad(60);
    await hasta(async () =>
      (await get(`orgs/${AROMOS}/auditoria`, "paula@losaromos.demo")).some(
        (r) => r.accion === "evento_rechazado_consentimiento" && new Date(r.ts) >= inicio,
      ),
    );
    await velocidad(1);
    await foto("S06", "turno", "paula@losaromos.demo", `/eleam/${AROMOS}/turno`, ESCRITORIO, async (page) => {
      await page.getByRole("button", { name: /Eduardo Bravo/ }).first().click();
      await page.getByText("Ubicación no autorizada por la persona.").waitFor();
      await page.waitForTimeout(600);
    });
    await foto("S06", "consentimientos", "paula@losaromos.demo", `/eleam/${AROMOS}/registro?ver=consentimientos`, ESCRITORIO);
  },
  // El teléfono de Rosa sube los datos en lote: «Sincronizado hace …» y el aviso de sueño corto.
  async S07() {
    await iniciar("S07");
    await velocidad(60);
    const rosa = await hasta(async () => (await get("orgs/org-fam-gonzalez/personas", "carolina@familia.demo")).find((p) => p.ref === "f01"));
    await hasta(async () => {
      const r = await get(`personas/${rosa.id}/insights`, "carolina@familia.demo");
      return (Array.isArray(r) ? r : r.items).some((i) => /durmió menos de 5 horas/.test(i.texto));
    });
    await velocidad(1);
    await foto("S07", "familia-hoy", "carolina@familia.demo", "/familia/org-fam-gonzalez/hoy", TELEFONO);
    await foto("S07", "familia-persona", "carolina@familia.demo", `/familia/org-fam-gonzalez/persona/${rosa.id}`, TELEFONO);
  },
  // Elena apretó SOS en su casa: crítica en el teléfono de Patricia, con «Llamar» y «Ver ubicación».
  async S09() {
    await iniciar("S09");
    await velocidad(60);
    await hasta(async () => (await get("orgs/org-fam-munoz/alertas", "patricia@familia.demo")).some((a) => a.regla === "R01_SOS"));
    await velocidad(1);
    await foto("S09", "familia-hoy", "patricia@familia.demo", "/familia/org-fam-munoz/hoy", TELEFONO);
  },
  // Gladys camina de su pieza al comedor: el gemelo de Santa Clara la muestra en COM.
  async S11() {
    await iniciar("S11");
    await velocidad(60);
    await hasta(async () => (await get("orgs/org-santa-clara/personas", "marcelo@santaclara.demo")).find((p) => p.ref === "s03" && p.zona === "COM"));
    await velocidad(1);
    await foto("S11", "turno", "marcelo@santaclara.demo", "/eleam/org-santa-clara/turno", ESCRITORIO);
  },
};

const solo = process.argv[2]?.split(",");
for (const [eid, correr] of Object.entries(ESCENARIOS)) {
  if (solo && !solo.includes(eid)) continue;
  await correr();
}
await nav.close();
// Deja la demo limpia para quien la abra después.
await post("sim/reset");
if (errores) process.exit(1);
