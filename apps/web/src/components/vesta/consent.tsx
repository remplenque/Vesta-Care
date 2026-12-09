"use client";
import { Lock } from "lucide-react";
import { useId } from "react";
import { cn } from "@/lib/cn";
import { ALCANCE } from "@/lib/formato";
import type { Alcance } from "@/lib/tipos";
import { Switch } from "@/components/ui/switch";

/** Un alcance de consentimiento: título, explicación en una línea, ejemplo de quién ve qué, y el switch. */
export function ConsentToggleRow({
  alcance,
  activo,
  onChange,
  disabled,
}: {
  alcance: Alcance;
  activo: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const a = ALCANCE[alcance];
  return (
    <div className="flex items-start gap-4 py-4">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-body font-semibold text-text">
          {a.titulo}
        </label>
        <p id={`${id}-d`} className="mt-0.5 text-small text-muted">
          {a.explica}
        </p>
        <p className="mt-2 rounded-md bg-surface px-3 py-2 text-small text-muted">
          <span className="font-medium text-text">Por ejemplo: </span>
          {a.ejemplo}
        </p>
      </div>
      <Switch id={id} checked={activo} onCheckedChange={onChange} disabled={disabled} aria-describedby={`${id}-d`} className="mt-1" />
    </div>
  );
}

/** Aviso neutro (no rojo) cuando la persona no autorizó un alcance. */
export function ConsentBanner({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start gap-3 rounded-md border border-border bg-nodata-bg px-4 py-3 text-small text-nodata", className)}>
      <Lock aria-hidden className="mt-0.5 size-4 shrink-0 stroke-[1.75]" />
      <div>{children}</div>
    </div>
  );
}
