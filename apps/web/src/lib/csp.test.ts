import { expect, test } from "vitest";
import { csp } from "./csp";
import { rutaPropia } from "./ruta";

const base = { nonce: "abc", host: "vesta.cl", https: true };

test("solo corren los scripts con el nonce de la visita", () => {
  const scripts = csp(base).match(/script-src ([^;]+)/)![1];
  expect(scripts).toContain("'nonce-abc'");
  expect(scripts).not.toMatch(/unsafe/);
  expect(csp(base)).toContain("frame-ancestors 'none'");
});

test("el WebSocket permitido es el mismo que usa la app", () => {
  const conexiones = (o: Partial<Parameters<typeof csp>[0]>) => csp({ ...base, ...o }).match(/connect-src ([^;]+)/)![1];
  expect(conexiones({})).toBe("'self' wss://vesta.cl");
  expect(conexiones({ host: "localhost:3000", https: false })).toBe("'self' ws://localhost:8000");
  expect(conexiones({ host: "localhost:3001", https: false, ws: "ws://localhost:8001" })).toBe("'self' ws://localhost:8001");
});

test("volver a donde estaba solo si esa organización es suya", () => {
  expect(rutaPropia("/eleam/org-los-aromos/residentes/1", ["los-aromos"])).toBe(true);
  expect(rutaPropia("/familia/fam-araya/hoy", ["los-aromos", "fam-araya"])).toBe(true);
  expect(rutaPropia("/eleam/santa-clara/turno", ["los-aromos"])).toBe(false);
  for (const r of [null, "/", "/demo/simulador"]) expect(rutaPropia(r, ["los-aromos"])).toBe(false);
});
