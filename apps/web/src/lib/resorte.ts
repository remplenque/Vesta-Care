// Física de los gestos (guía «Designing Fluid Interfaces»): resorte que parte del valor en pantalla y conserva la
// velocidad, proyección de un envión y resistencia en los bordes. Funciones puras, probadas en resorte.test.ts.

export type Punto = { x: number; v: number };

/** Avanza un resorte `dt` segundos. `amortiguacion` 1 = sin rebote; `respuesta` = segundos que demora en llegar. */
export function pasoResorte({ x, v }: Punto, destino: number, dt: number, amortiguacion = 1, respuesta = 0.34): Punto {
  const w = (2 * Math.PI) / respuesta;
  const n = Math.max(1, Math.ceil(dt / 0.004)); // pasos cortos: estable aunque se pierda un cuadro
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    v += (-w * w * (x - destino) - 2 * amortiguacion * w * v) * h;
    x += v * h;
  }
  return { x, v };
}

export const enReposo = ({ x, v }: Punto, destino: number) => Math.abs(x - destino) < 0.3 && Math.abs(v) < 5;

/** Cuánto más seguiría algo lanzado a `v` px/s antes de detenerse solo. */
export const proyectar = (v: number, desaceleracion = 0.99) => ((v / 1000) * desaceleracion) / (1 - desaceleracion);

/** Pasado el borde, cada píxel del dedo mueve menos: se siente que cede, no que se trabó. */
export const elastico = (exceso: number, dimension: number, c = 0.55) => (exceso * dimension * c) / (dimension + c * Math.abs(exceso));

/** Velocidad (px/s) según los movimientos de los últimos 80 ms. */
export function velocidad(muestras: { t: number; p: number }[]): number {
  const fin = muestras.at(-1);
  const ini = muestras.find((m) => fin && fin.t - m.t <= 80);
  return fin && ini && fin.t > ini.t ? ((fin.p - ini.p) / (fin.t - ini.t)) * 1000 : 0;
}

export const movimientoReducido = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
