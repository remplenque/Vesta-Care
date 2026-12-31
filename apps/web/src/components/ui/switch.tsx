"use client";
import { Switch as S } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Switch({ className, ...p }: ComponentProps<typeof S.Root>) {
  return (
    <S.Root
      className={cn(
        "relative inline-flex h-7 after:absolute after:-inset-2 w-12 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-border-strong transition-colors duration-[var(--dur)] ease-vesta focus-visible:shadow-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-accent-500",
        className,
      )}
      {...p}
    >
      <S.Thumb className="pointer-events-none block size-6 translate-x-0.5 rounded-full bg-text shadow-1 transition-[transform,background-color] duration-[var(--dur)] ease-resorte data-[state=checked]:translate-x-[22px] data-[state=checked]:bg-on-accent" />
    </S.Root>
  );
}
