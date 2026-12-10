// Genera las piezas de marca rasterizadas desde las rutas /marca/* del servidor de desarrollo.
// Uso: WEB_URL=http://localhost:3000 node scripts/marca.mjs
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const WEB = process.env.WEB_URL ?? "http://localhost:3000";
const PUB = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
// Favicon SVG: el símbolo "casa que conversa" (components/marca/marca.tsx) con los valores de los tokens --marca-*.
const CASA = "M256 92 L424 218 Q432 224 432 236 L432 368 Q432 396 404 396 L220 396 L150 446 L164 396 L108 396 Q80 396 80 368 L80 236 Q80 224 88 218 Z";
writeFileSync(
  join(PUB, "favicon.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#06190f"/><g transform="translate(26 15) scale(0.9)"><path d="${CASA}" fill="#bdf26b" stroke="#0a1f10" stroke-width="14" stroke-linejoin="round"/><ellipse cx="216" cy="290" rx="15" ry="24" fill="#0a1f10"/><ellipse cx="296" cy="290" rx="15" ry="24" fill="#0a1f10"/></g></svg>\n`,
);

const b = await chromium.launch();
async function foto(ruta, ancho, alto, salida, transparente = false) {
  const p = await b.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 1 });
  await p.goto(`${WEB}${ruta}`, { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready);
  await p.addStyleTag({ content: "nextjs-portal{display:none!important}" + (transparente ? "html,body{background:transparent!important}body::before,body::after{display:none!important}" : "") });
  await p.screenshot({ path: join(PUB, salida), omitBackground: transparente, clip: { x: 0, y: 0, width: ancho, height: alto } });
  await p.close();
  console.log("ok", salida);
}
await foto("/marca/og", 1200, 630, "og.png");
await foto("/marca/icono?t=180", 180, 180, "apple-touch-icon.png");
await foto("/marca/icono?t=512", 512, 512, "icon-512.png");
await foto("/marca/icono?t=32&fondo=no", 32, 32, "favicon-32.png", true);
await b.close();
