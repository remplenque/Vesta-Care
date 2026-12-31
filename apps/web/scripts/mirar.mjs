// Uso: node scripts/mirar.mjs <email|-> <ruta> <salida.png> [ancho] [alto] [esperaMs]
// Entra como el usuario demo (cookie de sesión) y toma una captura. Imprime errores de consola.
// TEMA=claro|oscuro fija el tema (sin TEMA, el del sistema: claro en Chromium sin preferencia).
import { chromium } from "@playwright/test";

const [email, ruta, salida, ancho = "1440", alto = "900", espera = "2500"] = process.argv.slice(2);
const BASE = process.env.WEB_URL ?? "http://localhost:3000";
const API = process.env.API_URL ?? "http://localhost:8000";

const nav = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await nav.newContext({ viewport: { width: +ancho, height: +alto }, deviceScaleFactor: 1, reducedMotion: process.env.REDUCED ? "reduce" : "no-preference" });
const page = await ctx.newPage();
if (process.env.TEMA) await page.addInitScript((t) => localStorage.setItem("vesta-tema", t), process.env.TEMA);
const errores = [];
page.on("console", (m) => m.type() === "error" && errores.push(m.text()));
page.on("pageerror", (e) => errores.push(String(e)));
if (email && email !== "-") {
  const r = await fetch(`${API}/api/auth/demo-login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "vesta1234" }) });
  const { token } = await r.json();
  await ctx.addCookies([{ name: "vesta_sesion", value: token, url: BASE, httpOnly: true, sameSite: "Strict" }]);
  await page.addInitScript(() => localStorage.setItem("vesta.sesion", "1"));
}
await page.goto(BASE + ruta, { waitUntil: "networkidle" });
await page.waitForTimeout(+espera);
await page.screenshot({ path: salida, fullPage: process.env.FULL === "1" });
console.log(JSON.stringify({ titulo: await page.title(), errores: errores.slice(0, 8) }));
await nav.close();
