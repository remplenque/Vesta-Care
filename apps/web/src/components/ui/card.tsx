import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div className={cn("vidrio rounded-lg border border-border bg-bg shadow-1", className)} {...p} />;
}

export function CardHeader({ className, ...p }: ComponentProps<"div">) {
  return <div className={cn("flex items-start justify-between gap-3 px-4 pt-4", className)} {...p} />;
}

export function CardTitle({ className, ...p }: ComponentProps<"h3">) {
  return <h3 className={cn("text-h3 font-semibold text-text", className)} {...p} />;
}

export function CardBody({ className, ...p }: ComponentProps<"div">) {
  return <div className={cn("p-4", className)} {...p} />;
}

export function Chip({ className, ...p }: ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 text-caption font-medium text-muted [&_svg]:size-3.5 [&_svg]:stroke-[1.75]",
        className,
      )}
      {...p}
    />
  );
}

export function Kbd({ className, ...p }: ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn("rounded border border-border-strong bg-surface px-1.5 font-mono text-[12px] text-muted", className)}
      {...p}
    />
  );
}

export function Separador({ className }: { className?: string }) {
  return <hr className={cn("border-0 border-t border-border", className)} />;
}
