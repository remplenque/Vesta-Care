"use client";
// En teléfono los diálogos son hojas que se bajan con el dedo desde su encabezado: siguen el dedo 1:1, resisten hacia
// arriba y, al soltar, el envión decide si se cierran o vuelven. Quien no arrastra tiene la X y Escape.
import { useCallback } from "react";
import { elastico, movimientoReducido, proyectar, velocidad } from "./resorte";

/** Ref para el encabezado del diálogo. Cierra con el botón de cerrar, así Radix devuelve el foco como siempre. */
export function useHojaArrastrable() {
  return useCallback((asa: HTMLElement | null) => {
    const hoja = asa?.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]');
    if (!asa || !hoja) return;
    const telefono = window.matchMedia("(max-width: 639px)");
    let g: { id: number; y0: number; base: number; activo: boolean; muestras: { t: number; p: number }[] } | null = null;

    const abajo = (e: PointerEvent) => {
      if (!telefono.matches || !e.isPrimary || (e.target as Element).closest("button, a, input")) return;
      const base = new DOMMatrix(getComputedStyle(hoja).transform).m42; // donde se ve ahora, aunque venga entrando
      g = { id: e.pointerId, y0: e.clientY, base, activo: false, muestras: [{ t: e.timeStamp, p: e.clientY }] };
    };
    const mover = (e: PointerEvent) => {
      if (!g || e.pointerId !== g.id) return;
      if (!g.activo) {
        if (Math.abs(e.clientY - g.y0) < 8) return;
        g.activo = true;
        g.y0 = e.clientY;
        asa.setPointerCapture(e.pointerId);
        hoja.getAnimations().forEach((a) => a.cancel());
        hoja.style.transition = "none";
      }
      g.muestras = [...g.muestras.slice(-11), { t: e.timeStamp, p: e.clientY }];
      const y = g.base + e.clientY - g.y0;
      hoja.style.transform = `translateY(${y < 0 ? elastico(y, hoja.offsetHeight) : y}px)`;
    };
    const volver = () => {
      hoja.style.transition = movimientoReducido() ? "none" : "transform var(--dur-slow) var(--ease-resorte)";
      hoja.style.transform = "translateY(0)";
    };
    const soltar = (e: PointerEvent) => {
      if (!g || e.pointerId !== g.id) return;
      const { activo, muestras, base, y0 } = g;
      g = null;
      if (!activo) return;
      const v = velocidad(muestras);
      const fin = base + e.clientY - y0 + proyectar(v);
      if (e.type === "pointerup" && v > -50 && fin > hoja.offsetHeight * 0.4) {
        asa.querySelector("button")?.click();
        // Si el diálogo no se dejó cerrar (p. ej. está guardando), la hoja vuelve a su lugar.
        setTimeout(() => hoja.isConnected && hoja.dataset.state === "open" && volver(), 60);
      } else volver();
    };
    asa.style.touchAction = "none";
    // Si el arrastre seleccionara el título, el siguiente arrastraría esa selección y no la hoja.
    const sinSeleccion = (e: Event) => telefono.matches && e.preventDefault();
    asa.addEventListener("selectstart", sinSeleccion);
    asa.addEventListener("pointerdown", abajo);
    asa.addEventListener("pointermove", mover);
    asa.addEventListener("pointerup", soltar);
    asa.addEventListener("pointercancel", soltar);
    return () => {
      asa.removeEventListener("selectstart", sinSeleccion);
      asa.removeEventListener("pointerdown", abajo);
      asa.removeEventListener("pointermove", mover);
      asa.removeEventListener("pointerup", soltar);
      asa.removeEventListener("pointercancel", soltar);
    };
  }, []);
}
