"use client";
// Reflejo del vidrio: un solo listener delegado escribe --mx/--my en el panel .vidrio bajo el puntero, una vez por
// cuadro. Sin listeners por tarjeta ni renders de React. Apagado en táctil y con prefers-reduced-motion.
import { useEffect } from "react";

export function useBrillo() {
  useEffect(() => {
    const fino = window.matchMedia("(hover: hover) and (pointer: fine)");
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
    let actual: HTMLElement | null = null;
    let cuadro = 0;
    let x = 0;
    let y = 0;
    let objetivo: Element | null = null;

    const soltar = () => {
      actual?.style.removeProperty("--mx");
      actual?.style.removeProperty("--my");
      actual = null;
    };
    const pintar = () => {
      cuadro = 0;
      const el = objetivo instanceof Element ? (objetivo.closest(".vidrio") as HTMLElement | null) : null;
      if (el !== actual) soltar();
      if (!el) return;
      actual = el;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${Math.round(x - r.left)}px`);
      el.style.setProperty("--my", `${Math.round(y - r.top)}px`);
    };
    const mover = (e: PointerEvent) => {
      if (!fino.matches || quieto.matches || e.pointerType !== "mouse") return;
      x = e.clientX;
      y = e.clientY;
      objetivo = e.target as Element | null;
      if (!cuadro) cuadro = requestAnimationFrame(pintar);
    };
    const salir = () => {
      cancelAnimationFrame(cuadro);
      cuadro = 0;
      soltar();
    };
    document.addEventListener("pointermove", mover, { passive: true });
    document.documentElement.addEventListener("pointerleave", salir);
    return () => {
      document.removeEventListener("pointermove", mover);
      document.documentElement.removeEventListener("pointerleave", salir);
      salir();
    };
  }, []);
}
