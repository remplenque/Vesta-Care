import { describe, expect, it } from "vitest";
import { elastico, enReposo, pasoResorte, proyectar, velocidad, type Punto } from "./resorte";

const correr = (p: Punto, destino: number, seg: number, am = 1) => {
  const xs: number[] = [];
  for (let t = 0; t < seg; t += 1 / 60) xs.push((p = pasoResorte(p, destino, 1 / 60, am)).x);
  return { p, xs };
};

describe("resorte", () => {
  it("llega y se detiene sin pasarse", () => {
    const { p, xs } = correr({ x: 0, v: 0 }, 100, 0.8);
    expect(enReposo(p, 100)).toBe(true);
    expect(Math.max(...xs)).toBeLessThan(100.5);
  });
  it("si cambia el destino a medio camino, sigue desde donde va y con su velocidad", () => {
    const medio = correr({ x: 0, v: 0 }, 100, 0.1).p;
    const sig = pasoResorte(medio, 0, 1 / 60);
    expect(medio.v).toBeGreaterThan(0);
    expect(Math.abs(sig.x - medio.x)).toBeLessThan(12);
  });
  it("es estable aunque se pierdan cuadros", () => {
    expect(Math.abs(pasoResorte({ x: 0, v: 0 }, 100, 1).x - 100)).toBeLessThan(1);
  });
});

describe("gestos", () => {
  it("un envión llega más lejos y conserva el sentido", () => {
    expect(proyectar(1000)).toBeCloseTo(99);
    expect(proyectar(-1000)).toBeCloseTo(-99);
  });
  it("el borde cede cada vez menos", () => {
    expect(elastico(10, 300)).toBeLessThan(10);
    expect(elastico(200, 300) - elastico(190, 300)).toBeLessThan(elastico(20, 300) - elastico(10, 300));
  });
  it("la velocidad solo mira lo reciente", () => {
    expect(velocidad([{ t: 0, p: 0 }, { t: 500, p: 100 }, { t: 550, p: 150 }])).toBeCloseTo(1000);
    expect(velocidad([{ t: 0, p: 0 }])).toBe(0);
  });
});
