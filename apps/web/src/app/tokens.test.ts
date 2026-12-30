// Guardia de contraste: los pares texto/fondo del sistema cumplen WCAG 2.1 AA (4,5:1 texto normal).
// Lee los valores reales de globals.css. El tema es vidrio translúcido, así que cada fondo se compone sobre el peor
// caso real: el punto más claro de la aurora (--aurora-1 sobre --fondo-0), y encima el panel (--bg) cuando el fondo
// es una capa que vive dentro de una tarjeta. Si alguien cambia un token y rompe AA, esta prueba falla.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
// Tema oscuro = el primer bloque :root; tema claro = ese bloque + las redefiniciones de :root[data-tema="claro"].
// Los @media de accesibilidad redefinen tokens a propósito y no se leen aquí.
function bloque(selector: string) {
  const i = css.indexOf(`${selector} {`);
  const m = new Map<string, string>();
  for (const [, nombre, valor] of css.slice(i, css.indexOf("\n}", i)).matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) if (!m.has(nombre)) m.set(nombre, valor.trim());
  return m;
}
const OSCURO = bloque(":root");
const CLARO = new Map([...OSCURO, ...bloque(':root[data-tema="claro"]')]);

type Rgba = [number, number, number, number];
function rgba(nombre: string, tokens: Map<string, string>): Rgba {
  let v = tokens.get(nombre);
  for (let i = 0; v?.startsWith("var(") && i < 5; i++) v = tokens.get(v.slice(6, -1));
  if (!v) throw new Error(`--${nombre} no existe`);
  const h = /^#([0-9a-f]{6})$/i.exec(v);
  if (h) return [0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16)).concat(1) as Rgba;
  const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(v);
  if (m) return [+m[1], +m[2], +m[3], +m[4]];
  throw new Error(`--${nombre} no es hex ni rgba: ${v}`);
}
const sobre = (c: Rgba, fondo: Rgba): Rgba => [0, 1, 2].map((i) => c[3] * c[i] + (1 - c[3]) * fondo[i]).concat(1) as Rgba;
const luminancia = ([r, g, b]: Rgba) => {
  const [R, G, B] = [r, g, b].map((x) => x / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};
const contraste = (a: Rgba, b: Rgba) => {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

for (const [tema, tokens] of [
  ["oscuro", OSCURO],
  ["claro", CLARO],
] as const) {
  const t = (n: string) => rgba(n, tokens);
  // Pila del peor caso: fondo → aurora → panel → capa.
  const pagina = sobre(t("aurora-1"), t("fondo-0"));
  const panel = sobre(t("bg"), pagina);
  const capa = (nombre: string) => sobre(t(nombre), panel);

  const PARES: [texto: string, fondo: string, base: Rgba][] = [
    ["text", "página", pagina],
    ["text", "bg", panel],
    ["text-muted", "página", pagina],
    ["text-muted", "bg", panel],
    ["text-muted", "surface-2", capa("surface-2")],
    ["text-subtle", "bg", panel],
    ["text-subtle", "surface-2", capa("surface-2")],
    ["text-subtle", "campo", capa("campo")],
    ["text", "vidrio-flotante", sobre(t("vidrio-flotante"), pagina)],
    ["text-muted", "vidrio-flotante", sobre(t("vidrio-flotante"), pagina)],
    ["accent-700", "accent-100 en el dock", sobre(t("accent-100"), sobre(t("vidrio-flotante"), pagina))],
    ["text", "vidrio-flotante sobre un botón primario", sobre(t("vidrio-flotante"), t("accent-500"))],
    ["text-muted", "vidrio-grueso", sobre(t("vidrio-grueso"), pagina)],
    ["accent-700", "bg", panel],
    ["accent-700", "accent-100", capa("accent-100")],
    ["ok", "ok-bg", capa("ok-bg")],
    ["warn", "warn-bg", capa("warn-bg")],
    ["crit", "crit-bg", capa("crit-bg")],
    ["nodata", "nodata-bg", capa("nodata-bg")],
    ["info", "info-bg", capa("info-bg")],
  ];

  describe(`contraste de tokens sobre vidrio, tema ${tema} (AA, peor caso)`, () => {
    it.each(PARES)("--%s sobre %s ≥ 4,5:1", (texto, _fondo, base) => {
      expect(contraste(sobre(t(texto), base), base)).toBeGreaterThanOrEqual(4.5);
    });
    it("texto sobre el acento (botón primario) ≥ 4,5:1", () => {
      expect(contraste(t("on-accent"), t("accent-500"))).toBeGreaterThanOrEqual(4.5);
      expect(contraste(t("on-accent"), t("accent-600"))).toBeGreaterThanOrEqual(4.5);
    });
    it("el anillo de foco (acento) se distingue del panel ≥ 3:1 (WCAG 1.4.11)", () => {
      expect(contraste(t("accent-500"), panel)).toBeGreaterThanOrEqual(3);
    });
    it("los puntos de estado se distinguen del panel ≥ 3:1 (WCAG 1.4.11)", () => {
      for (const p of ["ok-dot", "warn-dot", "crit-dot"]) expect(contraste(t(p), panel)).toBeGreaterThanOrEqual(3);
    });
  });
}
