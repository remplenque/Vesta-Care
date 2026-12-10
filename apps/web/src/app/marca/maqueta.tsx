/**
 * Maqueta isométrica de una residencia para piezas de marca (OG, portadas). SVG puro, sin three.js:
 * proyección isométrica 30°, tres tonos por volumen y orden de pintado de atrás hacia adelante.
 * Recoloreada para "Vidrio de bosque" (D-036): los tonos salen de los tokens --gemelo-* y --zona-*.
 */

import { BOCA_D, CASA_D } from "@/components/marca/marca";

type Zona = { id: string; x: number; y: number; w: number; h: number; color: string };

const C30 = Math.cos(Math.PI / 6);
const S30 = 0.5;

const ZONAS: Zona[] = [
  ...Array.from({ length: 6 }, (_, i) => ({ id: `H${i + 1}`, x: i * 4, y: 8, w: 4, h: 5, color: "var(--zona-habitacion)" })),
  { id: "PAS", x: 0, y: 6, w: 24, h: 2, color: "var(--zona-pasillo)" },
  { id: "HALL", x: 0, y: 0, w: 4, h: 6, color: "var(--zona-hall)" },
  { id: "COM", x: 4, y: 0, w: 8, h: 6, color: "var(--zona-comun)" },
  { id: "EST", x: 12, y: 0, w: 6, h: 6, color: "var(--zona-comun)" },
  { id: "ENF", x: 18, y: 0, w: 3, h: 6, color: "var(--zona-enfermeria)" },
  { id: "BAN", x: 21, y: 0, w: 3, h: 6, color: "var(--zona-enfermeria)" },
];
/** Residentes en reposo (x, y en metros). Uno junto a la brasa del hall. */
const PERSONAS: [number, number][] = [
  [1.3, 10.6], [2.7, 11.4], [5.4, 10.2], [9.6, 11.1], [13.2, 10.4], [14.7, 11.6], [17.4, 10.8], [21.3, 11.2],
  [6.2, 2.4], [7.6, 3.6], [9.1, 2.2], [10.2, 3.9], [14.1, 3.1], [15.8, 2.2], [19.5, 3.4], [11.4, 6.9],
];
const ARBOLES: [number, number, number][] = [
  [27.2, 2.2, 1.05], [28.6, 5.4, 0.85], [27.0, 9.6, 1.15], [29.0, 12.0, 0.8], [26.4, 13.6, 0.7],
];

export function Maqueta({ escala = 22, ox = 0, oy = 0 }: { escala?: number; ox?: number; oy?: number }) {
  const p = (x: number, y: number, z = 0) => [ox + (x - y) * C30 * escala, oy + (x + y) * S30 * escala - z * escala] as const;
  const poli = (pts: (readonly [number, number])[]) => pts.map(([a, b]) => `${a.toFixed(2)},${b.toFixed(2)}`).join(" ");
  const caja = (x: number, y: number, w: number, h: number, z0: number, z1: number, tonos: [string, string, string], key: string) => (
    <g key={key}>
      {/* cara +y (penumbra) y cara +x (sombra), luego la tapa */}
      <polygon points={poli([p(x, y + h, z0), p(x + w, y + h, z0), p(x + w, y + h, z1), p(x, y + h, z1)])} fill={tonos[1]} />
      <polygon points={poli([p(x + w, y, z0), p(x + w, y + h, z0), p(x + w, y + h, z1), p(x + w, y, z1)])} fill={tonos[2]} />
      <polygon points={poli([p(x, y, z1), p(x + w, y, z1), p(x + w, y + h, z1), p(x, y + h, z1)])} fill={tonos[0]} />
    </g>
  );
  const MURO: [string, string, string] = ["var(--gemelo-muro)", "var(--gemelo-muro-izq)", "var(--gemelo-muro-der)"];
  const G = 0.14;
  const ALTO = 0.85;
  // Muros perimetrales de cada zona (sin duplicar los compartidos), ordenados de atrás hacia adelante.
  const muros: { x: number; y: number; w: number; h: number }[] = [];
  const visto = new Set<string>();
  for (const z of ZONAS) {
    const lados = [
      { x: z.x, y: z.y, w: z.w, h: G },
      { x: z.x, y: z.y + z.h - G, w: z.w, h: G },
      { x: z.x, y: z.y, w: G, h: z.h },
      { x: z.x + z.w - G, y: z.y, w: G, h: z.h },
    ];
    for (const m of lados) {
      const k = `${m.x.toFixed(2)}${m.y.toFixed(2)}${m.w}${m.h}`;
      if (visto.has(k)) continue;
      visto.add(k);
      // puerta de 1,1 m hacia el pasillo en las habitaciones
      if (z.id.startsWith("H") && z.id !== "HALL" && m.h === G && m.y === z.y) {
        muros.push({ x: m.x, y: m.y, w: 1.2, h: G }, { x: m.x + 2.3, y: m.y, w: m.w - 2.3, h: G });
      } else muros.push(m);
    }
  }
  muros.sort((a, b) => a.x + a.w / 2 + a.y + a.h / 2 - (b.x + b.w / 2 + b.y + b.h / 2));

  // Geocerca: circunferencia isométrica (elipse) alrededor del edificio, punteada.
  const [cx, cy] = p(13, 6.5);
  const R = 17.5;
  const brasa = p(2, 3, 0.02);

  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={R * C30 * escala * Math.SQRT2} ry={R * S30 * escala * Math.SQRT2} fill="none" stroke="var(--accent-300)" strokeWidth={1.25} strokeDasharray="2 7" strokeLinecap="round" opacity={0.9} />
      {/* terreno y grilla métrica */}
      {caja(-2, -2, 33, 17, -0.6, 0, ["var(--gemelo-base)", "var(--gemelo-base-izq)", "var(--gemelo-base-der)"], "base")}
      <g stroke="var(--gemelo-base-junta)" strokeWidth={0.6}>
        {Array.from({ length: 34 }, (_, i) => (
          <line key={`gx${i}`} x1={p(-2 + i, -2)[0]} y1={p(-2 + i, -2)[1]} x2={p(-2 + i, 15)[0]} y2={p(-2 + i, 15)[1]} />
        ))}
        {Array.from({ length: 18 }, (_, i) => (
          <line key={`gy${i}`} x1={p(-2, -2 + i)[0]} y1={p(-2, -2 + i)[1]} x2={p(31, -2 + i)[0]} y2={p(31, -2 + i)[1]} />
        ))}
      </g>
      {/* patio */}
      <polygon points={poli([p(24.6, 0, 0.01), p(30.4, 0, 0.01), p(30.4, 14.2, 0.01), p(24.6, 14.2, 0.01)])} fill="var(--zona-patio)" />
      {/* losa del edificio */}
      {caja(-0.15, -0.15, 24.3, 13.3, 0, 0.22, ["var(--gemelo-losa)", "var(--gemelo-losa-izq)", "var(--gemelo-losa-der)"], "losa")}
      {ZONAS.map((z) => (
        <polygon key={z.id} points={poli([p(z.x, z.y, 0.23), p(z.x + z.w, z.y, 0.23), p(z.x + z.w, z.y + z.h, 0.23), p(z.x, z.y + z.h, 0.23)])} fill={z.color} />
      ))}
      {/* la brasa: un único punto de calor en el hall */}
      <ellipse cx={brasa[0]} cy={brasa[1] - 0.23 * escala} rx={2.6 * escala} ry={1.5 * escala} fill="var(--accent-300)" opacity={0.28} />
      <ellipse cx={brasa[0]} cy={brasa[1] - 0.23 * escala} rx={1.3 * escala} ry={0.75 * escala} fill="var(--accent-300)" opacity={0.35} />
      {muros.map((m, i) => caja(m.x, m.y, m.w, m.h, 0.22, 0.22 + ALTO, MURO, `m${i}`))}
      {/* residentes: anillo en el piso + figura mínima */}
      {PERSONAS.map(([x, y], i) => {
        const [a, b] = p(x, y, 0.23);
        return (
          <g key={`p${i}`}>
            <ellipse cx={a} cy={b} rx={0.42 * escala} ry={0.24 * escala} fill="none" stroke="var(--ok-dot)" strokeWidth={1.4} />
            <rect x={a - 0.17 * escala} y={b - 0.95 * escala} width={0.34 * escala} height={0.9 * escala} rx={0.17 * escala} fill="var(--accent-100)" stroke="var(--accent-300)" strokeWidth={0.8} />
          </g>
        );
      })}
      {/* la casa que conversa: el símbolo flota sobre el hall, la única fuente de luz de la lámina */}
      <g transform={`translate(${brasa[0] - 0.95 * escala} ${brasa[1] - 2.55 * escala}) scale(${(1.9 * escala) / 372})`}>
        <g transform="translate(-70 -80)">
          <path d={CASA_D} fill="var(--marca-cuerpo)" stroke="var(--marca-tinta)" strokeWidth={12} strokeLinejoin="round" />
          <ellipse cx={216} cy={290} rx={13} ry={22} fill="var(--marca-tinta)" />
          <ellipse cx={296} cy={290} rx={13} ry={22} fill="var(--marca-tinta)" />
          <circle cx={182} cy={334} r={19} fill="var(--marca-mejilla)" />
          <circle cx={330} cy={334} r={19} fill="var(--marca-mejilla)" />
          <path d={BOCA_D} fill="var(--marca-boca)" stroke="var(--marca-tinta)" strokeWidth={7} strokeLinejoin="round" />
        </g>
      </g>
      {/* árboles de arcilla */}
      {ARBOLES.map(([x, y, r], i) => {
        const [a, b] = p(x, y, 0.01);
        return (
          <g key={`t${i}`}>
            <ellipse cx={a + r * 0.5 * escala} cy={b + r * 0.12 * escala} rx={r * 0.9 * escala} ry={r * 0.45 * escala} fill="var(--gemelo-arbol-sombra)" opacity={0.6} />
            <rect x={a - 0.07 * escala} y={b - 1.1 * escala} width={0.14 * escala} height={1.1 * escala} rx={0.05 * escala} fill="var(--gemelo-arbol-tronco)" />
            <circle cx={a} cy={b - (1.1 + r * 0.8) * escala} r={r * escala} fill="var(--gemelo-arbol)" />
            <circle cx={a - r * 0.3 * escala} cy={b - (1.1 + r * 1.05) * escala} r={r * 0.45 * escala} fill="var(--gemelo-arbol-copa)" />
          </g>
        );
      })}
    </g>
  );
}
