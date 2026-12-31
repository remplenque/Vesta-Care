// Entorno del gemelo: terreno, vegetación y muebles. Todo puro y determinista (misma semilla → mismo jardín), en
// coordenadas de escena: X = x − cx, Z = −(y − cy), Y arriba. Las pruebas viven en entorno.test.ts.
import type { Plano, Zona } from "@/lib/tipos";
import { franjaFuera, PLANO_VACIO, type Limites, type Puerta } from "./geometria";

/** Generador pseudoaleatorio determinista (mulberry32). */
export function azar(semilla: number) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function semillaDe(texto: string) {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Rect = { x: number; y: number; w: number; h: number };
const dentro = (px: number, py: number, r: Rect, m = 0) => px > r.x - m && px < r.x + r.w + m && py > r.y - m && py < r.y + r.h + m;
const caja = (rs: Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};

/** Margen de jardín alrededor de lo construido (m). */
export const MARGEN_PARCELA = 9;

export interface Parcela {
  /** Rectángulo del terreno en metros del plano. */
  rect: Rect;
  /** Huella del edificio (todas las zonas interiores). */
  edificio: Rect;
}

export function parcela(plano: Plano): Parcela {
  const edificio = caja(plano.zonas.length ? plano.zonas : [PLANO_VACIO]);
  const todo = caja([edificio, ...(plano.exterior ?? [])]);
  const m = MARGEN_PARCELA;
  return { rect: { x: todo.x - m, y: todo.y - m, w: todo.w + 2 * m, h: todo.h + 2 * m }, edificio };
}

export type Lado = "n" | "s" | "e" | "o";

/** Lados de una zona que tocan un pasillo o un hall en un tramo con espacio para una puerta (los de muros()). */
export function ladosConPuerta(z: Zona, zonas: Zona[]): Set<Lado> {
  const out = new Set<Lado>();
  for (const c of zonas) {
    if (c.id === z.id || (c.tipo !== "pasillo" && c.tipo !== "hall")) continue;
    const solapeX = Math.min(z.x + z.w, c.x + c.w) - Math.max(z.x, c.x);
    const solapeY = Math.min(z.y + z.h, c.y + c.h) - Math.max(z.y, c.y);
    if (solapeX >= 1.5 && Math.abs(z.y + z.h - c.y) < 1e-6) out.add("n");
    if (solapeX >= 1.5 && Math.abs(z.y - (c.y + c.h)) < 1e-6) out.add("s");
    if (solapeY >= 1.5 && Math.abs(z.x + z.w - c.x) < 1e-6) out.add("e");
    if (solapeY >= 1.5 && Math.abs(z.x - (c.x + c.w)) < 1e-6) out.add("o");
  }
  return out;
}

export interface Sendero {
  rect: Rect;
}

/**
 * Sendero de la entrada: del hall al borde del terreno, por el lado del hall que da al exterior (prefiere el sur, que es
 * el que mira la cámara). Sin hall en el borde, no hay sendero.
 */
export function sendero(plano: Plano, P: Parcela): Sendero | null {
  const hall = plano.zonas.find((z) => z.tipo === "hall");
  if (!hall) return null;
  const E = P.edificio;
  const R = P.rect;
  const ancho = 1.6;
  const cx = hall.x + hall.w / 2;
  const cy = hall.y + hall.h / 2;
  if (Math.abs(hall.y - E.y) < 1e-6) return { rect: { x: cx - ancho / 2, y: R.y, w: ancho, h: hall.y - R.y } };
  if (Math.abs(hall.x - E.x) < 1e-6) return { rect: { x: R.x, y: cy - ancho / 2, w: hall.x - R.x, h: ancho } };
  if (Math.abs(hall.x + hall.w - (E.x + E.w)) < 1e-6) return { rect: { x: hall.x + hall.w, y: cy - ancho / 2, w: R.x + R.w - hall.x - hall.w, h: ancho } };
  if (Math.abs(hall.y + hall.h - (E.y + E.h)) < 1e-6) return { rect: { x: cx - ancho / 2, y: hall.y + hall.h, w: ancho, h: R.y + R.h - hall.y - hall.h } };
  return null;
}

/** Vano de la entrada: donde el sendero llega al hall. Sin él, el camino terminaba en un muro. */
export function entrada(plano: Plano, P: Parcela): Puerta | null {
  const s = sendero(plano, P)?.rect;
  const hall = plano.zonas.find((z) => z.tipo === "hall");
  if (!s || !hall) return null;
  if (s.w <= s.h) return { horiz: true, linea: s.y < hall.y ? hall.y : hall.y + hall.h, centro: s.x + s.w / 2 };
  return { horiz: false, linea: s.x < hall.x ? hall.x : hall.x + hall.w, centro: s.y + s.h / 2 };
}

export interface Planta {
  x: number;
  z: number;
  escala: number;
  /** 0–2: tono de follaje. */
  tono: number;
  giro: number;
}

export interface Vegetacion {
  arboles: Planta[];
  coniferas: Planta[];
  arbustos: Planta[];
  flores: Planta[];
}

/**
 * Árboles en el terreno, sin tapar el edificio: en los lados que mira la cámara (este y sur, azimut 45°) quedan a ≥ 4,5 m;
 * en los de atrás, a ≥ 1,8 m. Arbustos al pie de los muros exteriores, flores en los patios.
 */
export function vegetacion(plano: Plano, L: Limites, P: Parcela): Vegetacion {
  const r = azar(semillaDe(plano.zonas.map((z) => z.id).join("|") + (plano.exterior ?? []).map((e) => e.id).join("|")));
  const E = P.edificio;
  const R = P.rect;
  const s = sendero(plano, P);
  const fuera = franjaFuera(plano);
  const patios = plano.exterior ?? [];
  const libres: Rect[] = [...(s ? [s.rect] : []), ...(fuera ? [fuera] : [])];
  const aEscena = (x: number, y: number) => ({ x: x - L.cx, z: -(y - L.cy) });
  const v: Vegetacion = { arboles: [], coniferas: [], arbustos: [], flores: [] };

  // Árboles: grilla con jitter de 3,4 m sobre el terreno.
  const paso = 3.4;
  for (let gy = R.y + 1.4; gy < R.y + R.h - 1; gy += paso) {
    for (let gx = R.x + 1.4; gx < R.x + R.w - 1; gx += paso) {
      const x = gx + (r() - 0.5) * paso * 0.7;
      const y = gy + (r() - 0.5) * paso * 0.7;
      if (x < R.x + 1 || x > R.x + R.w - 1 || y < R.y + 1 || y > R.y + R.h - 1) continue;
      // Distancia mínima al edificio según el lado: cerca (este/sur) 4,5 m; lejos (oeste/norte) 1,8 m.
      const izq = E.x - 1.8;
      const der = E.x + E.w + 4.5;
      const abajo = E.y - 4.5;
      const arriba = E.y + E.h + 1.8;
      if (x > izq && x < der && y > abajo && y < arriba) continue;
      if (libres.some((q) => dentro(x, y, q, 1.4))) continue;
      if (patios.some((q) => dentro(x, y, q, 0.6))) continue;
      if (r() < 0.32) continue;
      const p = { ...aEscena(x, y), escala: 0.8 + r() * 0.55, tono: Math.floor(r() * 3), giro: r() * Math.PI * 2 };
      (r() < 0.3 ? v.coniferas : v.arboles).push(p);
    }
  }

  // Patios: árboles en el borde lejano al edificio (el que no tapa) y flores en los bordes.
  for (const q of patios) {
    const lejos = q.y + q.h <= E.y + 1e-6 ? q.y + 1.1 : q.y + q.h - 1.1; // patio al sur: borde sur; si no, borde norte
    const n = Math.max(2, Math.round(q.w / 4.5));
    for (let i = 0; i < n; i++) {
      const x = q.x + ((i + 0.5) * q.w) / n + (r() - 0.5) * 0.6;
      v.arboles.push({ ...aEscena(x, lejos), escala: 0.62 + r() * 0.2, tono: Math.floor(r() * 3), giro: r() * Math.PI * 2 });
    }
    for (let x = q.x + 0.5; x < q.x + q.w - 0.4; x += 0.42) {
      for (const y of [q.y + q.h - 0.45, q.y + 0.45]) {
        if (r() < 0.35) continue;
        v.flores.push({ ...aEscena(x + (r() - 0.5) * 0.2, y + (r() - 0.5) * 0.3), escala: 0.7 + r() * 0.5, tono: Math.floor(r() * 2), giro: 0 });
      }
    }
  }

  // Arbustos al pie del edificio (por fuera), salvo frente al sendero, la franja de "fuera" y los patios.
  const lados: { a: [number, number]; b: [number, number]; n: [number, number] }[] = [
    { a: [E.x, E.y], b: [E.x + E.w, E.y], n: [0, -1] },
    { a: [E.x, E.y + E.h], b: [E.x + E.w, E.y + E.h], n: [0, 1] },
    { a: [E.x, E.y], b: [E.x, E.y + E.h], n: [-1, 0] },
    { a: [E.x + E.w, E.y], b: [E.x + E.w, E.y + E.h], n: [1, 0] },
  ];
  for (const l of lados) {
    const largo = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
    for (let t = 0.9; t < largo - 0.6; t += 1.25) {
      const f = t / largo;
      const x = l.a[0] + (l.b[0] - l.a[0]) * f + l.n[0] * 0.95;
      const y = l.a[1] + (l.b[1] - l.a[1]) * f + l.n[1] * 0.95;
      if (libres.some((q) => dentro(x, y, q, 0.9)) || patios.some((q) => dentro(x, y, q, 0.3))) continue;
      if (r() < 0.25) continue;
      v.arbustos.push({ ...aEscena(x, y), escala: 0.55 + r() * 0.45, tono: Math.floor(r() * 3), giro: r() * Math.PI });
    }
  }
  return v;
}

/** Material de cada mueble: el gemelo lo traduce a un token de color. */
export type MaterialMueble = "madera" | "tela" | "blanco" | "sofa" | "metal" | "maceta" | "planta";
export type FormaMueble = "caja" | "cilindro" | "esfera";

export interface Mueble {
  forma: FormaMueble;
  mat: MaterialMueble;
  /** Centro en escena (y = altura del centro). */
  x: number;
  y: number;
  z: number;
  /** Tamaño en X, Y, Z (cilindro: diámetro en X/Z; esfera: diámetro). */
  sx: number;
  sy: number;
  sz: number;
}

const PISO = 0.08; // cara superior de los pisos de zona

/**
 * Muebles simples por tipo de zona (camas, mesas, sillones, mesón, plantas): lo justo para leer cada sala de un vistazo.
 * Se trabaja en el marco de un muro: `a` corre a lo largo del muro y `d` entra a la sala.
 */
export function muebles(zonas: Zona[], todas: Zona[], L: Limites, ent: Puerta | null = null): Mueble[] {
  const todos: Mueble[] = [];
  for (const z of zonas) {
    const out: Mueble[] = [];
    const puertas = ladosConPuerta(z, todas);
    const opuesto: Record<Lado, Lado> = { n: "s", s: "n", e: "o", o: "e" };
    // Muro "del fondo": el opuesto a una puerta (o el norte si no hay).
    const conPuerta = (["s", "n", "o", "e"] as Lado[]).find((l) => puertas.has(l));
    const fondo: Lado = conPuerta ? opuesto[conPuerta] : "n";
    const marco = (lado: Lado) => {
      // Origen en el extremo izquierdo del muro mirando hacia adentro.
      switch (lado) {
        case "n":
          return { o: [z.x, z.y + z.h], a: [1, 0], d: [0, -1], largo: z.w, prof: z.h };
        case "s":
          return { o: [z.x + z.w, z.y], a: [-1, 0], d: [0, 1], largo: z.w, prof: z.h };
        case "e":
          return { o: [z.x + z.w, z.y + z.h], a: [0, -1], d: [-1, 0], largo: z.h, prof: z.w };
        case "o":
          return { o: [z.x, z.y], a: [0, 1], d: [1, 0], largo: z.h, prof: z.w };
      }
    };
    /** Caja en el marco del muro: `t` a lo largo, `u` hacia adentro (desde el muro), `ancho` × `fondo` × `alto`, apoyada en `base`. */
    const poner = (m: ReturnType<typeof marco>, forma: FormaMueble, mat: MaterialMueble, t: number, u: number, ancho: number, prof: number, alto: number, base = 0) => {
      const px = m.o[0] + m.a[0] * t + m.d[0] * u;
      const py = m.o[1] + m.a[1] * t + m.d[1] * u;
      const aLoLargoX = m.a[0] !== 0;
      out.push({
        forma,
        mat,
        x: px - L.cx,
        y: PISO + base + alto / 2,
        z: -(py - L.cy),
        sx: aLoLargoX ? ancho : prof,
        sy: alto,
        sz: aLoLargoX ? prof : ancho,
      });
    };
    const planta = (m: ReturnType<typeof marco>, t: number, u: number, k = 1) => {
      poner(m, "cilindro", "maceta", t, u, 0.42 * k, 0.42 * k, 0.38 * k);
      poner(m, "esfera", "planta", t, u, 0.78 * k, 0.78 * k, 0.7 * k, 0.32 * k);
    };

    if (z.tipo === "habitacion") {
      const m = marco(fondo);
      const n = Math.max(1, Math.min(z.camas?.length || 1, Math.floor((m.largo - 0.3) / 1.5)));
      if (m.prof < 2.6) continue;
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) * m.largo) / n;
        poner(m, "caja", "madera", t, 0.1, 0.98, 0.08, 0.78); // cabecera
        poner(m, "caja", "madera", t, 1.13, 0.96, 2.0, 0.26); // base
        poner(m, "caja", "blanco", t, 0.42, 0.66, 0.36, 0.1, 0.26); // almohada
        poner(m, "caja", "tela", t, 1.38, 0.98, 1.5, 0.12, 0.24); // frazada
        // Velador a la derecha de la cabecera, si cabe dentro del tramo de esta cama.
        const tramo = m.largo / n;
        if (t + 0.76 + 0.22 < (i + 1) * tramo - 0.05) poner(m, "caja", "madera", t + 0.76, 0.32, 0.44, 0.42, 0.48);
      }
      // Sillón junto a la ventana (muro opuesto), si cabe.
      if (m.prof > 4.2) poner(marco(opuesto[fondo]), "caja", "sofa", m.largo * 0.82, 0.5, 0.7, 0.7, 0.42);
    } else if (z.tipo === "comedor") {
      const cols = Math.max(1, Math.floor((z.w - 1.2) / 2.5));
      const filas = Math.max(1, Math.floor((z.h - 1.2) / 2.5));
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < filas; j++) {
          const x = z.x + ((i + 0.5) * z.w) / cols;
          const y = z.y + ((j + 0.5) * z.h) / filas;
          const c = { x: x - L.cx, z: -(y - L.cy) };
          out.push({ forma: "cilindro", mat: "madera", x: c.x, y: PISO + 0.7, z: c.z, sx: 1.2, sy: 0.06, sz: 1.2 });
          out.push({ forma: "cilindro", mat: "metal", x: c.x, y: PISO + 0.34, z: c.z, sx: 0.14, sy: 0.68, sz: 0.14 });
          for (const [dx, dz] of [
            [0.86, 0],
            [-0.86, 0],
            [0, 0.86],
            [0, -0.86],
          ])
            out.push({ forma: "caja", mat: "madera", x: c.x + dx, y: PISO + 0.23, z: c.z + dz, sx: 0.44, sy: 0.46, sz: 0.44 });
        }
      planta(marco("n"), 0.5, 0.5);
      planta(marco("n"), z.w - 0.5, 0.5);
    } else if (z.tipo === "estar") {
      const m = marco(fondo);
      const c = { x: z.x + z.w / 2 - L.cx, z: -(z.y + z.h / 2 - L.cy) };
      out.push({ forma: "caja", mat: "tela", x: c.x, y: PISO + 0.01, z: c.z, sx: Math.min(z.w - 1.6, 3.6), sy: 0.02, sz: Math.min(z.h - 1.6, 2.8) });
      const sofa = Math.min(2.6, m.largo - 1.4);
      poner(m, "caja", "sofa", m.largo / 2, 0.5, sofa, 0.9, 0.42); // asiento
      poner(m, "caja", "sofa", m.largo / 2, 0.16, sofa, 0.22, 0.4, 0.42); // respaldo
      poner(m, "caja", "madera", m.largo / 2, 1.75, 1.1, 0.6, 0.38); // mesa de centro
      if (m.prof > 3.6) {
        poner(m, "caja", "sofa", m.largo / 2 - 1.1, 2.85, 0.8, 0.8, 0.44);
        poner(m, "caja", "sofa", m.largo / 2 + 1.1, 2.85, 0.8, 0.8, 0.44);
      }
      planta(m, 0.5, 0.5, 1.1);
      planta(m, m.largo - 0.5, 0.5, 1.1);
    } else if (z.tipo === "enfermeria") {
      const m = marco(fondo);
      poner(m, "caja", "blanco", m.largo / 2, 0.35, Math.min(m.largo - 0.6, 2.4), 0.6, 0.9); // mesón
      if (m.prof > 3) {
        const cam = marco(conPuerta === "o" || conPuerta === "e" ? "n" : "o");
        poner(cam, "caja", "metal", cam.largo / 2, 1.1, 0.86, 1.9, 0.5);
        poner(cam, "caja", "blanco", cam.largo / 2, 1.1, 0.8, 1.84, 0.1, 0.5);
      }
    } else if (z.tipo === "banos") {
      const m = marco(fondo);
      const n = Math.max(1, Math.floor((m.largo - 0.4) / 1.1));
      for (let i = 0; i < n; i++) poner(m, "caja", "blanco", ((i + 0.5) * m.largo) / n, 0.3, 0.55, 0.45, 0.8);
      if (m.prof > 2.4) for (let i = 1; i < n; i++) poner(m, "caja", "metal", (i * m.largo) / n, 0.7, 0.05, 1.3, 0.95);
    } else if (z.tipo === "hall") {
      const m = marco(fondo);
      // Recepción y banca, contra muros sin puerta: ni la del pasillo ni la entrada desde el sendero.
      const lineas: Record<Lado, [boolean, number]> = { n: [true, z.y + z.h], s: [true, z.y], e: [false, z.x + z.w], o: [false, z.x] };
      const libres = (["o", "e", "n", "s"] as Lado[]).filter((l) => !puertas.has(l) && !(ent && ent.horiz === lineas[l][0] && Math.abs(ent.linea - lineas[l][1]) < 1e-6));
      const recepcion = marco(libres[0] ?? fondo);
      poner(recepcion, "caja", "madera", recepcion.largo / 2, 0.95, Math.min(2, recepcion.largo - 1.2), 0.62, 0.98);
      planta(m, 0.5, 0.5, 1.15);
      planta(m, m.largo - 0.5, 0.5, 1.15);
      const banco = libres[1] ? marco(libres[1]) : null;
      if (banco && banco.largo > 3) poner(banco, "caja", "madera", banco.largo / 2, 0.3, 1.6, 0.46, 0.44);
    } else if (z.tipo === "pasillo") {
      const largo = Math.max(z.w, z.h);
      if (largo < 8) continue;
      const m = marco(z.w >= z.h ? "n" : "e");
      for (const t of [0.5, m.largo - 0.5]) planta(m, t, 0.4, 0.85);
    }
    // En una zona muy chica (el editor deja hasta 1 m) lo que no cabe no se dibuja: antes salía al otro lado del muro.
    const [cx, cz] = [z.x + z.w / 2 - L.cx, -(z.y + z.h / 2 - L.cy)];
    const cabe = (m: Mueble) =>
      Math.min(m.sx, m.sy, m.sz) > 0.01 && Math.abs(m.x - cx) + m.sx / 2 <= z.w / 2 + 0.01 && Math.abs(m.z - cz) + m.sz / 2 <= z.h / 2 + 0.01;
    todos.push(...out.filter(cabe));
  }
  return todos;
}

/** Bancas de los patios exteriores (madera, mirando al edificio). */
export function bancasPatio(plano: Plano, L: Limites): Mueble[] {
  const out: Mueble[] = [];
  for (const q of plano.exterior ?? []) {
    const n = Math.max(1, Math.floor(q.w / 6));
    for (let i = 0; i < n; i++) {
      const x = q.x + ((i + 0.5) * q.w) / n;
      const y = q.y + q.h / 2;
      out.push({ forma: "caja", mat: "madera", x: x - L.cx, y: 0.32, z: -(y - L.cy), sx: 1.7, sy: 0.12, sz: 0.5 });
      out.push({ forma: "caja", mat: "metal", x: x - L.cx, y: 0.14, z: -(y - L.cy), sx: 1.5, sy: 0.26, sz: 0.3 });
    }
  }
  return out;
}
