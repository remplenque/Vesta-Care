// El plano como dato: tipos de zona, plantilla y las cuentas del editor. Puro; se prueba en plano.test.ts.
import type { Plano, Zona } from "@/lib/tipos";

export const TIPOS: { tipo: Zona["tipo"]; nombre: string; token: string; w: number; h: number }[] = [
  { tipo: "habitacion", nombre: "Habitación", token: "--zona-habitacion", w: 4, h: 5 },
  { tipo: "pasillo", nombre: "Pasillo", token: "--zona-pasillo", w: 12, h: 2 },
  { tipo: "comedor", nombre: "Comedor", token: "--zona-comun", w: 8, h: 6 },
  { tipo: "estar", nombre: "Sala de estar", token: "--zona-comun", w: 6, h: 6 },
  { tipo: "enfermeria", nombre: "Enfermería", token: "--zona-enfermeria", w: 4, h: 5 },
  { tipo: "banos", nombre: "Baños", token: "--zona-enfermeria", w: 3, h: 4 },
  { tipo: "hall", nombre: "Hall", token: "--zona-hall", w: 5, h: 5 },
  { tipo: "patio", nombre: "Patio", token: "--zona-patio", w: 8, h: 6 },
];
export const META = Object.fromEntries(TIPOS.map((t) => [t.tipo, t]));

/** Plantilla (spec 10.3): pasillo central con N habitaciones al norte, hall y áreas comunes al sur. */
export function plantilla(n: number, piso = "P1"): Plano {
  const ancho = 4;
  const largo = Math.max(n * ancho, 12);
  const zonas: Zona[] = [{ id: "PAS", nombre: "Pasillo", tipo: "pasillo", piso, x: 0, y: 6, w: largo, h: 2 }];
  for (let i = 0; i < n; i++) {
    zonas.push({ id: `H${i + 1}`, nombre: `Habitación ${i + 1}`, tipo: "habitacion", piso, x: i * ancho, y: 8, w: ancho, h: 5, camas: ["A", "B"] });
  }
  const sur: [string, string, Zona["tipo"], number][] = [
    ["HALL", "Hall de entrada", "hall", 4],
    ["COM", "Comedor", "comedor", 6],
    ["EST", "Sala de estar", "estar", 5],
    ["ENF", "Enfermería", "enfermeria", 3],
    ["BAN", "Baños", "banos", 3],
  ];
  let x = 0;
  for (const [id, nombre, tipo, w] of sur) {
    if (x + w > largo) break;
    zonas.push({ id, nombre, tipo, piso, x, y: 0, w, h: 6 });
    x += w;
  }
  for (let i = 0; x + ancho <= largo; i++, x += ancho) {
    zonas.push({ id: `H${n + i + 1}`, nombre: `Habitación ${n + i + 1}`, tipo: "habitacion", piso, x, y: 0, w: ancho, h: 6, camas: ["A"] });
  }
  return { version: 1, pisos: [{ id: piso, nombre: "Piso 1", altura_m: 2.6 }], zonas, beacons: [], exterior: [] };
}

type Rect = { x: number; y: number; w: number; h: number };
const chocan = (a: Rect, b: Rect) => a.x < b.x + b.w - 1e-6 && a.x + a.w > b.x + 1e-6 && a.y < b.y + b.h - 1e-6 && a.y + a.h > b.y + 1e-6;

/** Pares de zonas del mismo piso que se enciman: nadie puede estar en dos piezas a la vez, y el reloj elige una. */
export function encimadas(zonas: Zona[]): [Zona, Zona][] {
  const out: [Zona, Zona][] = [];
  zonas.forEach((a, i) => zonas.slice(i + 1).forEach((b) => a.piso === b.piso && chocan(a, b) && out.push([a, b])));
  return out;
}

/** Dónde poner una zona nueva de w × h: el hueco libre más cerca del edificio, probando desde arriba a la izquierda. */
export function hueco(plano: Plano, piso: string, w: number, h: number): { x: number; y: number } {
  const primero = plano.pisos[0]?.id === piso;
  const ocupado: Rect[] = [...plano.zonas.filter((z) => z.piso === piso), ...(primero ? (plano.exterior ?? []) : [])];
  if (!ocupado.length) return { x: 0, y: 0 };
  const x0 = Math.floor(Math.min(...ocupado.map((r) => r.x)));
  const x1 = Math.ceil(Math.max(...ocupado.map((r) => r.x + r.w)));
  const y0 = Math.floor(Math.min(...ocupado.map((r) => r.y)));
  const y1 = Math.ceil(Math.max(...ocupado.map((r) => r.y + r.h)));
  const libre = (x: number, y: number) => !ocupado.some((r) => chocan({ x, y, w, h }, r));
  // Primero un hueco dentro del edificio; después, pegada por arriba (norte), donde siempre hay espacio.
  for (let y = y1 - h; y >= y0; y--) for (let x = x0; x + w <= x1; x++) if (libre(x, y)) return { x, y };
  let y = y1;
  while (!libre(x0, y)) y++;
  return { x: x0, y };
}

/** Nombre que cabe en `ancho` px del lienzo: entero, o acortado sin perder el número ("Hab. 3"), o con puntos suspensivos. */
export function nombreQueCabe(nombre: string, ancho: number, porLetra = 6.7) {
  const n = Math.floor(ancho / porLetra);
  if (nombre.length <= n) return nombre;
  const num = nombre.match(/^(\p{L}{3})\p{L}+\s(\S{1,4})$/u);
  if (num) {
    if (num[1].length + num[2].length + 2 <= n) return `${num[1]}. ${num[2]}`;
    if (num[2].length <= n) return num[2];
  }
  return n >= 4 ? `${nombre.slice(0, n - 1).trimEnd()}…` : "";
}

/** El mismo plano, aunque la base de datos haya devuelto las claves en otro orden. */
export function mismoPlano(a: Plano, b: Plano) {
  const orden = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(orden) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([p], [q]) => (p < q ? -1 : 1)).map(([k, x]) => [k, orden(x)])) : v;
  return a === b || JSON.stringify(orden(a)) === JSON.stringify(orden(b));
}
