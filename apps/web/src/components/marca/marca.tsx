import { cn } from "@/lib/cn";

/**
 * Símbolo Vesta: "la casa que conversa", de la dirección de marca del equipo (design/Dirección recomendada,
 * rama main). Una casa con forma de globo de diálogo y una cara tranquila: el hogar que avisa. Aquí va en lima
 * "brote" con trazo de tinta bosque; los colores salen de los tokens --marca-* (docs/DISENO_SISTEMA.md §Marca).
 */
export const CASA_D =
  "M256 92 L424 218 Q432 224 432 236 L432 368 Q432 396 404 396 L220 396 L150 446 L164 396 L108 396 Q80 396 80 368 L80 236 Q80 224 88 218 Z";
export const BOCA_D = "M208 328 Q256 384 304 328 Q256 348 208 328 Z";
export const VISTA_SIMBOLO = "70 80 372 376";

export function Isotipo({ className, titulo, vivo }: { className?: string; titulo?: string; vivo?: boolean }) {
  return (
    <svg
      viewBox={VISTA_SIMBOLO}
      className={cn("size-8 shrink-0", className)}
      role={titulo ? "img" : undefined}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
    >
      <path d={CASA_D} fill="var(--marca-cuerpo)" stroke="var(--marca-tinta)" strokeWidth={12} strokeLinejoin="round" />
      {/* Los ojos parpadean cada ~5 s solo donde la marca "espera" (pantalla de carga); nunca en la navegación. */}
      <g className={cn(vivo && "origin-[256px_290px] animate-[parpadeo_5.2s_var(--ease)_infinite]")} fill="var(--marca-tinta)">
        <ellipse cx={216} cy={290} rx={13} ry={22} />
        <ellipse cx={296} cy={290} rx={13} ry={22} />
      </g>
      <circle cx={182} cy={334} r={19} fill="var(--marca-mejilla)" />
      <circle cx={330} cy={334} r={19} fill="var(--marca-mejilla)" />
      <path d={BOCA_D} fill="var(--marca-boca)" stroke="var(--marca-tinta)" strokeWidth={7} strokeLinejoin="round" />
    </svg>
  );
}

/** Logotipo: símbolo + "Vesta" en Atkinson Hyperlegible Next 800 + "Care" en lima, tracking −0,03 em (dirección de marca). */
export function Logotipo({ className, tamano = "md" }: { className?: string; tamano?: "sm" | "md" | "lg" | "xl" }) {
  return (
    <span translate="no" className={cn("inline-flex items-center", tamano === "xl" ? "gap-4" : "gap-2", className)}>
      <Isotipo className={tamano === "xl" ? "size-20" : tamano === "lg" ? "size-11" : tamano === "sm" ? "size-7" : "size-8"} />
      <span
        className={cn(
          "whitespace-nowrap font-display font-extrabold leading-none tracking-[-0.03em]",
          tamano === "xl" ? "text-[64px]" : tamano === "lg" ? "text-[34px]" : tamano === "sm" ? "text-[19px]" : "text-[23px]",
        )}
      >
        <span className="text-text">Vesta</span> <span className="text-accent-500">Care</span>
      </span>
    </span>
  );
}

/** Ícono de app: el símbolo sobre un cuadrado redondeado de bosque con un halo lima (favicon, PWA, apple-touch). */
export function IconoApp({ className, titulo }: { className?: string; titulo?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={className} role={titulo ? "img" : undefined} aria-label={titulo} aria-hidden={titulo ? undefined : true}>
      <defs>
        <radialGradient id="halo-app" cx="50%" cy="38%" r="62%">
          <stop offset="0" stopColor="var(--marca-halo)" />
          <stop offset="1" stopColor="var(--marca-fondo)" />
        </radialGradient>
      </defs>
      <rect width={512} height={512} rx={112} fill="url(#halo-app)" />
      <rect x={3} y={3} width={506} height={506} rx={109} fill="none" stroke="var(--marca-filo)" strokeWidth={6} />
      <g transform="translate(51 42) scale(0.8)">
        <path d={CASA_D} fill="var(--marca-cuerpo)" stroke="var(--marca-tinta)" strokeWidth={12} strokeLinejoin="round" />
        <ellipse cx={216} cy={290} rx={13} ry={22} fill="var(--marca-tinta)" />
        <ellipse cx={296} cy={290} rx={13} ry={22} fill="var(--marca-tinta)" />
        <circle cx={182} cy={334} r={19} fill="var(--marca-mejilla)" />
        <circle cx={330} cy={334} r={19} fill="var(--marca-mejilla)" />
        <path d={BOCA_D} fill="var(--marca-boca)" stroke="var(--marca-tinta)" strokeWidth={7} strokeLinejoin="round" />
      </g>
    </svg>
  );
}
