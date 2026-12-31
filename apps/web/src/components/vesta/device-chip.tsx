"use client";
import { Battery, BatteryLow, BatteryWarning, Check, ChevronDown, Minus, Radio, Smartphone, X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { FUENTE, num } from "@/lib/formato";
import type { Capacidad, Persona } from "@/lib/tipos";

const CAP_NOMBRE: Record<string, string> = {
  fc: "Pulso",
  spo2: "Oxígeno",
  sueno: "Sueño",
  pasos: "Pasos",
  gps: "GPS",
  beacon: "Zona (beacon)",
  sos: "Botón SOS",
  caida: "Caídas",
  bateria: "Batería",
};

export function IconoBateria({ nivel, className }: { nivel?: number | null; className?: string }) {
  const I = nivel == null ? Battery : nivel < 5 ? BatteryWarning : nivel < 15 ? BatteryLow : Battery;
  return <I aria-hidden className={cn("size-4 stroke-[1.75]", nivel != null && nivel < 15 ? "text-warn" : "text-muted", className)} />;
}

/** Reloj de la persona: familia, fuente, batería y latencia; al expandir, su matriz de capacidades. */
export function DeviceChip({ persona, abierto: abiertoIni = false }: { persona: Persona; abierto?: boolean }) {
  const [abierto, setAbierto] = useState(abiertoIni);
  const d = persona.dispositivo;
  if (!d)
    return (
      <span className="inline-flex h-9 items-center gap-2 rounded-md border border-dashed border-border-strong px-3 text-small text-muted">
        Sin reloj asignado
      </span>
    );
  const consumo = FUENTE[d.fuente]?.tipo === "consumo";
  const Icono = consumo ? Smartphone : Radio;
  return (
    <div className="inline-flex max-w-full flex-col">
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        className="inline-flex h-9 max-w-full max-sm:h-11 items-center gap-2 rounded-md border border-border bg-bg px-3 text-small text-text shadow-1 hover:border-border-strong focus-visible:shadow-focus focus-visible:outline-none"
      >
        <Icono aria-hidden className="size-4 shrink-0 stroke-[1.75] text-accent-500" />
        <span className="min-w-0 truncate font-medium">{d.nombre_fuente}</span>
        <span aria-hidden className="text-border-strong">
          |
        </span>
        <IconoBateria nivel={persona.bateria} />
        <span className="tnum shrink-0 whitespace-nowrap">{persona.bateria != null ? `${persona.bateria}\u00a0%` : "—"}</span>
        <span aria-hidden className="text-border-strong">
          |
        </span>
        <span className="tnum shrink-0 whitespace-nowrap text-muted">
          {consumo ? "En lote" : persona.latencia_s != null ? `${num(persona.latencia_s, 1)}\u00a0s` : "—"}
        </span>
        <ChevronDown aria-hidden className={cn("size-4 text-muted transition-transform duration-[var(--dur)]", abierto && "rotate-180")} />
      </button>
      {abierto && persona.capacidades && (
        <div className="mt-2 animate-entra rounded-md border border-border bg-bg p-3 shadow-1">
          <p className="mb-2 text-caption text-muted">
            {d.modelo} · {d.id_externo}
          </p>
          <MatrizCapacidades capacidades={persona.capacidades} />
        </div>
      )}
    </div>
  );
}

export function MatrizCapacidades({ capacidades }: { capacidades: Record<string, Capacidad> }) {
  return (
    <table className="w-full text-small">
      <caption className="sr-only">Qué mide este reloj</caption>
      <tbody>
        {Object.entries(capacidades).map(([k, c]) => (
          <tr key={k} className="border-t border-border first:border-0">
            <th scope="row" className="py-1.5 pr-3 text-left font-medium text-text">
              {CAP_NOMBRE[k] ?? k}
            </th>
            <td className="py-1.5 pr-3">
              <span
                className={cn(
                  "inline-flex items-center gap-1 text-caption font-medium",
                  c.nivel === "si" ? "text-ok" : c.nivel === "parcial" ? "text-warn" : "text-muted",
                )}
              >
                {c.nivel === "si" ? <Check aria-hidden className="size-3.5" /> : c.nivel === "parcial" ? <Minus aria-hidden className="size-3.5" /> : <X aria-hidden className="size-3.5" />}
                {c.nivel === "si" ? "Sí" : c.nivel === "parcial" ? "Parcial" : "No"}
              </span>
            </td>
            <td className="py-1.5 text-caption text-muted">{c.nota}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
