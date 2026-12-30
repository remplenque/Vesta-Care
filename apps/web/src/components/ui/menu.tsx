"use client";
// Menú desplegable de vidrio (Radix DropdownMenu): teclado, foco y lectores de pantalla resueltos por Radix.
import { DropdownMenu } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const Menu = DropdownMenu.Root;
export const MenuDisparador = DropdownMenu.Trigger;
export const MenuGrupoRadio = DropdownMenu.RadioGroup;

export function MenuContenido({ className, children, ...props }: ComponentProps<typeof DropdownMenu.Content>) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        align="end"
        sideOffset={8}
        collisionPadding={12}
        className={cn(
          "vidrio-flotante vidrio-grueso flota z-50 w-[min(300px,calc(100vw-24px))] origin-[var(--radix-dropdown-menu-content-transform-origin)] animate-aparece rounded-lg border border-border-strong p-1.5 data-[state=closed]:animate-se-va focus:outline-none",
          className,
        )}
        {...props}
      >
        {children}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  );
}

const ITEM =
  "flex min-h-11 cursor-pointer select-none items-center gap-3 rounded-md px-3 text-small font-medium text-text outline-none transition-colors duration-[var(--dur-fast)] data-[highlighted]:bg-accent-100 data-[highlighted]:text-accent-700 [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:stroke-[1.75] [&_svg]:text-muted data-[highlighted]:[&_svg]:text-accent-700";

export function MenuItem({ className, ...props }: ComponentProps<typeof DropdownMenu.Item>) {
  return <DropdownMenu.Item className={cn(ITEM, className)} {...props} />;
}

export function MenuItemRadio({ className, children, ...props }: ComponentProps<typeof DropdownMenu.RadioItem>) {
  return (
    <DropdownMenu.RadioItem
      className={cn(ITEM, "data-[state=checked]:text-accent-700 data-[state=checked]:[&_svg]:text-accent-700", className)}
      {...props}
    >
      {children}
      <DropdownMenu.ItemIndicator className="ml-auto size-2 rounded-full bg-accent-500" />
    </DropdownMenu.RadioItem>
  );
}

export function MenuEtiqueta({ className, ...props }: ComponentProps<typeof DropdownMenu.Label>) {
  return <DropdownMenu.Label className={cn("px-3 pb-1 pt-2 text-caption font-semibold text-subtle", className)} {...props} />;
}

export function MenuSeparador({ className }: { className?: string }) {
  return <DropdownMenu.Separator className={cn("mx-1 my-1.5 h-px bg-border", className)} />;
}
