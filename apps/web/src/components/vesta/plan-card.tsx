import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { PlanCfg } from "@/lib/tipos";

export function PlanCard({
  plan,
  actual,
  destacado,
  rasgos,
  pie,
}: {
  plan: PlanCfg;
  actual?: boolean;
  destacado?: ReactNode;
  rasgos: string[];
  pie?: ReactNode;
}) {
  return (
    <article
      className={cn(
        "vidrio relative flex flex-col gap-4 rounded-xl border bg-bg p-6 shadow-1",
        actual ? "border-2 border-accent-600" : "border-border",
      )}
      aria-current={actual ? "true" : undefined}
    >
      {actual && (
        <span className="absolute -top-3 left-5 rounded-full bg-accent-500 px-2.5 py-0.5 text-caption font-medium text-on-accent">Tu plan</span>
      )}
      <div>
        <h3 className="text-h3 font-semibold">{plan.nombre}</h3>
        <p className="mt-2">
          <span className="font-display text-h1 font-bold text-text">{plan.precio_clp === 0 ? "$0" : plan.precio_texto.split(" ")[0]}</span>
          {plan.precio_clp > 0 && <span className="ml-1 text-small text-muted">{plan.precio_texto.split(" ").slice(1).join(" ")}</span>}
        </p>
        {destacado && <div className="mt-2 text-small text-accent-700">{destacado}</div>}
      </div>
      <ul className="flex flex-1 flex-col gap-2 text-small text-text">
        {rasgos.map((r) => (
          <li key={r} className="flex gap-2">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0 stroke-[2] text-ok" />
            {r}
          </li>
        ))}
      </ul>
      {pie}
    </article>
  );
}
