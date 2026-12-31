import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { CASA_D } from "@/components/marca/marca";

/** Ilustración de calma: la casa que conversa, en línea lima apagada, con los ojos cerrados bajo la luna. */
export function IlustracionCalma({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 80" fill="none" className={cn("h-20 w-[120px] text-accent-300", className)} aria-hidden>
      <path d="M8 72h104" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" opacity={0.6} />
      <g transform="translate(16.4 -4.6) scale(0.17)">
        <path d={CASA_D} fill="var(--accent-50)" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <path d="M198 296q18 14 36 0M278 296q18 14 36 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <path d="M226 350q30 16 60 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </g>
      <path d="M101 15.5a6.5 6.5 0 1 0 5 10.6 5.2 5.2 0 0 1-5-10.6z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="88" cy="12" r="1" fill="currentColor" />
      <circle cx="110" cy="36" r="1" fill="currentColor" />
    </svg>
  );
}

export function EmptyState({
  titulo,
  children,
  accion,
  className,
  ilustracion = true,
  como: Titulo = "p",
}: {
  titulo: ReactNode;
  children?: ReactNode;
  accion?: ReactNode;
  className?: string;
  ilustracion?: boolean;
  /** Etiqueta del título: "h1" cuando el estado vacío es la página entera. */
  como?: "p" | "h1" | "h2";
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 px-6 py-10 text-center", className)}>
      {ilustracion && <IlustracionCalma />}
      <Titulo className="font-display text-h3 font-bold text-text">{titulo}</Titulo>
      {children && <div className="max-w-sm text-small text-muted">{children}</div>}
      {accion}
    </div>
  );
}
