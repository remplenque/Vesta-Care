"use client";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/cn";
import { FUENTE, hace } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import type { Persona } from "@/lib/tipos";

/** "En vivo" para 4G; "Sincronizado hace 25 min" para relojes de consumo (datos en lote). */
export function SyncIndicator({ persona, className }: { persona: Persona; className?: string }) {
  const ahora = useAhora(15000);
  const d = persona.dispositivo;
  if (!d) return null;
  const consumo = FUENTE[d.fuente]?.tipo === "consumo";
  if (persona.sin_datos)
    return (
      <span className={cn("inline-flex items-center gap-1.5 text-small text-muted", className)}>
        <span aria-hidden className="size-2 rounded-full border border-dashed border-nodata" />
        {persona.ultimo_dato ?? persona.ultima_senal ? `Sin datos ${hace(persona.ultimo_dato ?? persona.ultima_senal, ahora).replace(/^hace/, "desde hace")}` : "Esperando la primera señal"}
      </span>
    );
  if (consumo)
    return (
      <span className={cn("inline-flex items-center gap-1.5 text-small text-muted", className)}>
        <RefreshCw aria-hidden className="size-3.5 stroke-[1.75]" />
        Sincronizado {hace(persona.datos_hasta ?? persona.ultimo_dato, ahora)}
      </span>
    );
  return <EnVivo className={className} />;
}

export function EnVivo({ className, estado = "en_vivo" }: { className?: string; estado?: "en_vivo" | "reconectando" | "conectando" }) {
  const vivo = estado === "en_vivo";
  return (
    <span className={cn("inline-flex items-center gap-2 text-small font-medium", vivo ? "text-ok" : "text-muted", className)} role="status">
      <span className="relative grid size-2.5 place-items-center">
        <span aria-hidden className={cn("absolute size-2.5 rounded-full", vivo ? "animate-respira bg-ok-dot" : "bg-border-strong")} />
      </span>
      {vivo ? "En vivo" : estado === "conectando" ? "Conectando…" : "Reconectando…"}
    </span>
  );
}
