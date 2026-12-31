import { describe, expect, it } from "vitest";
import { separar, ubicar, type Caja } from "./capa";

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe("separar", () => {
  it("abre dos avatares encimados, también en el mismo punto", () => {
    for (const par of [[{ x: 100, y: 100 }, { x: 110, y: 104 }], [{ x: 50, y: 50 }, { x: 50, y: 50 }]]) {
      const [a, b] = separar(par, 38, 20);
      expect(dist(a, b)).toBeGreaterThanOrEqual(37);
    }
  });
  it("no mueve a los que ya tienen espacio ni aleja a nadie más del tope", () => {
    const lejos = [{ x: 0, y: 0 }, { x: 200, y: 0 }];
    expect(separar(lejos, 38, 20)).toEqual(lejos);
    const monton = Array.from({ length: 9 }, (_, i) => ({ x: 100 + (i % 3), y: 100 + Math.floor(i / 3) }));
    separar(monton, 38, 20).forEach((p, i) => expect(dist(p, monton[i])).toBeLessThanOrEqual(20.001));
  });
});

describe("ubicar", () => {
  const marco = { w: 400, h: 300 };
  it("deja el nombre en su lugar si está libre", () => {
    expect(ubicar({ x: 200, y: 150, w: 80, h: 16 }, [], marco)).toEqual({ x: 200, y: 150 });
  });
  it("lo corre si un avatar lo tapa y lo oculta si no cabe", () => {
    const pin: Caja = { x: 200, y: 150, w: 36, h: 36 };
    const p = ubicar({ x: 200, y: 150, w: 80, h: 16 }, [pin], marco)!;
    expect(Math.abs(p.y - 150)).toBeGreaterThanOrEqual(26);
    expect(ubicar({ x: 200, y: 150, w: 80, h: 16 }, [{ ...pin, w: 300, h: 200 }], marco)).toBeNull();
  });
  it("no se corta en el borde, y fuera del lienzo no se dibuja", () => {
    expect(ubicar({ x: 10, y: 150, w: 80, h: 16 }, [], marco)!.x).toBe(46);
    expect(ubicar({ x: -30, y: 150, w: 80, h: 16 }, [], marco)).toBeNull();
  });
});
