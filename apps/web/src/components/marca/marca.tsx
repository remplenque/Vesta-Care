import { cn } from "@/lib/cn";

/**
 * Isotipo Vesta (opción B "Hogar encendido", ver docs/DISENO_PLAN.md): techo y muros en un trazo
 * redondeado continuo que se cierra en una llama suave al centro. Color accent-600.
 */
export const ISOTIPO_D =
  "M9.5 26.5H8.75A1.75 1.75 0 0 1 7 24.75V14.2L16 6.5l9 7.7v10.55a1.75 1.75 0 0 1-1.75 1.75H16c-2.6 0-4.1-1.7-4.1-3.7 0-2.5 2.3-3.6 3-6.1 1.4 1.1 1.7 2.5 1.4 3.7 1.1-.55 1.9-1.45 2.2-2.45 1.7 1.45 2.4 3.1 2.4 4.7 0 2.1-1.5 3.85-4.6 3.85";

export function Isotipo({ className, titulo }: { className?: string; titulo?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={cn("size-8 text-accent-600", className)}
      role={titulo ? "img" : undefined}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
    >
      <path d={ISOTIPO_D} stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Logotipo: "Vesta" en Plus Jakarta Sans 700 + "Care" en 500 con text-muted. */
export function Logotipo({ className, tamano = "md" }: { className?: string; tamano?: "sm" | "md" | "lg" }) {
  return (
    <span translate="no" className={cn("inline-flex items-center gap-2", className)}>
      <Isotipo className={tamano === "lg" ? "size-11" : tamano === "sm" ? "size-6" : "size-8"} />
      <span
        className={cn(
          "font-display leading-none tracking-[-0.02em]",
          tamano === "lg" ? "text-[32px]" : tamano === "sm" ? "text-[17px]" : "text-[21px]",
        )}
      >
        <span className="font-bold text-text">Vesta</span> <span className="font-medium text-muted">Care</span>
      </span>
    </span>
  );
}

/** Las tres exploraciones del isotipo (docs/DISENO_PLAN.md §Marca). B es la elegida. */
export const ISOTIPOS = [
  {
    id: "A",
    nombre: "Anillo de pulso",
    idea: "Un círculo abierto (la esfera del reloj) atravesado por un latido. Claro, pero dice 'monitor cardíaco' antes que 'cuidado'.",
    d: "M26 16a10 10 0 1 1-4.2-8.15M5.5 16h5l2-4 3.5 8 2.5-5.5 1.5 1.5h6.5",
  },
  {
    id: "B",
    nombre: "Hogar encendido",
    idea: "Techo y muros en un solo trazo que se cierra en una llama suave: Vesta, la diosa del hogar. Calidez sin iconografía clínica.",
    d: ISOTIPO_D,
  },
  {
    id: "C",
    nombre: "Casa-reloj",
    idea: "La caja del reloj con un techo a dos aguas y una correa. Literal: funciona como ícono de app pero se confunde con una tienda de relojes.",
    d: "M12 4.5h8M12 27.5h8M9.5 13.5 16 8l6.5 5.5V23a1.5 1.5 0 0 1-1.5 1.5H11A1.5 1.5 0 0 1 9.5 23zM16 15.5v3l2 1.5",
  },
] as const;

export function IsotipoTrazo({ d, className, titulo }: { d: string; className?: string; titulo?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={cn("size-8 text-accent-600", className)} role="img" aria-label={titulo}>
      <path d={d} stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
