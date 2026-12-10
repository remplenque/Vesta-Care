"use client";
import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import { useRef, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

// Último elemento con foco fuera de un diálogo. Lo usamos para devolver el foco al cerrar: Radix lo devuelve a su
// <Trigger>, pero nuestros diálogos se abren controlados (sin Trigger) y a veces con un campo en autoFocus,
// que roba el foco antes de que Radix alcance a recordar el origen.
let ultimoFoco: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "focusin",
    (e) => {
      if (e.target instanceof HTMLElement && !e.target.closest('[role="dialog"], [role="alertdialog"]')) ultimoFoco = e.target;
    },
    true,
  );
}

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({
  className,
  children,
  titulo,
  descripcion,
  lateral,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...p
}: ComponentProps<typeof D.Content> & { titulo: ReactNode; descripcion?: ReactNode; lateral?: boolean }) {
  // Devolver el foco a quien abrió el diálogo (WCAG 2.4.3); ver ultimoFoco arriba.
  const origen = useRef<HTMLElement | null>(null);
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-velo backdrop-blur-[3px] data-[state=open]:animate-[entra_var(--dur)_var(--ease)]" />
      <D.Content
        className={cn(
          "vidrio-flotante fixed z-50 border border-border-strong shadow-2 focus:outline-none",
          lateral
            ? "inset-y-0 right-0 w-full max-w-md overflow-y-auto overscroll-contain rounded-l-xl data-[state=open]:animate-[entra-lateral_var(--dur-slow)_var(--ease)]"
            : "left-1/2 top-1/2 w-[calc(100vw-32px)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl data-[state=open]:animate-[aparece-centro_var(--dur-slow)_var(--ease-resorte)]",
          className,
        )}
        {...p}
        onOpenAutoFocus={(e) => {
          origen.current = ultimoFoco;
          onOpenAutoFocus?.(e);
        }}
        onCloseAutoFocus={(e) => {
          onCloseAutoFocus?.(e);
          // Si un campo tenía autoFocus, Radix no llama a onOpenAutoFocus: queda el último foco de afuera.
          const destino = origen.current ?? ultimoFoco;
          if (e.defaultPrevented || !destino?.isConnected) return;
          e.preventDefault();
          destino.focus();
        }}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div>
            <D.Title className="font-display text-h3 font-bold">{titulo}</D.Title>
            {descripcion ? (
              <D.Description className="mt-1 text-small text-muted">{descripcion}</D.Description>
            ) : (
              <D.Description className="sr-only">Diálogo</D.Description>
            )}
          </div>
          <D.Close className="-mr-2 -mt-1 grid size-11 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-text focus-visible:shadow-focus">
            <X className="size-5 stroke-[1.75]" aria-hidden />
            <span className="sr-only">Cerrar</span>
          </D.Close>
        </div>
        <div className="px-5 py-4">{children}</div>
      </D.Content>
    </D.Portal>
  );
}
