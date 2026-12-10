// Rendimiento del gemelo: tiempo por cuadro del turno con N residentes (clona personas en la respuesta de /vivo).
// Uso: pnpm rendimiento [N=60]. Usa la GPU real; con SWIFTSHADER=1 mide con el rasterizador por software.
// Meta (docs/VESTA_DESIGN_PROMPT.md §11.5): p95 ≤ 16,7 ms con 60 residentes.
import { chromium } from "@playwright/test";
const N = +(process.argv[2] ?? 60);
const b = await chromium.launch({ args: process.env.SWIFTSHADER ? [] : ["--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=gl"] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
// TEMA=claro|oscuro: el gemelo cambia de materiales (muros opacos de día, de vidrio de noche).
if (process.env.TEMA) await p.addInitScript((t) => localStorage.setItem("vesta-tema", t), process.env.TEMA);
await p.route("**/api/orgs/org-los-aromos/vivo", async (route) => {
  const r = await route.fetch(); const d = await r.json();
  const base = d.personas; const out = [];
  for (let i = 0; i < N; i++) { const o = structuredClone(base[i % base.length]); if (i >= base.length) { o.id = `${o.id.slice(0, -4)}${String(i).padStart(4, "0")}`; o.cama = String.fromCharCode(65 + (i % 4)); } out.push(o); }
  d.personas = out; await route.fulfill({ response: r, json: d });
});
await p.goto("http://localhost:3000/entrar?como=paula%40losaromos.demo&ir=%2Feleam%2Forg-los-aromos%2Fturno");
await p.waitForURL(/turno/); await p.waitForTimeout(4000);
const r = await p.evaluate(async () => {
  const c = document.querySelector("canvas"); const gl = c?.getContext("webgl2") || c?.getContext("webgl");
  const ext = gl?.getExtension("WEBGL_debug_renderer_info"); const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "?";
  const t = []; let last = performance.now(); const fin = last + 5000;
  await new Promise((res) => { const f = (now) => { t.push(now - last); last = now; if (now < fin) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  t.sort((a, b) => a - b);
  return { gpu, frames: t.length, fps: +(t.length / 5).toFixed(1), p50: +t[Math.floor(t.length * 0.5)].toFixed(1), p95: +t[Math.floor(t.length * 0.95)].toFixed(1) };
});
console.log(JSON.stringify({ N, ...r }));
await b.close();
