"use client";
import { ToggleGroup } from "radix-ui";
import { cn } from "@/lib/cn";
import { Lente } from "./lente";

// Control segmentado (rango de tendencias, velocidad del simulador, 2.5D/3D).
export function Segmented<T extends string>({
  valor,
  opciones,
  onChange,
  etiqueta,
  className,
  tamano = "md",
}: {
  valor: T;
  opciones: { valor: T; texto: React.ReactNode; titulo?: string }[];
  onChange: (v: T) => void;
  etiqueta: string;
  className?: string;
  tamano?: "sm" | "md";
}) {
  return (
    <ToggleGroup.Root
      type="single"
      value={valor}
      onValueChange={(v) => v && onChange(v as T)}
      aria-label={etiqueta}
      className={cn("relative inline-flex rounded-full border border-border bg-campo p-0.5", className)}
    >
      <Lente arrastrable className="bg-accent-100 shadow-[inset_0_0_0_1px_var(--accent-200)]" />
      {opciones.map((o) => (
        <ToggleGroup.Item
          key={o.valor}
          value={o.valor}
          title={o.titulo}
          className={cn(
            "tnum relative z-[1] rounded-full px-3.5 font-medium text-muted transition-colors duration-[var(--dur-fast)] ease-vesta hover:text-text focus-visible:shadow-focus focus-visible:outline-none data-[state=on]:text-accent-700",
            tamano === "sm" ? "h-8 min-w-9 text-caption max-sm:h-11" : "h-10 min-w-11 text-small max-sm:h-11", // 44 px táctiles en teléfono
          )}
        >
          {o.texto}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
