import { describe, expect, it } from "vitest";
import type { Plano, Zona } from "@/lib/tipos";
import { encimadas, hueco, mismoPlano, nombreQueCabe, plantilla } from "./plano";

describe("hueco", () => {
  it("cada zona nueva cae en un lugar libre, aunque se agreguen muchas", () => {
    let p = plantilla(6);
    for (let i = 0; i < 12; i++) {
      const z: Zona = { id: `N${i}`, nombre: `N${i}`, tipo: "habitacion", piso: "P1", ...hueco(p, "P1", 4, 5), w: 4, h: 5 };
      p = { ...p, zonas: [...p.zonas, z] };
      expect(encimadas(p.zonas)).toEqual([]);
    }
  });
  it("respeta el patio en el primer piso y parte de cero en uno vacío", () => {
    const p: Plano = { ...plantilla(6), exterior: [{ id: "patio", nombre: "Patio", x: 0, y: 13, w: 24, h: 10 }] };
    expect(hueco(p, "P1", 4, 5).y).toBe(23);
    expect(hueco(p, "P2", 4, 5)).toEqual({ x: 0, y: 0 });
  });
});

it("la plantilla no trae zonas encimadas", () => {
  for (const n of [1, 3, 6, 12, 40]) expect(encimadas(plantilla(n).zonas)).toEqual([]);
});

it("nombreQueCabe conserva el número de la habitación", () => {
  expect(nombreQueCabe("Habitación 3", 200)).toBe("Habitación 3");
  expect(nombreQueCabe("Habitación 3", 50)).toBe("Hab. 3");
  expect(nombreQueCabe("Habitación 12", 20)).toBe("12");
  expect(nombreQueCabe("Sala de estar", 60)).toBe("Sala de…");
  expect(nombreQueCabe("Baños", 10)).toBe("");
});

it("mismoPlano ignora el orden de las claves, no los cambios", () => {
  const p = plantilla(3);
  const otro = JSON.parse(JSON.stringify({ zonas: p.zonas, pisos: p.pisos, version: p.version, exterior: p.exterior, beacons: p.beacons })) as Plano;
  expect(mismoPlano(p, otro)).toBe(true);
  expect(mismoPlano(p, { ...otro, zonas: otro.zonas.slice(1) })).toBe(false);
});
