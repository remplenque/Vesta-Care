"use client";
import { useLayoutEffect, useRef, useState } from "react";

/** Ancho del contenedor con ResizeObserver (los gráficos son SVG fluidos, sin librería). */
export function useAncho<T extends HTMLElement>(inicial = 600) {
  const ref = useRef<T>(null);
  const [ancho, setAncho] = useState(inicial);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setAncho(el.clientWidth || inicial);
    const ro = new ResizeObserver(([e]) => setAncho(Math.max(120, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [inicial]);
  return [ref, ancho] as const;
}

/** Ticks "limpios" (1, 2, 2.5, 5 × 10^n). */
export function ticksLimpios(min: number, max: number, n = 4): number[] {
  if (max <= min) max = min + 1;
  const paso0 = (max - min) / n;
  const mag = 10 ** Math.floor(Math.log10(paso0));
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= paso0) ?? paso0;
  const ini = Math.floor(min / paso) * paso;
  const out: number[] = [];
  // La última marca debe cubrir el máximo: si no, los picos quedan cortados arriba.
  for (let v = ini; ; v += paso) {
    out.push(Number(v.toFixed(6)));
    if (v >= max - paso * 0.001 || out.length > 50) break;
  }
  return out;
}
