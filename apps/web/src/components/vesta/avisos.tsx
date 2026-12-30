"use client";
import { Check, CircleAlert, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useAvisos } from "@/lib/avisos";

export function Avisos() {
  const { lista, quitar } = useAvisos();
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 max-sm:bottom-[calc(96px+env(safe-area-inset-bottom))] z-[70] flex w-[min(380px,calc(100vw-32px))] flex-col gap-2">
      {lista.map((a) => {
        const Icono = a.tono === "error" ? CircleAlert : a.tono === "info" ? Info : Check;
        return (
          <div
            key={a.id}
            className="vidrio-flotante vidrio-grueso flota pointer-events-auto flex animate-aparece items-start gap-3 rounded-lg border border-border-strong px-4 py-3"
          >
            <Icono
              aria-hidden
              className={cn("mt-0.5 size-[18px] shrink-0 stroke-[1.75]", a.tono === "error" ? "text-crit" : a.tono === "info" ? "text-accent-700" : "text-ok")}
            />
            <p className="flex-1 text-small text-text">{a.texto}</p>
            <button onClick={() => quitar(a.id)} className="-m-1 grid size-7 place-items-center rounded text-muted hover:text-text" aria-label="Cerrar aviso">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        );
      })}
    </div>
  );
}
