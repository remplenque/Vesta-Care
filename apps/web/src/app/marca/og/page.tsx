import type { Metadata } from "next";
import { Logotipo } from "@/components/marca/marca";
import { Maqueta } from "../maqueta";

export const metadata: Metadata = { title: "Vesta Care · imagen para compartir", robots: { index: false } };

/** Lámina 1200×630 que `pnpm marca` fotografía a public/og.png. */
export default function Og() {
  return (
    <div className="fixed left-0 top-0 h-[630px] w-[1200px] overflow-hidden bg-[var(--surface)]">
      <svg width={1200} height={630} viewBox="0 0 1200 630" className="absolute inset-0" aria-hidden>
        <defs>
          <radialGradient id="aire" cx="68%" cy="54%" r="60%">
            <stop offset="0" stopColor="var(--bg)" />
            <stop offset="1" stopColor="var(--surface)" />
          </radialGradient>
        </defs>
        <rect width={1200} height={630} fill="url(#aire)" />
        <Maqueta escala={12.5} ox={782} oy={196} />
        {/* marcas de referencia */}
        <g fill="var(--text-subtle)" className="font-mono" fontSize={10.5} letterSpacing={1.2}>
          <text x={1120} y={586} textAnchor="end">
            PLANTA 1 · ESC 1:250 · 33°27′S 70°40′O
          </text>
        </g>
        <g stroke="var(--text-subtle)" strokeWidth={1}>
          <line x1={80} y1={586} x2={130} y2={586} />
          <line x1={80} y1={582} x2={80} y2={590} />
          <line x1={130} y1={582} x2={130} y2={590} />
        </g>
        <text x={138} y={589.5} fill="var(--text-subtle)" className="font-mono" fontSize={10.5} letterSpacing={1.2}>
          4 M
        </text>
      </svg>
      <div className="absolute left-[80px] top-[72px] w-[470px]">
        <Logotipo tamano="lg" />
        <p className="mt-[104px] font-display text-[44px] font-semibold leading-[52px] tracking-[-0.02em] text-[var(--text)]">
          Saber que están bien, con el reloj que ya&nbsp;tienen.
        </p>
        <p className="mt-6 text-[19px] leading-7 text-[var(--text-muted)]">Residencias y familias, en una sola vista tranquila.</p>
      </div>
    </div>
  );
}
