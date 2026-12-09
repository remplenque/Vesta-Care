// Genera las piezas de marca rasterizadas desde las rutas /marca/* del servidor de desarrollo.
// Uso: WEB_URL=http://localhost:3000 node scripts/marca.mjs
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const WEB = process.env.WEB_URL ?? "http://localhost:3000";
const PUB = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const D = "M9.5 26.5H8.75A1.75 1.75 0 0 1 7 24.75V14.2L16 6.5l9 7.7v10.55a1.75 1.75 0 0 1-1.75 1.75H16c-2.6 0-4.1-1.7-4.1-3.7 0-2.5 2.3-3.6 3-6.1 1.4 1.1 1.7 2.5 1.4 3.7 1.1-.55 1.9-1.45 2.2-2.45 1.7 1.45 2.4 3.1 2.4 4.7 0 2.1-1.5 3.85-4.6 3.85";

writeFileSync(
  join(PUB, "favicon.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none"><style>path{stroke:#6a5d9c}@media (prefers-color-scheme:dark){path{stroke:#b9b0d6}}</style><path d="${D}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>\n`,
);

const b = await chromium.launch();
async function foto(ruta, ancho, alto, salida, transparente = false) {
  const p = await b.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1 });
  await p.goto(`${WEB}${ruta}`, { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready);
  await p.addStyleTag({ content: "nextjs-portal{display:none!important}" + (transparente ? "html,body{background:transparent!important}" : "") });
  await p.screenshot({ path: join(PUB, salida), omitBackground: transparente, clip: { x: 0, y: 0, width: ancho, height: alto } });
  await p.close();
  console.log("ok", salida);
}
await foto("/marca/og", 1200, 630, "og.png");
await foto("/marca/icono?t=180", 180, 180, "apple-touch-icon.png");
await foto("/marca/icono?t=512", 512, 512, "icon-512.png");
await foto("/marca/icono?t=32&fondo=no", 32, 32, "favicon-32.png", true);
await b.close();
