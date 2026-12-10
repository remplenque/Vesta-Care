import type { Metadata } from "next";
import { IconoApp, Isotipo } from "@/components/marca/marca";

export const metadata: Metadata = { title: "Vesta Care · ícono", robots: { index: false } };

/** Ícono de app (apple-touch-icon, PWA) o símbolo suelto (favicon PNG). `pnpm marca` lo fotografía. */
export default async function Icono({ searchParams }: PageProps<"/marca/icono">) {
  const sp = await searchParams;
  const t = Number(sp.t ?? 180);
  const fondo = sp.fondo !== "no";
  return (
    <div className="fixed left-0 top-0 grid place-items-center" style={{ width: t, height: t }}>
      {fondo ? <IconoApp className="size-full" /> : <Isotipo className="size-full" />}
    </div>
  );
}
