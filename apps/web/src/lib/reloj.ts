"use client";
// Reloj virtual: la API es la dueña del tiempo. Sincronizamos cada pocos segundos y extrapolamos en el cliente.
import { create } from "zustand";
import { useEffect, useSyncExternalStore } from "react";
import type { EstadoSim } from "./tipos";

interface Reloj {
  ancla: number | null; // ms virtuales en el instante `t0`
  t0: number; // performance.now() del ancla
  velocidad: number;
  pausado: boolean;
  sim: EstadoSim | null;
  /** Reloj fijado a mano (catálogo /_sistema, capturas): el sondeo no lo pisa. */
  fijo: boolean;
  sincronizar: (e: EstadoSim) => void;
}

export const useRelojStore = create<Reloj>((set) => ({
  ancla: null,
  t0: 0,
  velocidad: 1,
  pausado: false,
  sim: null,
  fijo: false,
  sincronizar: (e) => {
    if (useRelojStore.getState().fijo) return;
    set({ ancla: new Date(e.ahora).getTime(), t0: performance.now(), velocidad: e.velocidad, pausado: e.pausado, sim: e });
    // Refresca de inmediato todos los relojes (p. ej. tras un salto de escenario).
    relojes.forEach((r) => {
      r.valor = ahoraVirtual();
      r.oyentes.forEach((o) => o());
    });
  },
}));

export function ahoraVirtual(): number {
  const { ancla, t0, velocidad, pausado } = useRelojStore.getState();
  if (ancla == null) return Date.now();
  return pausado ? ancla : ancla + (performance.now() - t0) * velocidad;
}

let sondeo: ReturnType<typeof setInterval> | null = null;
let usuarios = 0;

async function traer() {
  try {
    const r = await fetch("/api/sim/estado", { cache: "no-store" });
    if (r.ok) useRelojStore.getState().sincronizar(await r.json());
    else if (r.status === 404 && sondeo) clearInterval(sondeo); // fuera de la demo no hay reloj virtual: vale la hora real
  } catch {}
}

function engancharSondeo() {
  usuarios++;
  if (!sondeo) {
    traer();
    sondeo = setInterval(traer, 4000);
  }
  return () => {
    if (--usuarios === 0 && sondeo) {
      clearInterval(sondeo);
      sondeo = null;
    }
  };
}

// Un solo temporizador por cadencia, compartido por todos los componentes que la usan.
const relojes = new Map<number, { valor: number; oyentes: Set<() => void>; id: ReturnType<typeof setInterval> | null }>();

function entrada(cada: number) {
  let r = relojes.get(cada);
  if (!r) {
    r = { valor: ahoraVirtual(), oyentes: new Set(), id: null };
    relojes.set(cada, r);
  }
  return r;
}

function suscribir(cada: number, oyente: () => void) {
  const r = entrada(cada);
  r.oyentes.add(oyente);
  if (!r.id) {
    const rr = r;
    rr.id = setInterval(() => {
      rr.valor = ahoraVirtual();
      rr.oyentes.forEach((o) => o());
    }, cada);
  }
  const soltar = engancharSondeo();
  return () => {
    r.oyentes.delete(oyente);
    if (r.oyentes.size === 0 && r.id) {
      clearInterval(r.id);
      r.id = null;
    }
    soltar();
  };
}

/** Hora virtual (ms) que se actualiza cada `cadaMs`. Comparte un único sondeo a /api/sim/estado. */
export function useAhora(cadaMs = 1000): number {
  return useSyncExternalStore(
    (cb) => suscribir(cadaMs, cb),
    () => entrada(cadaMs).valor,
    () => 0,
  );
}

/** Mantiene el reloj sincronizado sin re-renderizar (útil en layouts). */
export function useSincronizarReloj() {
  useEffect(() => engancharSondeo(), []);
}

export const refrescarReloj = traer;

/** Fija la hora virtual (ms) y detiene la sincronización con la API. */
export function fijarReloj(ms: number) {
  useRelojStore.setState({ ancla: ms, t0: performance.now(), velocidad: 1, pausado: true, fijo: true });
  relojes.forEach((r) => {
    r.valor = ms;
    r.oyentes.forEach((o) => o());
  });
}
