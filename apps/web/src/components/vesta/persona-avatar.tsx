import { Lock } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Estado } from "@/lib/tipos";

const ANILLO: Record<Estado, string> = {
  ok: "ring-ok-dot",
  atencion: "ring-warn-dot",
  critica: "ring-crit-dot",
  sin_datos: "ring-border-strong",
  sin_monitoreo: "ring-transparent",
};

const TAM = { sm: "size-8 text-[12px]", md: "size-10 text-caption", lg: "size-14 text-body", xl: "size-20 text-h3" } as const;

/** Iniciales sobre accent-100, sin fotos. El anillo exterior lleva el color de estado. */
export function PersonaAvatar({
  iniciales,
  estado,
  tamano = "md",
  className,
  nombre,
}: {
  iniciales: string;
  estado: Estado;
  tamano?: keyof typeof TAM;
  className?: string;
  nombre?: string;
}) {
  const sinMon = estado === "sin_monitoreo";
  return (
    <span
      role={nombre ? "img" : undefined}
      aria-label={nombre}
      aria-hidden={nombre ? undefined : true}
      className={cn("relative inline-grid shrink-0 place-items-center", TAM[tamano], className)}
    >
      {estado === "critica" && (
        <span aria-hidden className="pulso-fijo absolute inset-0 animate-pulso rounded-full bg-crit-dot/60" />
      )}
      <span
        className={cn(
          "relative grid size-full place-items-center rounded-full font-semibold ring-2 ring-offset-2 ring-offset-bg",
          sinMon ? "bg-nodata-bg text-nodata" : "bg-accent-100 text-accent-700",
          ANILLO[estado],
          estado === "sin_datos" && "outline-dashed outline-2 outline-offset-[3px] outline-border-strong ring-0",
        )}
      >
        {iniciales}
      </span>
      {sinMon && (
        <span className="absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-nodata text-fondo">
          <Lock className="size-2.5 stroke-[2.5]" aria-hidden />
        </span>
      )}
    </span>
  );
}
