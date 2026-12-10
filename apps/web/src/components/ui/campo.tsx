import type { ComponentProps, ReactNode } from "react";
import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

const base =
  "w-full rounded-md border border-border-strong bg-campo px-3 text-body text-text placeholder:text-subtle transition-[box-shadow,border-color] duration-[var(--dur-fast)] hover:border-accent-300 focus-visible:border-accent-500 focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-50 aria-[invalid=true]:border-crit";

export function Input({ className, ...p }: ComponentProps<"input">) {
  return <input className={cn(base, "h-11", className)} {...p} />;
}

export function Textarea({ className, ...p }: ComponentProps<"textarea">) {
  return <textarea className={cn(base, "min-h-24 py-2.5", className)} {...p} />;
}

export function Select({ className, ...p }: ComponentProps<"select">) {
  return (
    <div className="relative">
      <select className={cn(base, "h-11 appearance-none pr-10", className)} {...p} />
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 stroke-[1.75] text-muted" />
    </div>
  );
}

/** Campo con etiqueta, ayuda y error asociados por id (a11y). */
export function Campo({
  etiqueta,
  ayuda,
  error,
  children,
  className,
}: {
  etiqueta: ReactNode;
  ayuda?: ReactNode;
  error?: ReactNode;
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const desc = [ayuda ? `${id}-a` : null, error ? `${id}-e` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-small font-medium text-text">
        {etiqueta}
      </label>
      {children({ id, "aria-describedby": desc, "aria-invalid": error ? true : undefined })}
      {ayuda && (
        <p id={`${id}-a`} className="text-small text-muted">
          {ayuda}
        </p>
      )}
      {error && (
        <p id={`${id}-e`} className="text-small text-crit" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
