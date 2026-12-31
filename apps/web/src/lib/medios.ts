"use client";
import { useSyncExternalStore } from "react";

/** Teléfono: las tablas anchas pasan a tarjetas. Es el mismo corte `md` de Tailwind (768 px). */
const CONSULTA = "(max-width: 767.98px)";

export function useTelefono(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(CONSULTA);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(CONSULTA).matches,
    () => false,
  );
}
