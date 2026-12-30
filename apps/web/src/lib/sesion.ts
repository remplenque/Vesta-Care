"use client";
import { create } from "zustand";
import { api, guardarToken, token } from "./api";
import type { Yo } from "./tipos";
import { useVivo } from "./vivo";

interface Sesion {
  yo: Yo | null;
  cargando: boolean;
  cargar: () => Promise<Yo | null>;
  entrar: (email: string, password?: string) => Promise<Yo>;
  salir: () => void;
}

let vaciarConsultas = () => {};
/** `Providers` registra aquí cómo vaciar la caché de consultas (el QueryClient vive en React). */
export const alCambiarSesion = (f: () => void) => {
  vaciarConsultas = f;
};
/** En un computador compartido, quien entra no puede ver ni un instante lo que vio la persona anterior. */
const olvidar = () => {
  vaciarConsultas();
  useVivo.getState().vaciar();
};

export const useSesion = create<Sesion>((set, get) => ({
  yo: null,
  cargando: true,
  cargar: async () => {
    if (get().yo) return get().yo;
    if (!token()) {
      set({ cargando: false });
      return null;
    }
    try {
      const yo = await api<Yo>("me");
      set({ yo, cargando: false });
      return yo;
    } catch {
      guardarToken(null);
      olvidar();
      set({ yo: null, cargando: false });
      return null;
    }
  },
  entrar: async (email, password = "vesta1234") => {
    const r = await api<{ token: string }>("auth/demo-login", { method: "POST", json: { email, password } });
    guardarToken(r.token);
    olvidar();
    const yo = await api<Yo>("me");
    set({ yo, cargando: false });
    return yo;
  },
  salir: () => {
    guardarToken(null);
    set({ yo: null });
    olvidar();
  },
}));
