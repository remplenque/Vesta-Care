"use client";
import { cn } from "@/lib/cn";
import { ESTADO_TEXTO } from "@/lib/formato";
import type { Persona } from "@/lib/tipos";
import { PersonaAvatar } from "./persona-avatar";

/** Tira horizontal de residentes: espejo accesible del gemelo 3D (navegable con teclado). */
export function ResidentStrip({
  personas,
  seleccionada,
  onSeleccionar,
}: {
  personas: Persona[];
  seleccionada?: string | null;
  onSeleccionar?: (p: Persona) => void;
}) {
  return (
    <nav aria-label="Residentes" className="min-w-0">
      <ul className="relative flex gap-1 overflow-x-auto pb-1">
        {personas.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => onSeleccionar?.(p)}
              aria-pressed={seleccionada === p.id}
              className={cn(
                "flex w-[88px] flex-col items-center gap-1.5 rounded-lg px-1 py-2 transition-colors duration-[var(--dur-fast)] focus-visible:shadow-focus focus-visible:outline-none",
                seleccionada === p.id ? "bg-accent-50" : "hover:bg-surface-2",
              )}
            >
              <span aria-hidden>
                <PersonaAvatar iniciales={p.iniciales} estado={p.estado} />
              </span>
              {/* El nombre accesible es el texto visible más lo que el ojo saca del color: «Jorge Araya Vega H1, bien». */}
              <span className="w-full truncate text-center text-caption font-medium text-text">
                {p.nombres}
                <span className="sr-only"> {p.apellidos}</span>
              </span>
              <span className="tnum -mt-1 text-[12px] leading-4 text-muted">
                {p.habitacion ?? "—"}
                <span className="sr-only">, {ESTADO_TEXTO[p.estado]}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
