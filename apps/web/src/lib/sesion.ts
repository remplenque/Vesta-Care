"use client";
import { create } from "zustand";
import { api, ErrorApi, guardarToken, token } from "./api";
import type { Yo } from "./tipos";
import { useVivo } from "./vivo";

interface Sesion {
  yo: Yo | null;
  cargando: boolean;
  /** No se pudo saber quién es (sin red o API caída). La sesión sigue guardada: se puede reintentar. */
  error: string | null;
  cargar: () => Promise<Yo | null>;
  /** Vuelve a pedir quién soy (tras cambiar un vínculo o un plan). Si falla, queda lo que había; si la sesión venció, se cierra. */
  recargar: () => Promise<void>;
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
  error: null,
  cargar: async () => {
    if (get().yo) return get().yo;
    if (!token()) {
      set({ cargando: false, error: null });
      return null;
    }
    set({ cargando: true, error: null });
    try {
      const yo = await api<Yo>("me");
      set({ yo, cargando: false });
      return yo;
    } catch (e) {
      // Solo un 401 significa que la sesión ya no sirve. Una caída de red no puede dejar a nadie fuera.
      if (!(e instanceof ErrorApi) || e.status !== 401) {
        set({ cargando: false, error: (e as Error).message });
        return null;
      }
      guardarToken(null);
      olvidar();
      set({ yo: null, cargando: false, error: null });
      return null;
    }
  },
  recargar: async () => {
    if (!token()) return;
    try {
      set({ yo: await api<Yo>("me") });
    } catch (e) {
      if (e instanceof ErrorApi && e.status === 401) get().salir();
    }
  },
  entrar: async (email, password = "vesta1234") => {
    const r = await api<{ token: string }>("auth/demo-login", { method: "POST", json: { email, password } });
    guardarToken(r.token);
    olvidar();
    const yo = await api<Yo>("me");
    set({ yo, cargando: false, error: null });
    return yo;
  },
  salir: () => {
    guardarToken(null);
    set({ yo: null, error: null });
    olvidar();
  },
}));
