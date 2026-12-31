"use client";
import { create } from "zustand";
import { api, cuandoVenza, CLAVE_SESION, ErrorApi, haySesion, marcarSesion } from "./api";
import type { Yo } from "./tipos";
import { useVivo } from "./vivo";

interface Sesion {
  yo: Yo | null;
  cargando: boolean;
  /** No se pudo saber quién es (sin red o API caída). La sesión sigue guardada: se puede reintentar. */
  error: string | null;
  /** La sesión terminó sola (no porque la persona saliera): la entrada lo explica y ofrece volver a donde estaba. */
  vencida: boolean;
  cargar: () => Promise<Yo | null>;
  /** Vuelve a pedir quién soy (tras cambiar un vínculo o un plan). Si falla, queda lo que había; si la sesión venció, se cierra. */
  recargar: () => Promise<void>;
  entrar: (email: string, password?: string) => Promise<Yo>;
  salir: () => void;
  vencer: () => void;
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
  vencida: false,
  cargar: async () => {
    if (get().yo) return get().yo;
    if (!haySesion()) {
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
      get().vencer();
      return null;
    }
  },
  recargar: async () => {
    if (!haySesion()) return;
    try {
      set({ yo: await api<Yo>("me") });
    } catch (e) {
      if (e instanceof ErrorApi && e.status === 401) get().vencer();
    }
  },
  entrar: async (email, password = "vesta1234") => {
    const { usuario: yo } = await api<{ usuario: Yo }>("auth/demo-login", { method: "POST", json: { email, password } });
    marcarSesion(true);
    olvidar();
    set({ yo, cargando: false, error: null, vencida: false });
    return yo;
  },
  salir: () => {
    // La cookie la borra la API, que además invalida la sesión. Si no hay red, la pantalla igual queda limpia.
    void api("auth/salir", { method: "POST" }).catch(() => {});
    marcarSesion(false);
    set({ yo: null, error: null, vencida: false });
    olvidar();
  },
  vencer: () => {
    marcarSesion(false);
    set({ yo: null, cargando: false, error: null, vencida: true });
    olvidar();
  },
}));

cuandoVenza(() => {
  if (useSesion.getState().yo) useSesion.getState().vencer();
});

/** Entrar o salir en una pestaña vale para todas: nadie queda mirando datos con una sesión que ya no es la suya. */
export function escucharOtrasPestanas() {
  const cambio = (e: StorageEvent) => {
    if (e.key === CLAVE_SESION && useSesion.getState().yo) window.location.reload();
  };
  window.addEventListener("storage", cambio);
  return () => window.removeEventListener("storage", cambio);
}
