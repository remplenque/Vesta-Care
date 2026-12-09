import { Check, CircleAlert, CircleSlash2, Lock, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { ESTADO_TEXTO } from "@/lib/formato";
import type { Estado, Severidad } from "@/lib/tipos";

// El estado nunca va solo con color: punto + ícono de línea + etiqueta.
export const ESTADO_META: Record<Estado, { icono: LucideIcon; texto: string; fg: string; bg: string; dot: string; borde: string }> = {
  ok: { icono: Check, texto: ESTADO_TEXTO.ok, fg: "text-ok", bg: "bg-ok-bg", dot: "bg-ok-dot", borde: "border-ok-dot" },
  atencion: { icono: CircleAlert, texto: ESTADO_TEXTO.atencion, fg: "text-warn", bg: "bg-warn-bg", dot: "bg-warn-dot", borde: "border-warn-dot" },
  critica: { icono: TriangleAlert, texto: ESTADO_TEXTO.critica, fg: "text-crit", bg: "bg-crit-bg", dot: "bg-crit-dot", borde: "border-crit-dot" },
  sin_datos: { icono: CircleSlash2, texto: ESTADO_TEXTO.sin_datos, fg: "text-nodata", bg: "bg-nodata-bg", dot: "bg-border-strong", borde: "border-border-strong" },
  sin_monitoreo: { icono: Lock, texto: ESTADO_TEXTO.sin_monitoreo, fg: "text-nodata", bg: "bg-nodata-bg", dot: "bg-nodata", borde: "border-nodata" },
};

export const SEVERIDAD_ESTADO: Record<Severidad, Estado> = { critica: "critica", atencion: "atencion", info: "ok" };

export function StatusBadge({
  estado,
  tamano = "md",
  texto,
  className,
}: {
  estado: Estado;
  tamano?: "sm" | "md" | "lg";
  texto?: string;
  className?: string;
}) {
  const m = ESTADO_META[estado];
  const Icono = m.icono;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full font-medium",
        m.bg,
        m.fg,
        tamano === "sm" && "h-6 px-2 text-caption",
        tamano === "md" && "h-7 px-2.5 text-small",
        tamano === "lg" && "h-9 px-3.5 text-body",
        className,
      )}
    >
      <Icono aria-hidden className={cn("stroke-[2]", tamano === "lg" ? "size-[18px]" : "size-3.5")} />
      {texto ?? m.texto}
    </span>
  );
}

export function SeveridadBadge({ severidad, className }: { severidad: Severidad; className?: string }) {
  if (severidad === "info")
    return (
      <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full bg-info-bg px-2 text-caption font-medium text-info", className)}>
        <CircleAlert aria-hidden className="size-3.5 stroke-[2]" />
        Aviso
      </span>
    );
  return <StatusBadge estado={SEVERIDAD_ESTADO[severidad]} tamano="sm" className={className} />;
}
