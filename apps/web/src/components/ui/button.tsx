import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

// Botón Vesta: primary (accent-600), secondary (borde), ghost, danger-soft (crit-bg + crit). Radio 12, foco shadow-focus.
export const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-[background-color,border-color,color,box-shadow,opacity] duration-[var(--dur-fast)] ease-vesta focus-visible:shadow-focus focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:stroke-[1.75]",
  {
    variants: {
      variant: {
        primary: "bg-accent-600 text-white shadow-1 hover:bg-accent-700 active:bg-accent-700",
        secondary: "border border-border-strong bg-bg text-text hover:bg-surface-2 active:bg-surface-2",
        ghost: "text-muted hover:bg-surface-2 hover:text-text",
        "danger-soft": "bg-crit-bg text-crit hover:bg-crit-bg/70 border border-crit/15",
        link: "text-accent-700 underline-offset-4 hover:underline px-0 min-h-0",
      },
      size: {
        sm: "h-9 min-w-9 px-3 text-small max-sm:h-11", // 44 px táctiles en teléfono
        md: "h-11 min-w-11 px-4 text-small",
        lg: "h-[52px] min-w-[52px] px-6 text-body",
        icon: "size-11 p-0",
        "icon-sm": "size-9 p-0 max-sm:size-11",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Props = ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean; loading?: boolean };

export function Button({ className, variant, size, asChild, loading, children, disabled, ...props }: Props) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading && <LoaderCircle className="animate-spin" aria-hidden />}
          {children}
        </>
      )}
    </Comp>
  );
}
