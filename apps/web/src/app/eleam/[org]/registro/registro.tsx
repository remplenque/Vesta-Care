"use client";
import { ArrowRightLeft, FileText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { Lente } from "@/components/ui/lente";
import { Pagina } from "@/components/vesta/encabezado";
import { Bitacora } from "./bitacora";
import { Traslados } from "./traslados";
import { Consentimientos } from "./consentimientos";

export type VistaRegistro = "bitacora" | "traslados" | "consentimientos";

const PESTANAS: { vista: VistaRegistro; texto: string; icono: typeof FileText }[] = [
  { vista: "bitacora", texto: "Bitácora", icono: FileText },
  { vista: "traslados", texto: "Traslados", icono: ArrowRightLeft },
  { vista: "consentimientos", texto: "Consentimientos", icono: ShieldCheck },
];

/** Registros: lo que queda escrito del turno (bitácora), los cambios de residencia (traslados) y lo autorizado (consentimientos). */
export function Registro({ slug, vista }: { slug: string; vista: VistaRegistro }) {
  const activa = useRef<HTMLAnchorElement>(null);
  // Con letra grande las pestañas no caben: la abierta queda a la vista. Se mueve solo la tira; `scrollIntoView` correría
  // también la página.
  useEffect(() => {
    const li = activa.current?.parentElement;
    const tira = li?.parentElement;
    if (li && tira) tira.scrollLeft = li.offsetLeft - (tira.clientWidth - li.offsetWidth) / 2;
  }, [vista]);
  return (
    <Pagina>
      <nav aria-label="Registros" className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-small font-semibold uppercase tracking-[0.08em] text-subtle">Registros</p>
        <ul className="relative flex max-w-full max-sm:w-full gap-1 overflow-x-auto rounded-full border border-border bg-campo p-1">
          <Lente enLista className="bg-accent-500 shadow-acento" />
          {PESTANAS.map(({ vista: v, texto, icono: I }) => (
            <li key={v} className="shrink-0 max-sm:flex-auto">
              <Link
                ref={v === vista ? activa : undefined}
                href={`/eleam/${slug}/registro?ver=${v}`}
                scroll={false}
                aria-current={v === vista ? "page" : undefined}
                className={cn(
                  "relative z-[1] flex h-9 items-center justify-center gap-2 rounded-full px-4 max-sm:px-2.5 text-small font-semibold transition-colors duration-[var(--dur)] ease-resorte focus-visible:shadow-focus focus-visible:outline-none max-sm:h-11",
                  v === vista ? "text-on-accent" : "text-muted hover:text-text",
                )}
              >
                <I aria-hidden className="size-4 stroke-[2] max-sm:hidden" />
                {texto}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div key={vista} className="animate-pagina">
        {vista === "bitacora" ? <Bitacora /> : vista === "traslados" ? <Traslados /> : <Consentimientos />}
      </div>
    </Pagina>
  );
}
