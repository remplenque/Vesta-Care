// El modelo del detector de caídas del reloj, puro: una entrada (segundos en la escena) y todo lo demás como función de
// ella. No hay three.js aquí. Valores típicos de los detectores de umbral en relojes y colgantes (caída libre < 0,5 g
// durante ≥ 120 ms, impacto > 3 g dentro de 0,5 s, quietud ≥ 4 s); son ilustrativos, no los de un fabricante concreto.
export const G = 9.81;
export const UMBRAL = { libre: 0.5, libreMin: 0.12, impacto: 3.0, ventanaImpacto: 0.5, quietud: 4.0, ruidoQuieto: 0.12 };
export const DURACION = 9;
export const LATENCIA_4G = 2.0; // s, del reloj a la pantalla del turno (p50 medido por el simulador)

const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const ruido = (t, amp) => (hash(Math.floor(t * 50)) - 0.5) * 2 * amp;
const ss = (a, b, t) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const caminar = (t) => 1 + 0.18 * Math.sin(t * 2 * Math.PI * 1.8) + ruido(t, 0.04);
const golpe = (t, t0, pico) => (t < t0 ? 0 : (pico - 1) * Math.exp(-(t - t0) * 28) * Math.cos((t - t0) * 70));

/** Las tres escenas. Cada una da |a| en g, la altura de la muñeca (m) y su giro (rad) como funciones de t. */
export const ESCENAS = {
  caida: {
    nombre: 'Caída',
    nota: 'Resbala en el baño y queda en el suelo.',
    a(t) {
      if (t < 1.0) return caminar(t);
      if (t < 1.45) return 1 - 0.85 * ss(1.0, 1.1, t) + ruido(t, 0.03);
      if (t < 2.2) return Math.max(0, 1 + golpe(t, 1.45, 4.6) + ruido(t, 0.05));
      return 1 + ruido(t, 0.02);
    },
    altura: (t) => (t < 1.0 ? 1.0 : Math.max(0, 1.0 - 0.5 * G * (t - 1.0) ** 2)), // caída libre de verdad: 1 m en 0,45 s
    giro: (t) => 1.35 * ss(1.0, 1.5, t),
  },
  tropiezo: {
    nombre: 'Tropiezo',
    nota: 'Se le va el pie, se afirma y sigue caminando.',
    a(t) {
      if (t < 1.2) return caminar(t);
      if (t < 1.35) return 0.62 + ruido(t, 0.03);
      if (t < 2.0) return Math.max(0, 1 + golpe(t, 1.35, 1.9) + ruido(t, 0.04));
      return caminar(t);
    },
    altura: (t) => 1.0 - 0.12 * Math.sin(Math.PI * ss(1.2, 1.9, t)),
    giro: (t) => 0.35 * Math.sin(Math.PI * ss(1.2, 2.0, t)),
  },
  sentarse: {
    nombre: 'Sentarse de golpe',
    nota: 'Se deja caer en el sillón.',
    a(t) {
      if (t < 1.0) return caminar(t);
      if (t < 1.3) return 0.72 + ruido(t, 0.03);
      if (t < 2.0) return Math.max(0, 1 + golpe(t, 1.3, 2.3) + ruido(t, 0.04));
      return 1 + ruido(t, 0.02);
    },
    altura: (t) => 1.0 - 0.45 * ss(1.0, 1.3, t),
    giro: (t) => 0.25 * ss(1.0, 1.4, t),
  },
};

/** Recorre la señal muestreada cada 10 ms hasta t y devuelve el estado del detector y las marcas de cada etapa. */
export function detector(escena, t) {
  const e = ESCENAS[escena], dt = 0.01;
  let fase = 'normal', libreDesde = -1, libreFin = -1, impactoEn = -1, quietoDesde = -1, confirmadaEn = -1, pico = 0, motivo = '';
  const ventana = [];
  for (let s = 0; s <= t + 1e-9; s += dt) {
    const a = e.a(s);
    pico = Math.max(pico, a);
    ventana.push(a);
    if (ventana.length > 50) ventana.shift();
    if (fase === 'normal' || fase === 'descartada') {
      if (a < UMBRAL.libre) { if (libreDesde < 0) libreDesde = s; if (s - libreDesde >= UMBRAL.libreMin) { fase = 'libre'; } }
      else libreDesde = -1;
    } else if (fase === 'libre') {
      if (a >= UMBRAL.libre && libreFin < 0) libreFin = s;
      if (a > UMBRAL.impacto) { fase = 'impacto'; impactoEn = s; }
      else if (libreFin > 0 && s - libreFin > UMBRAL.ventanaImpacto) { fase = 'descartada'; motivo = 'sin impacto fuerte'; libreDesde = -1; libreFin = -1; }
    } else if (fase === 'impacto' || fase === 'quieta') {
      const m = ventana.reduce((x, y) => x + y, 0) / ventana.length;
      const quieto = s - impactoEn > 0.4 && Math.max(...ventana.map((v) => Math.abs(v - m))) < UMBRAL.ruidoQuieto;
      if (quieto) { if (quietoDesde < 0) quietoDesde = s; fase = 'quieta'; if (s - quietoDesde >= UMBRAL.quietud) { fase = 'confirmada'; confirmadaEn = s; } }
      else if (s - impactoEn > 0.4) { quietoDesde = -1; if (s - impactoEn > 2.5) { fase = 'descartada'; motivo = 'se siguió moviendo'; } }
    }
  }
  if (fase === 'normal' && pico > 1.6 && t > 2.2) { fase = 'descartada'; motivo = pico < UMBRAL.impacto ? `impacto de ${pico.toFixed(1).replace('.', ',')} g, bajo 3 g` : 'sin caída libre'; }
  return { fase, motivo, pico, impactoEn, quietoDesde, confirmadaEn, alertaEn: confirmadaEn > 0 ? confirmadaEn + LATENCIA_4G : -1, a: e.a(t) };
}

/** La muestra de la curva para el gráfico: [t, |a|] cada 20 ms. */
export const curva = (escena) => Array.from({ length: Math.round(DURACION / 0.01) + 1 }, (_, i) => [i * 0.01, ESCENAS[escena].a(i * 0.01)]);
