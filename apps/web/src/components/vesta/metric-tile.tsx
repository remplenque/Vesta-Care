"use client";
import { Info, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { hace } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import { Sparkline } from "@/components/graficos/sparkline";
import { Tip } from "@/components/ui/tooltip";

/**
 * Etiqueta, valor grande (cifras proporcionales: es un número suelto), unidad, sparkline de 24 h y "hace X min".
 * Si la persona no lo autorizó (`noAutorizado`), se dice así.
 * Si el reloj no mide la métrica: "No disponible con este reloj" + tooltip con el porqué.
 */
export function MetricTile({
  etiqueta,
  icono: Icono,
  valor,
  unidad,
  ts,
  serie,
  noDisponible,
  noAutorizado,
  aviso,
  grande,
  className,
}: {
  etiqueta: string;
  icono?: LucideIcon;
  valor: ReactNode;
  unidad?: string;
  ts?: string | null;
  serie?: number[];
  noDisponible?: string | null;
  noAutorizado?: boolean;
  aviso?: ReactNode;
  grande?: boolean;
  className?: string;
}) {
  const ahora = useAhora(15000);
  return (
    <div
      className={cn(
        "vidrio flex min-w-0 flex-col rounded-lg border border-border bg-bg shadow-1",
        grande ? "gap-3 p-5" : "gap-2 p-4",
        className,
      )}
    >
      <div className="flex items-center gap-2 text-small font-medium text-muted">
        {Icono && <Icono aria-hidden className="size-4 stroke-[1.75] text-accent-500" />}
        {etiqueta}
      </div>
      {noAutorizado ? (
        <p className="flex flex-1 items-center text-small text-muted">No autorizado por la persona</p>
      ) : noDisponible ? (
        <div className="flex flex-1 items-center gap-2 text-small text-muted">
          <span>No disponible con este reloj</span>
          <Tip texto={noDisponible}>
            <button type="button" className="-my-1 grid size-8 shrink-0 place-items-center rounded-full max-sm:-my-2.5 max-sm:size-11 hover:bg-surface-2" aria-label={`Por qué: ${noDisponible}`}>
              <Info aria-hidden className="size-4 stroke-[1.75]" />
            </button>
          </Tip>
        </div>
      ) : (
        <>
          <div className="flex items-end justify-between gap-3">
            {/* La cifra nunca se corta: en tarjetas angostas cede el gráfico. */}
            <p className="shrink-0 whitespace-nowrap">
              <span className={cn("font-semibold text-text", grande ? "text-[40px] leading-[44px]" : "text-metric")}>{valor}</span>
              {unidad && valor !== "—" && <span className="ml-1 text-small text-muted">{unidad}</span>}
            </p>
            {serie && serie.length > 1 && <Sparkline valores={serie} ancho={grande ? 110 : 88} className="h-8 min-w-0 shrink" />}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 text-caption text-muted">
            <span className="whitespace-nowrap">{ts ? hace(ts, ahora) : " "}</span>
            {aviso}
          </div>
        </>
      )}
    </div>
  );
}
