// Texturas procedurales en gris (el color lo pone el material con el token del tema): pasto, tablas, baldosas y piedra.
// Se dibujan una vez en un canvas de 256 px y se reutilizan en todos los gemelos de la página.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { azar } from "./entorno";

export type TipoTextura = "pasto" | "madera" | "baldosa" | "liso" | "piedra";

const cache = new Map<TipoTextura, CanvasTexture>();

function lienzo(dibujar: (g: CanvasRenderingContext2D, r: () => number) => void, semilla: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 256, 256);
  dibujar(g, azar(semilla));
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const gris = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;

const DIBUJOS: Record<TipoTextura, [(g: CanvasRenderingContext2D, r: () => number) => void, number]> = {
  // Pasto: manchas suaves + hojas cortas claras y oscuras.
  pasto: [
    (g, r) => {
      for (let i = 0; i < 70; i++) {
        g.fillStyle = gris(r() < 0.5 ? 200 : 255, 0.25);
        g.beginPath();
        g.arc(r() * 256, r() * 256, 10 + r() * 26, 0, Math.PI * 2);
        g.fill();
      }
      for (let i = 0; i < 3600; i++) {
        const claro = r() < 0.45;
        g.fillStyle = gris(claro ? 255 : 150 + r() * 50, claro ? 0.5 : 0.45);
        g.fillRect(r() * 256, r() * 256, 1, 2 + r() * 3);
      }
    },
    11,
  ],
  // Tablas de 32 px (25 cm con la escala de 2 m por textura), con veta y juntas.
  madera: [
    (g, r) => {
      for (let x = 0; x < 256; x += 32) {
        let y = -r() * 120;
        while (y < 256) {
          const largo = 90 + r() * 110;
          g.fillStyle = gris(Math.round(225 + r() * 30));
          g.fillRect(x, y, 32, largo);
          for (let k = 0; k < 4; k++) {
            g.fillStyle = gris(190, 0.18);
            g.fillRect(x + 3 + r() * 26, y, 1, largo);
          }
          g.fillStyle = gris(150, 0.55);
          g.fillRect(x, y + largo - 1, 32, 1);
          y += largo;
        }
        g.fillStyle = gris(140, 0.6);
        g.fillRect(x, 0, 1, 256);
      }
    },
    23,
  ],
  // Baldosas de 64 px (50 cm) con fragüe y un leve moteado.
  baldosa: [
    (g, r) => {
      for (let i = 0; i < 900; i++) {
        g.fillStyle = gris(215, 0.25);
        g.fillRect(r() * 256, r() * 256, 2, 2);
      }
      g.fillStyle = gris(175, 0.85);
      for (let k = 0; k < 256; k += 64) {
        g.fillRect(k, 0, 2, 256);
        g.fillRect(0, k, 256, 2);
      }
    },
    31,
  ],
  // Vinílico del pasillo: moteado muy suave.
  liso: [
    (g, r) => {
      for (let i = 0; i < 1400; i++) {
        g.fillStyle = gris(r() < 0.5 ? 228 : 255, 0.5);
        g.fillRect(r() * 256, r() * 256, 2 + r() * 3, 2 + r() * 3);
      }
    },
    41,
  ],
  // Piedra del sendero: losetas irregulares.
  piedra: [
    (g, r) => {
      for (let y = 0; y < 256; y += 48) {
        let x = -r() * 40;
        while (x < 256) {
          const w = 40 + r() * 40;
          g.fillStyle = gris(Math.round(222 + r() * 33));
          g.fillRect(x + 2, y + 2, w - 4, 44);
          x += w;
        }
      }
    },
    53,
  ],
};

export function textura(tipo: TipoTextura): CanvasTexture {
  let t = cache.get(tipo);
  if (!t) {
    const [dibujo, semilla] = DIBUJOS[tipo];
    t = lienzo(dibujo, semilla);
    cache.set(tipo, t);
  }
  return t;
}
