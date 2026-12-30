import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

// Botón Vesta: primary (lima sólida con resplandor), secondary (vidrio con borde), ghost, danger-soft (crit-bg + crit).
// Es una cápsula: al tocarlo se hunde 3 % al instante y vuelve con el resorte; foco shadow-focus.
export const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-[background-color,border-color,color,box-shadow,opacity,transform] duration-[var(--dur)] ease-resorte active:scale-[0.97] active:duration-[80ms] focus-visible:shadow-focus focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:stroke-[1.75]",
  {
    variants: {
      variant: {
        primary: "bg-accent-500 text-on-accent shadow-1 hover:bg-accent-600 hover:shadow-acento",
        secondary: "border border-border-strong bg-surface-2 text-text hover:border-accent-300 hover:bg-accent-50",
        ghost: "text-muted hover:bg-surface-2 hover:text-text",
        "danger-soft": "border border-crit/30 bg-crit-bg text-crit hover:border-crit/60",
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
