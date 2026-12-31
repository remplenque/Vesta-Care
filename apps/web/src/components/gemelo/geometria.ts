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

type Rect = { x: number; y: number; w: number; h: number };

/** Terreno de un plano sin zonas (borrador recién vaciado): sin él, los límites serían infinitos y la cámara se rompe. */
export const PLANO_VACIO: Rect = { x: 0, y: 0, w: 10, h: 10 };

export function limites(plano: Pick<Plano, "zonas" | "exterior">): Limites {
  const todo = [...plano.zonas, ...(plano.exterior ?? [])];
  const r: Rect[] = todo.length ? todo : [PLANO_VACIO];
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

export interface Puerta {
  horiz: boolean;
  /** Línea del muro: y si es horizontal, x si es vertical. */
  linea: number;
  /** Centro del vano a lo largo del muro. */
  centro: number;
}

const conecta = (z: Zona) => z.tipo === "pasillo" || z.tipo === "hall";
const igual = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Lados de una zona: la línea del muro y el tramo que ocupa. */
const lados = (z: Rect) =>
  [
    { horiz: true, linea: z.y, ini: z.x, fin: z.x + z.w, adentro: 1 },
    { horiz: true, linea: z.y + z.h, ini: z.x, fin: z.x + z.w, adentro: -1 },
    { horiz: false, linea: z.x, ini: z.y, fin: z.y + z.h, adentro: 1 },
    { horiz: false, linea: z.x + z.w, ini: z.y, fin: z.y + z.h, adentro: -1 },
  ] as const;

/** Una puerta por lado de zona que toca un pasillo o un hall, al medio del tramo compartido. */
export function puertas(zonas: Zona[]): Puerta[] {
  const out: Puerta[] = [];
  for (const z of zonas) {
    if (z.tipo === "pasillo") continue;
    for (const l of lados(z)) {
      for (const c of zonas) {
        // Entre dos halls la puerta la pone uno solo: si no, quedaría repetida.
        if (c.id === z.id || !conecta(c) || (z.tipo === "hall" && c.tipo === "hall" && c.id < z.id)) continue;
        const toca = l.horiz ? igual(l.linea, c.y) || igual(l.linea, c.y + c.h) : igual(l.linea, c.x) || igual(l.linea, c.x + c.w);
        const ini = Math.max(l.ini, l.horiz ? c.x : c.y);
        const fin = Math.min(l.fin, l.horiz ? c.x + c.w : c.y + c.h);
        if (!toca || fin - ini < PUERTA + 0.4) continue;
        out.push({ horiz: l.horiz, linea: l.linea, centro: (ini + fin) / 2 });
        break;
      }
    }
  }
  return out;
}

/**
 * Muros perimetrales por zona. Cada vano se abre en los dos muros que comparten esa línea: el de la pieza y el del hall
 * (si no, la puerta daba contra el muro del vecino). El pasillo no lleva muros. `extra`: vanos que no salen de las
 * zonas, como la entrada desde el sendero.
 */
export function muros(zonas: Zona[], L: Limites, extra: Puerta[] = []): Muro[] {
  const out: Muro[] = [];
  const vanos = [...puertas(zonas), ...extra];
  for (const z of zonas) {
    if (z.tipo === "pasillo") continue;
    for (const l of lados(z)) {
      const cortes = vanos
        .filter((p) => p.horiz === l.horiz && igual(p.linea, l.linea) && p.centro > l.ini && p.centro < l.fin)
        .map((p) => p.centro)
        .sort((a, b) => a - b);
      let desde = l.ini;
      for (const c of [...cortes, Infinity]) {
        const hasta = Math.min(l.fin, c - PUERTA / 2);
        if (hasta - desde >= 0.05) {
          const m = (desde + hasta) / 2;
          // desplazado medio grosor hacia adentro para no solaparse con la zona vecina
          const px = l.horiz ? m : l.linea + (l.adentro * GROSOR) / 2;
          const py = l.horiz ? l.linea + (l.adentro * GROSOR) / 2 : m;
          out.push({ x: px - L.cx, z: -(py - L.cy), largo: hasta - desde, rot: l.horiz ? 0 : Math.PI / 2 });
        }
        desde = Math.max(desde, c + PUERTA / 2);
      }
    }
  }
  return out;
}

export const GROSOR_MURO = GROSOR;

/** Zona que se usa para ubicar a una persona en el gemelo (spec 10.1). */
export function zonaDePersona(p: Persona, pro: boolean): string | null {
  // Quien quitó el permiso de ubicación no se dibuja: ni en su pieza, porque se leería como "está ahí". Sigue en la
  // tira de residentes y en sus alertas. Quien nunca autorizó nada sí aparece, en gris y sin monitoreo, en su habitación.
  if (p.ubicacion_autorizada === false && p.estado !== "sin_monitoreo") return null;
  if (p.ubicacion_resumen === "fuera" || p.zona === "fuera") return "fuera";
  if (pro) return p.zona ?? p.habitacion ?? null;
  return p.habitacion ?? p.zona ?? null;
}

const chocan = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/**
 * "Afuera": franja junto al hall donde se ubica a quien salió. Prefiere el oeste; si ese lado da a otra pieza o al
 * patio, prueba los demás. Sin hall sirve cualquier zona, y sin zonas no hay dónde.
 */
export function franjaFuera(plano: Pick<Plano, "zonas" | "exterior">): Rect | null {
  const hall = plano.zonas.find((z) => z.tipo === "hall") ?? plano.zonas[0];
  if (!hall) return null;
  const ocupado = [...plano.zonas.filter((z) => z.piso === hall.piso), ...(plano.exterior ?? [])];
  const alto = Math.max(2.6, hall.h);
  const ancho = Math.max(2.6, hall.w);
  const lugares: Rect[] = [
    { x: hall.x - 3.2, y: hall.y, w: 2.6, h: alto },
    { x: hall.x, y: hall.y - 3.2, w: ancho, h: 2.6 },
    { x: hall.x + hall.w + 0.6, y: hall.y, w: 2.6, h: alto },
    { x: hall.x, y: hall.y + hall.h + 0.6, w: ancho, h: 2.6 },
  ];
  return lugares.find((r) => !ocupado.some((z) => chocan(r, z))) ?? { x: Math.min(...ocupado.map((z) => z.x)) - 3.2, y: hall.y, w: 2.6, h: alto };
}

/** Dónde dibujar a alguien: zona, patio o la franja de "afuera", con su piso. null si ese lugar no está en el plano. */
export function lugarDe(plano: Plano, id: string | null | undefined): (Rect & { piso: string }) | null {
  if (!id) return null;
  const base = plano.pisos[0]?.id ?? "P1";
  if (id === "fuera") {
    const r = franjaFuera(plano);
    return r && { ...r, piso: (plano.zonas.find((z) => z.tipo === "hall") ?? plano.zonas[0])?.piso ?? base };
  }
  const z = plano.zonas.find((z) => z.id === id);
  if (z) return z;
  const e = plano.exterior?.find((e) => e.id === id);
  return e ? { ...e, piso: base } : null;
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
    // Si el reloj la vio en un lugar que ya no está en el plano, vale su habitación: nadie desaparece del turno.
    const vista = zonaDePersona(p, pro);
    const z = vista && [vista, p.habitacion].find((id) => lugarDe(plano, id));
    if (!z) continue;
    porZona.set(z, [...(porZona.get(z) ?? []), p]);
  }
  const out = new Map<string, { x: number; z: number; zona: string; piso: string }>();
  for (const [zid, lista] of porZona) {
    const rect = lugarDe(plano, zid)!;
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

export type V3 = [number, number, number];

/** Ejes de una cámara que mira desde (azimut, polar), con la convención esférica de three.js. */
function ejes(azimut: number, polar: number) {
  const [sa, ca, sp, cp] = [Math.sin(azimut), Math.cos(azimut), Math.sin(polar), Math.cos(polar)];
  return { hacia: [sp * sa, cp, sp * ca] as V3, derecha: [ca, 0, -sa] as V3, arriba: [-cp * sa, sp, -cp * ca] as V3 };
}
const punto = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Encuadre inicial: el punto a mirar y el zoom (ortográfica) o la distancia (perspectiva, con `fov` en grados) para que
 * todos los puntos quepan en un lienzo de w × h. `aire`: fracción del lienzo que se ocupa.
 */
export function encuadrar(puntos: V3[], azimut: number, polar: number, w: number, h: number, fov?: number, aire = 0.9) {
  const { hacia, derecha, arriba } = ejes(azimut, polar);
  const us = puntos.map((p) => punto(p, derecha));
  const vs = puntos.map((p) => punto(p, arriba));
  const medio = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
  const uc = medio(us);
  const vc = medio(vs);
  const centro = [0, 1, 2].map((i) => derecha[i] * uc + arriba[i] * vc) as V3;
  // Se lleva al suelo a lo largo de la mirada: se ve igual y la cámara gira en torno a algo que existe.
  const k = centro[1] / hacia[1];
  const mira = centro.map((c, i) => c - hacia[i] * k) as V3;
  const W = Math.max(1, w);
  const H = Math.max(1, h);
  const zoom = Math.min((W * aire) / Math.max(1, Math.max(...us) - Math.min(...us)), (H * aire) / Math.max(1, Math.max(...vs) - Math.min(...vs)));
  if (fov == null) return { mira, zoom, distancia: 60, hacia };
  const tv = Math.tan((fov * Math.PI) / 360) * aire;
  const th = tv * (W / H);
  const distancia = Math.max(
    ...puntos.map((p, i) => Math.max(Math.abs(us[i] - uc) / th, Math.abs(vs[i] - vc) / tv) + punto([p[0] - mira[0], p[1] - mira[1], p[2] - mira[2]], hacia)),
  );
  return { mira, zoom, distancia, hacia };
}
