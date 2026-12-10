"use client";
// Tema claro / oscuro. La fuente de verdad es el atributo data-tema de <html>, que el script de app/layout.tsx pone
// antes del primer cuadro. La preferencia ("sistema" si no hay) vive en localStorage.
import { useSyncExternalStore } from "react";
import { CLARO_SISTEMA, CLAVE_TEMA as CLAVE } from "./tema-script";

export type Tema = "claro" | "oscuro";
export type PreferenciaTema = Tema | "sistema";

const oyentes = new Set<() => void>();
let observador: MutationObserver | null = null;
let consulta: MediaQueryList | null = null;

function preferencia(): PreferenciaTema {
  try {
    const p = localStorage.getItem(CLAVE);
    return p === "claro" || p === "oscuro" ? p : "sistema";
  } catch {
    return "sistema";
  }
}

const temaSistema = (): Tema => (window.matchMedia(CLARO_SISTEMA).matches ? "claro" : "oscuro");

function aplicar() {
  const p = preferencia();
  document.documentElement.dataset.tema = p === "sistema" ? temaSistema() : p;
}

function avisar() {
  oyentes.forEach((f) => f());
}

function suscribir(f: () => void) {
  oyentes.add(f);
  if (!observador) {
    observador = new MutationObserver(avisar);
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });
    consulta = window.matchMedia(CLARO_SISTEMA);
    consulta.addEventListener("change", aplicar);
    window.addEventListener("storage", aplicar);
  }
  return () => {
    oyentes.delete(f);
    if (!oyentes.size && observador) {
      observador.disconnect();
      observador = null;
      consulta?.removeEventListener("change", aplicar);
      window.removeEventListener("storage", aplicar);
    }
  };
}

/** Tema efectivo (el que se está pintando). En el servidor, "oscuro". */
export function useTema(): Tema {
  return useSyncExternalStore(
    suscribir,
    () => (document.documentElement.dataset.tema === "claro" ? "claro" : "oscuro"),
    () => "oscuro",
  );
}

/** Preferencia guardada: claro, oscuro o la del sistema. */
export function usePreferenciaTema(): PreferenciaTema {
  return useSyncExternalStore(suscribir, preferencia, () => "sistema");
}

/** Cambia el tema con un fundido corto (View Transitions) salvo con prefers-reduced-motion. */
export function elegirTema(p: PreferenciaTema) {
  try {
    if (p === "sistema") localStorage.removeItem(CLAVE);
    else localStorage.setItem(CLAVE, p);
  } catch {
    /* sin almacenamiento: vale solo para esta pestaña */
  }
  const cambiar = () => {
    document.documentElement.dataset.tema = p === "sistema" ? temaSistema() : p;
    avisar();
  };
  const doc = document as Document & { startViewTransition?: (f: () => void) => unknown };
  if (doc.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) doc.startViewTransition(cambiar);
  else cambiar();
}
