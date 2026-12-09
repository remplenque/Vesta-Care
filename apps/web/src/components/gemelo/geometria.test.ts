import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Persona, Plano } from "@/lib/tipos";
import { limites, posicionesMarcadores, zonaDePersona } from "./geometria";

const plano = JSON.parse(readFileSync(new URL("../../../../../seed/planos/los-aromos.json", import.meta.url), "utf8")) as Plano;
const L = limites(plano);
const habitaciones = plano.zonas.filter((z) => z.tipo === "habitacion");

/** 60 residentes repartidos en las habitaciones, como en la prueba de rendimiento. */
const personas: Persona[] = Array.from({ length: 60 }, (_, i) => {
  const z = habitaciones[i % habitaciones.length];
  return { id: `p${i}`, apellidos: `Apellido ${i}`, habitacion: z.id, zona: z.id, cama: String.fromCharCode(65 + (i % 4)) } as Persona;
});

describe("zonaDePersona", () => {
  it("el modo base usa la habitación; el Pro, la zona del beacon", () => {
    const p = { habitacion: "H4", zona: "COM" } as Persona;
    expect(zonaDePersona(p, false)).toBe("H4");
    expect(zonaDePersona(p, true)).toBe("COM");
  });
  it("quien salió queda «fuera» en ambos modos", () => {
    expect(zonaDePersona({ habitacion: "H4", ubicacion_resumen: "fuera" } as Persona, false)).toBe("fuera");
  });
});

describe("posicionesMarcadores", () => {
  const pos = posicionesMarcadores(personas, plano, L, false);

  it("ubica a los 60 residentes", () => {
    expect(pos.size).toBe(60);
  });

  it("cada marcador cae dentro de su habitación", () => {
    for (const p of personas) {
      const m = pos.get(p.id)!;
      const z = plano.zonas.find((z) => z.id === p.habitacion)!;
      // las coordenadas del gemelo van centradas en el plano (x) y con y invertida (z)
      const x = m.x + L.cx;
      const y = L.cy - m.z;
      expect(x, p.id).toBeGreaterThanOrEqual(z.x);
      expect(x, p.id).toBeLessThanOrEqual(z.x + z.w);
      expect(y, p.id).toBeGreaterThanOrEqual(z.y);
      expect(y, p.id).toBeLessThanOrEqual(z.y + z.h);
    }
  });

  it("dos marcadores de la misma zona no se tapan (≥ 1,2 m entre centros)", () => {
    const porZona = new Map<string, { x: number; z: number }[]>();
    for (const m of pos.values()) porZona.set(m.zona, [...(porZona.get(m.zona) ?? []), m]);
    for (const lista of porZona.values())
      for (let i = 0; i < lista.length; i++)
        for (let j = i + 1; j < lista.length; j++) expect(Math.hypot(lista[i].x - lista[j].x, lista[i].z - lista[j].z)).toBeGreaterThanOrEqual(1.2 - 1e-9);
  });
});
