"use client";
import { useState, type ComponentProps } from "react";
import { Input } from "./campo";

/**
 * Campo de número que se puede borrar y reescribir: mientras se escribe manda el borrador, y solo se avisa cuando el
 * valor sirve. Al salir vuelve a mostrar el último valor válido.
 */
export function InputNumero({ valor, onCambio, min = 1, max = 200, ...p }: Omit<ComponentProps<"input">, "value" | "onChange" | "min" | "max"> & { valor: number; onCambio: (n: number) => void; min?: number; max?: number }) {
  const [borrador, setBorrador] = useState<string | null>(null);
  const sirve = (t: string) => t.trim() !== "" && Number.isFinite(+t) && +t >= min && +t <= max;
  return (
    <Input
      {...p}
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      value={borrador ?? valor}
      aria-invalid={borrador != null && !sirve(borrador) ? true : undefined}
      onChange={(e) => {
        setBorrador(e.target.value);
        if (sirve(e.target.value) && +e.target.value !== valor) onCambio(+e.target.value);
      }}
      onBlur={() => setBorrador(null)}
    />
  );
}
