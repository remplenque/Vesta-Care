import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Plano } from "@/lib/tipos";
import { limites } from "./geometria";
import { ladosConPuerta, muebles, parcela, sendero, vegetacion } from "./entorno";

const leer = (n: string) => JSON.parse(readFileSync(new URL(`../../../../../seed/planos/${n}.json`, import.meta.url), "utf8")) as Plano;
const aromos = leer("los-aromos");
const clara = leer("santa-clara");

describe("entorno del gemelo", () => {
  const L = limites(aromos);
  const P = parcela(aromos);
  const E = P.edificio;
  const v = vegetacion(aromos, L, P);
  const aPlano = (p: { x: number; z: number }) => ({ x: p.x + L.cx, y: L.cy - p.z });

  it("es determinista: el mismo plano da el mismo jardín", () => {
    expect(vegetacion(aromos, L, P)).toEqual(v);
  });

  it("planta árboles, pero ninguno dentro del edificio ni sobre el sendero", () => {
    expect(v.arboles.length + v.coniferas.length).toBeGreaterThan(12);
    const s = sendero(aromos, P)!;
    for (const a of [...v.arboles, ...v.coniferas]) {
      const p = aPlano(a);
      const enEdificio = p.x > E.x && p.x < E.x + E.w && p.y > E.y && p.y < E.y + E.h;
      const enSendero = p.x > s.rect.x - 1 && p.x < s.rect.x + s.rect.w + 1 && p.y > s.rect.y && p.y < s.rect.y + s.rect.h;
      expect(enEdificio, JSON.stringify(p)).toBe(false);
      expect(enSendero, JSON.stringify(p)).toBe(false);
    }
  });

  it("en los lados que mira la cámara (este y sur) los árboles quedan lejos y no tapan el edificio", () => {
    const patio = aromos.exterior![0];
    for (const a of [...v.arboles, ...v.coniferas]) {
      const p = aPlano(a);
      const enPatio = p.x >= patio.x && p.x <= patio.x + patio.w && p.y >= patio.y && p.y <= patio.y + patio.h;
      if (enPatio) continue; // los del patio van en su borde sur y son bajos
      const frente = p.y < E.y && p.y > E.y - 4.5 && p.x > E.x - 1.8 && p.x < E.x + E.w + 4.5;
      expect(frente, JSON.stringify(p)).toBe(false);
    }
  });

  it("el sendero sale del hall hacia el borde del terreno", () => {
    const s = sendero(aromos, P)!;
    const hall = aromos.zonas.find((z) => z.tipo === "hall")!;
    expect(s.rect.y + s.rect.h).toBeCloseTo(hall.y);
    expect(s.rect.y).toBeCloseTo(P.rect.y);
  });

  it("cada habitación tiene una cama por cama del plano, dentro de sus muros", () => {
    const m = muebles(aromos.zonas, aromos.zonas, L);
    for (const z of aromos.zonas.filter((z) => z.tipo === "habitacion")) {
      const cabeceras = m.filter((x) => {
        const p = aPlano(x);
        return x.mat === "madera" && x.sy > 0.7 && p.x > z.x && p.x < z.x + z.w && p.y > z.y && p.y < z.y + z.h;
      });
      expect(cabeceras.length, z.id).toBe(z.camas?.length ?? 1);
    }
    for (const x of m) {
      const p = aPlano(x);
      expect(aromos.zonas.some((z) => p.x >= z.x - 1e-6 && p.x <= z.x + z.w + 1e-6 && p.y >= z.y - 1e-6 && p.y <= z.y + z.h + 1e-6)).toBe(true);
    }
  });

  it("las puertas de las habitaciones dan al pasillo", () => {
    const h1 = clara.zonas.find((z) => z.id === "S101")!;
    expect([...ladosConPuerta(h1, clara.zonas)]).toEqual(["s"]);
  });
});
