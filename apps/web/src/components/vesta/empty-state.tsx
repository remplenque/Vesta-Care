import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Ilustración lineal mínima en accent-300: un hogar en calma con una llama suave. */
export function IlustracionCalma({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 80" fill="none" className={cn("h-20 w-[120px] text-accent-300", className)} aria-hidden>
      <path d="M8 70h104" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M30 70V40l30-22 30 22v30" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
      <path
        d="M60 60c-6 0-9-4-9-8.5 0-5 4.5-7.5 6-12 2.5 2.5 3 5 2.5 7.5 2.5-1 4-3 4.5-5 3.5 3 5 6.5 5 9.5 0 5-3 8.5-9 8.5z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <circle cx="98" cy="22" r="5" stroke="currentColor" strokeWidth="1.75" />
      <path d="M14 58c4-6 10-6 14 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export function EmptyState({
  titulo,
  children,
  accion,
  className,
  ilustracion = true,
}: {
  titulo: ReactNode;
  children?: ReactNode;
  accion?: ReactNode;
  className?: string;
  ilustracion?: boolean;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 px-6 py-10 text-center", className)}>
      {ilustracion && <IlustracionCalma />}
      <p className="font-display text-h3 font-semibold text-text">{titulo}</p>
      {children && <div className="max-w-sm text-small text-muted">{children}</div>}
      {accion}
    </div>
  );
}
