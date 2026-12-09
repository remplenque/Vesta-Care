import type { Metadata } from "next";
import { ISOTIPO_D } from "@/components/marca/marca";

export const metadata: Metadata = { title: "Vesta Care · ícono", robots: { index: false } };

/** Ícono de app (apple-touch-icon): isotipo blanco sobre acento, a sangre. `pnpm marca` lo fotografía. */
export default async function Icono({ searchParams }: PageProps<"/marca/icono">) {
  const sp = await searchParams;
  const t = Number(sp.t ?? 180);
  const fondo = sp.fondo !== "no";
  return (
    <div className="fixed left-0 top-0 grid place-items-center" style={{ width: t, height: t, background: fondo ? "var(--accent-600)" : "transparent" }}>
      <svg viewBox="0 0 32 32" width={fondo ? t * 0.62 : t} height={fondo ? t * 0.62 : t} fill="none" aria-hidden>
        <path d={ISOTIPO_D} stroke={fondo ? "var(--bg)" : "var(--accent-600)"} strokeWidth={fondo ? 2 : 2.5} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
