import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Persona, Plano } from "@/lib/tipos";
import { PerspectiveCamera, Vector3 } from "three";
import { encuadrar, franjaFuera, limites, muros, posicionesMarcadores, puertas, zonaDePersona, type V3 } from "./geometria";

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

const residente = (x: Partial<Persona>) => ({ id: "x", apellidos: "X", estado: "ok", cama: "A", ...x }) as Persona;

describe("nadie se pierde en el plano", () => {
  it("quien está en el patio se dibuja en el patio", () => {
    const m = posicionesMarcadores([residente({ habitacion: "H4", zona: "patio" })], plano, L, true).get("x")!;
    const e = plano.exterior!.find((e) => e.id === "patio")!;
    expect(m.zona).toBe("patio");
    expect(m.x + L.cx).toBeGreaterThan(e.x);
    expect(m.x + L.cx).toBeLessThan(e.x + e.w);
  });
  it("si la zona del beacon ya no está en el plano, vale la habitación", () => {
    expect(posicionesMarcadores([residente({ habitacion: "H4", zona: "BORRADA" })], plano, L, true).get("x")!.zona).toBe("H4");
  });
  it("quien quitó el permiso de ubicación no se dibuja; quien no tiene monitoreo sí", () => {
    const sin = { habitacion: "H4", zona: null, ubicacion_autorizada: false };
    expect(posicionesMarcadores([residente(sin)], plano, L, true).size).toBe(0);
    expect(posicionesMarcadores([residente({ ...sin, estado: "sin_monitoreo" })], plano, L, true).size).toBe(1);
  });
  it("un plano sin zonas da límites finitos y no rompe con alguien afuera", () => {
    const vacio = { ...plano, zonas: [], exterior: [] };
    const l = limites(vacio);
    expect(Object.values(l).every(Number.isFinite)).toBe(true);
    expect(posicionesMarcadores([residente({ ubicacion_resumen: "fuera" } as Partial<Persona>)], vacio, l, true).size).toBe(0);
  });
});

describe("franja de afuera", () => {
  const z = (id: string, tipo: string, x: number, y: number, w: number, h: number) => ({ id, nombre: id, tipo, piso: "P1", x, y, w, h }) as Plano["zonas"][number];
  it("no cae encima de otra pieza ni del patio", () => {
    const p = { zonas: [z("HALL", "hall", 5, 5, 4, 4), z("A", "habitacion", 0, 5, 5, 4), z("B", "habitacion", 5, 0, 4, 5)], exterior: [] };
    const f = franjaFuera(p)!;
    for (const o of p.zonas) expect(f.x < o.x + o.w && f.x + f.w > o.x && f.y < o.y + o.h && f.y + f.h > o.y, o.id).toBe(false);
  });
});

describe("puertas", () => {
  it("la puerta corta los dos muros que comparten la línea", () => {
    const zonas = [
      { id: "HALL", nombre: "", tipo: "hall", piso: "P1", x: 0, y: 0, w: 6, h: 6 },
      { id: "ENF", nombre: "", tipo: "enfermeria", piso: "P1", x: 6, y: 0, w: 4, h: 6 },
    ] as Plano["zonas"];
    const l = limites({ zonas });
    const [puerta] = puertas(zonas);
    expect(puerta).toEqual({ horiz: false, linea: 6, centro: 3 });
    // ningún tramo de muro vertical cerca de x = 6 cubre el centro del vano
    const tapan = muros(zonas, l).filter((m) => m.rot !== 0 && Math.abs(m.x + l.cx - 6) < 0.3 && Math.abs(l.cy - m.z - 3) < m.largo / 2);
    expect(tapan).toEqual([]);
  });
});

describe("encuadrar", () => {
  const caja: V3[] = [-12, 12].flatMap((x) => [0, 4].flatMap((y) => [-8, 8].map((z): V3 => [x, y, z])));
  it("deja todo el edificio dentro del lienzo, apaisado o vertical", () => {
    for (const [w, h] of [[1200, 700], [360, 420]]) {
      const { mira, distancia, hacia } = encuadrar(caja, 0.575, 0.93, w, h, 35);
      const cam = new PerspectiveCamera(35, w / h, 0.5, 400);
      cam.position.set(...(mira.map((m, i) => m + hacia[i] * distancia) as V3));
      cam.lookAt(...mira);
      cam.updateMatrixWorld();
      for (const p of caja) {
        const v = new Vector3(...p).project(cam);
        expect(Math.max(Math.abs(v.x), Math.abs(v.y)), `${w}×${h} ${p}`).toBeLessThanOrEqual(1);
      }
    }
  });
});
