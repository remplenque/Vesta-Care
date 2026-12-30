"use client";
import { Tooltip as T } from "radix-ui";
import type { ReactNode } from "react";

export const TooltipProvider = T.Provider;

export function Tip({ texto, children, lado = "top" }: { texto: ReactNode; children: ReactNode; lado?: "top" | "bottom" | "left" | "right" }) {
  return (
    <T.Root delayDuration={200}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={lado}
          sideOffset={6}
          className="vidrio-flotante vidrio-grueso flota z-[60] origin-[var(--radix-tooltip-content-transform-origin)] max-w-xs rounded-md border border-border-strong px-3 py-2 text-small text-text data-[state=delayed-open]:animate-[aparece_var(--dur)_var(--ease-resorte)]"
        >
          {texto}
          <T.Arrow className="fill-[var(--vidrio-grueso)]" />
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
