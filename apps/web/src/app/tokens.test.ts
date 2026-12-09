// Guardia de contraste: los pares texto/fondo del sistema cumplen WCAG 2.1 AA (4,5:1 texto normal).
// Lee los valores reales de globals.css: si alguien cambia un token y rompe AA, esta prueba falla.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
const tokens = new Map<string, string>();
for (const [, nombre, valor] of css.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) if (!tokens.has(nombre)) tokens.set(nombre, valor.trim());

function hex(nombre: string): string {
  let v = tokens.get(nombre);
  for (let i = 0; v?.startsWith("var(") && i < 5; i++) v = tokens.get(v.slice(6, -1));
  if (!v || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`--${nombre} no es un hex: ${v}`);
  return v;
}
const luminancia = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a: string, b: string) => {
  const [x, y] = [luminancia(hex(a)), luminancia(hex(b))].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

const PARES: [texto: string, fondo: string][] = [
  ["text", "bg"],
  ["text", "surface"],
  ["text-muted", "bg"],
  ["text-muted", "surface"],
  ["text-subtle", "bg"],
  ["text-subtle", "surface-2"],
  ["accent-600", "bg"],
  ["accent-700", "accent-50"],
  ["ok", "ok-bg"],
  ["warn", "warn-bg"],
  ["crit", "crit-bg"],
  ["nodata", "nodata-bg"],
  ["info", "info-bg"],
];

describe("contraste de tokens (AA)", () => {
  it.each(PARES)("--%s sobre --%s ≥ 4,5:1", (texto, fondo) => {
    expect(contraste(texto, fondo)).toBeGreaterThanOrEqual(4.5);
  });
});
