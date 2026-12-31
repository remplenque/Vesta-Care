"use client";
import { create } from "zustand";

export interface Aviso {
  id: number;
  texto: string;
  tono?: "ok" | "error" | "info";
}

interface Avisos {
  lista: Aviso[];
  avisar: (texto: string, tono?: Aviso["tono"]) => void;
  quitar: (id: number) => void;
}

let n = 0;
export const useAvisos = create<Avisos>((set) => ({
  lista: [],
  avisar: (texto, tono = "ok") => {
    const id = ++n;
    // El mismo aviso repetido (varios intentos sin red) se muestra una vez, con su tiempo renovado.
    set((s) => ({ lista: [...s.lista.filter((a) => a.texto !== texto).slice(-2), { id, texto, tono }] }));
  },
  quitar: (id) => set((s) => ({ lista: s.lista.filter((a) => a.id !== id) })),
}));

export const avisar = (texto: string, tono?: Aviso["tono"]) => useAvisos.getState().avisar(texto, tono);
