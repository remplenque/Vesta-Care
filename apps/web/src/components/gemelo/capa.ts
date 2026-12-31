// Capa DOM del gemelo: dónde va cada avatar y cada nombre en píxeles para que nada tape a nada. Puro; lo usa el
// `Proyector` en cada cuadro y se prueba en capa.test.ts.

export interface Punto {
  x: number;
  y: number;
}
export interface Caja extends Punto {
  w: number;
  h: number;
}

/**
 * Separa los avatares que se enciman, sin alejarlos más de `tope` px de su lugar: se siguen leyendo sobre su anillo.
 * Parte siempre de la posición real, así que el resultado no se acumula entre cuadros.
 */
export function separar(puntos: Punto[], minimo: number, tope: number, vueltas = 8): Punto[] {
  const out = puntos.map((p) => ({ ...p }));
  for (let v = 0; v < vueltas; v++) {
    let quieto = true;
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        let dx = out[j].x - out[i].x;
        let dy = out[j].y - out[i].y;
        const d = Math.hypot(dx, dy);
        if (d >= minimo - 0.5) continue;
        quieto = false;
        if (d < 0.01) [dx, dy] = [1, 0]; // en el mismo punto: se abren a los lados
        const f = (minimo - d) / 2 / (d < 0.01 ? 1 : d);
        out[i].x -= dx * f;
        out[i].y -= dy * f;
        out[j].x += dx * f;
        out[j].y += dy * f;
      }
    out.forEach((p, i) => {
      const dx = p.x - puntos[i].x;
      const dy = p.y - puntos[i].y;
      const d = Math.hypot(dx, dy);
      if (d <= tope) return;
      p.x = puntos[i].x + (dx / d) * tope;
      p.y = puntos[i].y + (dy / d) * tope;
    });
    if (quieto) break;
  }
  return out;
}

const CERCA = [
  [0, 0],
  [0, 14],
  [0, -14],
  [-22, 8],
  [22, 8],
  [0, 28],
  [0, -30],
  [0, 46],
  [0, -48],
];
const LEJOS = [
  [-56, 24],
  [56, 24],
  [-56, -28],
  [56, -28],
  [0, 66],
  [0, -68],
  [-80, 0],
  [80, 0],
  [-80, 48],
  [80, 48],
];

const chocan = (a: Caja, b: Caja) => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;

/**
 * Lugar de un nombre (cajas por su centro): en su ancla, corrido lo justo para no salirse del marco ni quedar bajo un
 * avatar u otro nombre. null = no cabe, y entonces no se muestra a medias. `insistir`: busca también más lejos (alertas).
 */
export function ubicar(etiqueta: Caja, ocupado: Caja[], marco: { w: number; h: number }, insistir = false): Punto | null {
  if (etiqueta.x < 0 || etiqueta.x > marco.w || etiqueta.y < 0 || etiqueta.y > marco.h) return null;
  const borde = 6;
  const x = Math.min(Math.max(etiqueta.x, etiqueta.w / 2 + borde), marco.w - etiqueta.w / 2 - borde);
  const y = Math.min(Math.max(etiqueta.y, etiqueta.h / 2 + borde), marco.h - etiqueta.h / 2 - borde);
  for (const [dx, dy] of insistir ? [...CERCA, ...LEJOS] : CERCA) {
    const c = { ...etiqueta, x: x + dx, y: y + dy };
    if (!ocupado.some((o) => chocan(c, o))) return { x: c.x, y: c.y };
  }
  return null;
}
