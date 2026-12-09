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
          className="z-[60] max-w-xs rounded-md bg-text px-3 py-2 text-small text-white shadow-2 data-[state=delayed-open]:animate-[entra_var(--dur-fast)_var(--ease)]"
        >
          {texto}
          <T.Arrow className="fill-text" />
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
