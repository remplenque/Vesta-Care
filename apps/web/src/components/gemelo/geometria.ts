// Geometría del plano → escena. Plano en metros, origen abajo a la izquierda; en three: X = x, Z = −y, Y = arriba.
import type { Persona, Plano, Zona } from "@/lib/tipos";

export interface Limites {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
  ancho: number;
  alto: number;
}

export function limites(plano: Plano): Limites {
  const r = [...plano.zonas, ...(plano.exterior ?? [])];
  const minX = Math.min(...r.map((z) => z.x));
  const maxX = Math.max(...r.map((z) => z.x + z.w));
  const minY = Math.min(...r.map((z) => z.y));
  const maxY = Math.max(...r.map((z) => z.y + z.h));
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, ancho: maxX - minX, alto: maxY - minY };
}

/** Centro de una zona en coordenadas de escena (ya centrado). */
export const centro = (z: { x: number; y: number; w: number; h: number }, L: Limites): [number, number] => [
  z.x + z.w / 2 - L.cx,
  -(z.y + z.h / 2 - L.cy),
];

export interface Muro {
  x: number; // centro escena
  z: number;
  largo: number;
  rot: number; // 0 = a lo largo de X
}

const GROSOR = 0.14;
const PUERTA = 1.1;

/** Muros perimetrales por zona, con una puerta donde la zona toca un pasillo o un hall. El pasillo no lleva muros. */
export function muros(zonas: Zona[], L: Limites): Muro[] {
  const out: Muro[] = [];
  const abiertas = new Set(["pasillo"]);
  const conectores = zonas.filter((z) => z.tipo === "pasillo" || z.tipo === "hall");
  for (const z of zonas) {
    if (abiertas.has(z.tipo)) continue;
    const lados: { a: [number, number]; b: [number, number]; horiz: boolean; normal: [number, number] }[] = [
      { a: [z.x, z.y], b: [z.x + z.w, z.y], horiz: true, normal: [0, -1] },
      { a: [z.x, z.y + z.h], b: [z.x + z.w, z.y + z.h], horiz: true, normal: [0, 1] },
      { a: [z.x, z.y], b: [z.x, z.y + z.h], horiz: false, normal: [-1, 0] },
      { a: [z.x + z.w, z.y], b: [z.x + z.w, z.y + z.h], horiz: false, normal: [1, 0] },
    ];
    for (const l of lados) {
      // ¿Este lado toca un pasillo/hall? Entonces lleva puerta al medio del tramo compartido.
      let puerta: number | null = null;
      for (const c of conectores) {
        if (c.id === z.id) continue;
        if (l.horiz) {
          const yLado = l.a[1];
          const toca = Math.abs(yLado - c.y) < 1e-6 || Math.abs(yLado - (c.y + c.h)) < 1e-6;
          const ini = Math.max(l.a[0], c.x);
          const fin = Math.min(l.b[0], c.x + c.w);
          if (toca && fin - ini >= PUERTA + 0.4) puerta = (ini + fin) / 2;
        } else {
          const xLado = l.a[0];
          const toca = Math.abs(xLado - c.x) < 1e-6 || Math.abs(xLado - (c.x + c.w)) < 1e-6;
          const ini = Math.max(l.a[1], c.y);
          const fin = Math.min(l.b[1], c.y + c.h);
          if (toca && fin - ini >= PUERTA + 0.4) puerta = (ini + fin) / 2;
        }
        if (puerta != null) break;
      }
      const ini = l.horiz ? l.a[0] : l.a[1];
      const fin = l.horiz ? l.b[0] : l.b[1];
      const tramos: [number, number][] = puerta == null ? [[ini, fin]] : [[ini, puerta - PUERTA / 2], [puerta + PUERTA / 2, fin]];
      for (const [s, e] of tramos) {
        if (e - s < 0.05) continue;
        const m = (s + e) / 2;
        // desplazado medio grosor hacia adentro para no solaparse con la zona vecina
        const ox = -l.normal[0] * (GROSOR / 2);
        const oy = -l.normal[1] * (GROSOR / 2);
        const px = l.horiz ? m : l.a[0] + ox;
        const py = l.horiz ? l.a[1] + oy : m;
        out.push({ x: px - L.cx, z: -(py - L.cy), largo: e - s, rot: l.horiz ? 0 : Math.PI / 2 });
      }
    }
  }
  return out;
}

export const GROSOR_MURO = GROSOR;

/** Zona que se usa para ubicar a una persona en el gemelo (spec 10.1). */
export function zonaDePersona(p: Persona, pro: boolean): string | null {
  if (p.ubicacion_resumen === "fuera" || p.zona === "fuera") return "fuera";
  if (pro) return p.zona ?? p.habitacion ?? null;
  return p.habitacion ?? p.zona ?? null;
}

/** Posiciones en grilla dentro de cada zona, sin superponerse. */
export function posicionesMarcadores(
  personas: Persona[],
  plano: Plano,
  L: Limites,
  pro: boolean,
): Map<string, { x: number; z: number; zona: string; piso: string }> {
  const porZona = new Map<string, Persona[]>();
  for (const p of personas) {
    const z = zonaDePersona(p, pro);
    if (!z) continue;
    porZona.set(z, [...(porZona.get(z) ?? []), p]);
  }
  const out = new Map<string, { x: number; z: number; zona: string; piso: string }>();
  const zonas = new Map(plano.zonas.map((z) => [z.id, z]));
  const hall = plano.zonas.find((z) => z.tipo === "hall") ?? plano.zonas[0];
  for (const [zid, lista] of porZona) {
    let rect: { x: number; y: number; w: number; h: number; piso: string };
    if (zid === "fuera") {
      // "Afuera": franja frente al hall, fuera del edificio.
      rect = { x: hall.x - 3.2, y: hall.y, w: 2.6, h: Math.max(2.6, hall.h), piso: hall.piso };
    } else {
      const z = zonas.get(zid);
      if (!z) continue;
      rect = { ...z, piso: z.piso };
    }
    const n = lista.length;
    // Separación según el tamaño de la zona: en isométrico los avatares (32 px) no deben taparse.
    const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt((n * rect.w) / rect.h)) || 1));
    const filas = Math.ceil(n / cols);
    const sepX = Math.min(3, Math.max(1.2, (rect.w - 0.8) / cols));
    const sepY = Math.min(3, Math.max(1.2, (rect.h - 0.8) / filas));
    lista
      .slice()
      .sort((a, b) => (a.cama ?? "").localeCompare(b.cama ?? "") || a.apellidos.localeCompare(b.apellidos))
      .forEach((p, i) => {
        const c = i % cols;
        const f = Math.floor(i / cols);
        const enFila = Math.min(cols, n - f * cols);
        const x = rect.x + rect.w / 2 + (c - (enFila - 1) / 2) * sepX;
        const y = rect.y + rect.h / 2 - (f - (filas - 1) / 2) * sepY;
        out.set(p.id, { x: x - L.cx, z: -(y - L.cy), zona: zid, piso: rect.piso });
      });
  }
  return out;
}
