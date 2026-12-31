"use client";
import { Check, CircleAlert, Info, X } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { useAvisos, type Aviso } from "@/lib/avisos";

/** Un error se lee con calma; una confirmación basta con verla pasar (D-069). */
const DURACION_MS = { ok: 5000, info: 5000, error: 12_000 };

export function Avisos() {
  const lista = useAvisos((s) => s.lista);
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 max-sm:bottom-[calc(96px+env(safe-area-inset-bottom))] z-[70] flex w-[min(380px,calc(100vw-32px))] flex-col gap-2">
      {lista.map((a) => (
        <Tarjeta key={a.id} aviso={a} />
      ))}
    </div>
  );
}

function Tarjeta({ aviso: { id, texto, tono = "ok" } }: { aviso: Aviso }) {
  const quitar = useAvisos((s) => s.quitar);
  const [encima, setEncima] = useState(false);
  useEffect(() => {
    if (encima) return;
    const t = setTimeout(() => quitar(id), DURACION_MS[tono]);
    return () => clearTimeout(t);
  }, [encima, id, quitar, tono]);
  const Icono = tono === "error" ? CircleAlert : tono === "info" ? Info : Check;
  return (
    <div
      onPointerEnter={() => setEncima(true)}
      onPointerLeave={() => setEncima(false)}
      onFocus={() => setEncima(true)}
      onBlur={() => setEncima(false)}
      className="vidrio-flotante vidrio-grueso flota pointer-events-auto flex animate-aparece items-start gap-3 rounded-lg border border-border-strong py-3 pl-4 pr-2"
    >
      <Icono
        aria-hidden
        className={cn("mt-0.5 size-[18px] shrink-0 stroke-[1.75]", tono === "error" ? "text-crit" : tono === "info" ? "text-accent-700" : "text-ok")}
      />
      <p className="flex-1 text-small text-text">{texto}</p>
      <button
        type="button"
        onClick={() => quitar(id)}
        className="-my-2.5 grid size-11 shrink-0 place-items-center rounded-md text-muted hover:text-text focus-visible:shadow-focus focus-visible:outline-none"
        aria-label="Cerrar aviso"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
