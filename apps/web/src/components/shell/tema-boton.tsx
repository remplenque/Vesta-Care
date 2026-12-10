"use client";
import { Moon, Sun } from "lucide-react";
import { elegirTema, useTema } from "@/lib/tema";
import { cn } from "@/lib/cn";

/** Alterna claro / oscuro. El ícono muestra el tema al que se cambia; la etiqueta lo dice en palabras. */
export function TemaBoton({ className }: { className?: string }) {
  const tema = useTema();
  const destino = tema === "claro" ? "oscuro" : "claro";
  const Icono = destino === "oscuro" ? Moon : Sun;
  return (
    <button
      type="button"
      onClick={() => elegirTema(destino)}
      aria-label={destino === "oscuro" ? "Cambiar a modo oscuro" : "Cambiar a modo claro"}
      title={destino === "oscuro" ? "Modo oscuro" : "Modo claro"}
      className={cn(
        "grid size-11 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-text focus-visible:shadow-focus focus-visible:outline-none",
        className,
      )}
    >
      <Icono aria-hidden className="size-5 stroke-[1.75] transition-transform duration-[var(--dur-slow)] ease-resorte hover:rotate-12" />
    </button>
  );
}
