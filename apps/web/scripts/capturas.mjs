// Capturas 1440 (escritorio) y 390 (teléfono) de las pantallas clave → docs/capturas/.
// Requiere la API (:8000) y la web (:3000) arriba (make dev). Vuelve al seed y deja el escenario S02 a medio correr,
// para que el turno muestre una alerta crítica real y no una pantalla vacía.
// Uso: pnpm capturas  (o node scripts/capturas.mjs [solo-esta-ruta])
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = process.env.WEB_URL ?? "http://localhost:3000";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "docs", "capturas");
mkdirSync(OUT, { recursive: true });

const post = (ruta, data, token) =>
  fetch(`${WEB}${ruta}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(data ?? {}),
  });
const get = async (ruta, token) => (await fetch(`${WEB}/api/${ruta}`, { headers: { authorization: `Bearer ${token}` } })).json();
const token = async (email) => (await (await post("/api/auth/demo-login", { email, password: "vesta1234" })).json()).token;

await post("/api/sim/reset");
await post("/api/sim/escenarios/S02/iniciar");
await post("/api/sim/velocidad", { x: 60 });
await new Promise((r) => setTimeout(r, 4_000)); // la caída ya llegó; todavía no escala
await post("/api/sim/velocidad", { x: 1 });

// Fichas: Sergio (la caída de S02) en Los Aromos y Rosa en la familia González.
const idDe = async (org, ref, como) => (await get(`orgs/${org}/personas`, await token(como))).find((x) => x.ref === ref)?.id;
const SERGIO = await idDe("org-los-aromos", "r08", "paula@losaromos.demo");
const ROSA = await idDe("org-fam-gonzalez", "f01", "carolina@familia.demo");

const PANTALLAS = [
  { nombre: "inicio", como: null, ruta: "/" },
  { nombre: "entrar", como: null, ruta: "/entrar" },
  { nombre: "turno", como: "paula@losaromos.demo", ruta: "/eleam/org-los-aromos/turno" },
  { nombre: "residentes", como: "paula@losaromos.demo", ruta: "/eleam/org-los-aromos/residentes" },
  { nombre: "residente-ficha", como: "paula@losaromos.demo", ruta: `/eleam/org-los-aromos/residentes/${SERGIO}` },
  { nombre: "plano", como: "paula@losaromos.demo", ruta: "/eleam/org-los-aromos/plano" },
  { nombre: "dispositivos", como: "paula@losaromos.demo", ruta: "/eleam/org-los-aromos/dispositivos" },
  { nombre: "traslados", como: "paula@losaromos.demo", ruta: "/eleam/org-los-aromos/traslados" },
  { nombre: "planes", como: "paula@losaromos.demo", ruta: "/eleam/org-los-aromos/planes" },
  { nombre: "consentimientos", como: "paula@losaromos.demo", ruta: "/eleam/org-los-aromos/consentimientos" },
  { nombre: "bitacora", como: "paula@losaromos.demo", ruta: "/eleam/org-los-aromos/bitacora" },
  { nombre: "familia-hoy", como: "carolina@familia.demo", ruta: "/familia/org-fam-gonzalez/hoy" },
  { nombre: "familia-vinculada", como: "claudia@familia.demo", ruta: null },
  { nombre: "familia-persona", como: "carolina@familia.demo", ruta: `/familia/org-fam-gonzalez/persona/${ROSA}` },
  { nombre: "familia-alertas", como: "carolina@familia.demo", ruta: "/familia/org-fam-gonzalez/alertas" },
  { nombre: "familia-circulo", como: "carolina@familia.demo", ruta: "/familia/org-fam-gonzalez/circulo" },
  { nombre: "familia-consentimiento", como: "carolina@familia.demo", ruta: "/familia/org-fam-gonzalez/consentimiento" },
  { nombre: "familia-ajustes", como: "carolina@familia.demo", ruta: "/familia/org-fam-gonzalez/ajustes" },
  { nombre: "familia-trasladar", como: "carolina@familia.demo", ruta: "/familia/org-fam-gonzalez/trasladar" },
  { nombre: "familia-planes", como: "carolina@familia.demo", ruta: "/familia/org-fam-gonzalez/planes" },
  { nombre: "explica", como: null, ruta: "/explica" },
  { nombre: "explica-ficha", como: null, ruta: "/explica/como-funciona" },
  { nombre: "simulador", como: null, ruta: "/demo/simulador" },
  { nombre: "sistema", como: null, ruta: "/_sistema" },
];
const TAMANOS = [
  { sufijo: "1440", viewport: { width: 1440, height: 900 } },
  { sufijo: "390", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];
const solo = process.argv[2]?.split(",");


const nav = await chromium.launch();
let errores = 0;
for (const t of TAMANOS) {
  for (const p of PANTALLAS) {
    if (solo && !solo.includes(p.nombre)) continue;
    const ctx = await nav.newContext({ ...t, deviceScaleFactor: 1, locale: "es-CL", timezoneId: "America/Santiago", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => (errores++, console.error(`${p.nombre}@${t.sufijo}: ${e.message}`)));
    if (p.como) {
      await page.goto(`${WEB}/entrar?como=${encodeURIComponent(p.como)}${p.ruta ? `&ir=${encodeURIComponent(p.ruta)}` : ""}`);
      await page.waitForURL((u) => !u.pathname.startsWith("/entrar"), { timeout: 60_000 });
    } else {
      await page.goto(`${WEB}${p.ruta}`, { waitUntil: "load" });
    }
    await page.waitForLoadState("networkidle").catch(() => {});
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }); // indicador de next dev
    await page.waitForTimeout(1_200);
    const archivo = join(OUT, `${p.nombre}-${t.sufijo}.png`);
    await page.screenshot({ path: archivo, fullPage: t.sufijo === "390", timeout: 60_000 });
    console.log("captura", archivo);
    await ctx.close();
  }
}
await nav.close();
if (errores) process.exit(1);
