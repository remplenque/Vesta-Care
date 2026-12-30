"use client";
import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import { useRef, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useHojaArrastrable } from "@/lib/hoja";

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
  const asa = useHojaArrastrable();
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-velo backdrop-blur-[3px] data-[state=closed]:animate-[velo-sale_180ms_ease-in_both] data-[state=open]:animate-[velo-entra_var(--dur)_ease-out]" />
      <D.Content
        className={cn(
          "vidrio-flotante vidrio-grueso flota fixed z-50 border border-border-strong focus:outline-none",
          lateral
            ? "inset-y-0 right-0 w-full max-w-md overflow-y-auto overscroll-contain rounded-l-xl data-[state=closed]:animate-[sale-lateral_180ms_ease-in_both] data-[state=open]:animate-[entra-lateral_var(--dur-slow)_var(--ease-resorte)]"
            : cn(
                "rounded-xl sm:left-1/2 sm:top-1/2 sm:w-[calc(100vw-32px)] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:data-[state=closed]:animate-se-va sm:data-[state=open]:animate-aparece",
                // En teléfono es una hoja: sale desde abajo, cerca del pulgar, y se puede bajar con el dedo.
                "max-sm:inset-x-2 max-sm:bottom-[calc(8px+env(safe-area-inset-bottom))] max-sm:max-h-[calc(100dvh-24px)] max-sm:overflow-y-auto max-sm:overscroll-contain max-sm:data-[state=closed]:animate-[hoja-sale_200ms_ease-in_both] max-sm:data-[state=open]:animate-[hoja-entra_var(--dur-slow)_var(--ease-resorte)]",
              ),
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
        <div ref={lateral ? undefined : asa} className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 max-sm:relative max-sm:pt-6">
          {!lateral && <span aria-hidden className="absolute left-1/2 top-2 h-1 w-9 -translate-x-1/2 rounded-full bg-border-strong sm:hidden" />}
          <div className="min-w-0">
            <D.Title className="font-display text-h3 font-bold">{titulo}</D.Title>
            {descripcion ? (
              <D.Description className="mt-1 text-small text-muted">{descripcion}</D.Description>
            ) : (
              <D.Description className="sr-only">Diálogo</D.Description>
            )}
          </div>
          <D.Close className="cede -mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text focus-visible:shadow-focus">
            <X className="size-5 stroke-[1.75]" aria-hidden />
            <span className="sr-only">Cerrar</span>
          </D.Close>
        </div>
        <div className="px-5 py-4">{children}</div>
      </D.Content>
    </D.Portal>
  );
}
