"use client";
// Estado en vivo de una organización: snapshot inicial + mensajes del WebSocket (spec 13.3).
import { create } from "zustand";
import type { Alerta, EventoApi, MensajeWs, Notificacion, Org, Persona, Plano, Rol, Umbrales } from "./tipos";

export type Conexion = "conectando" | "en_vivo" | "reconectando" | "sin_acceso";

interface EstadoVivo {
  slug: string | null;
  org: Org | null;
  rol: Rol | null;
  plano: Plano | null;
  personas: Record<string, Persona>;
  orden: string[];
  alertas: Record<string, Alerta>;
  umbrales: Umbrales | null;
  ahoraServidor: string | null;
  conexion: Conexion;
  error: string | null;
  /** Desde cuándo (hora real) no llega nada: mientras dure, lo que se ve puede estar atrasado. */
  sinConexionDesde: number | null;
  /** Últimos eventos por persona (para la línea de tiempo en vivo). */
  eventos: Record<string, EventoApi[]>;
  notificaciones: Notificacion[];
  /** Se incrementa con cada mensaje: las vistas REST lo usan para refrescar. */
  pulso: number;
  /** Se incrementa solo con cambios de fondo (traslados, permisos, reinicio), no con cada lectura del reloj. */
  cambios: number;
  usuarioId: string | null;
  aplicar: (m: MensajeWs) => void;
  setConexion: (c: Conexion, error?: string | null) => void;
  /** Cambió la sesión: no queda nada de la persona anterior. */
  vaciar: () => void;
  reiniciar: (slug: string, usuarioId: string | null) => void;
}

const ORDEN_ESTADO = { critica: 0, atencion: 1, sin_datos: 2, ok: 3, sin_monitoreo: 4 } as const;

function ordenar(personas: Record<string, Persona>) {
  return Object.values(personas)
    .sort(
      (a, b) =>
        (a.habitacion ?? "~").localeCompare(b.habitacion ?? "~", "es", { numeric: true }) ||
        (a.cama ?? "").localeCompare(b.cama ?? "") ||
        a.apellidos.localeCompare(b.apellidos, "es"),
    )
    .map((p) => p.id);
}

const VACIO = {
  org: null,
  rol: null,
  plano: null,
  personas: {},
  orden: [],
  alertas: {},
  eventos: {},
  notificaciones: [],
  conexion: "conectando",
  sinConexionDesde: null,
} satisfies Partial<EstadoVivo>;

export const useVivo = create<EstadoVivo>((set, get) => ({
  slug: null,
  org: null,
  rol: null,
  plano: null,
  personas: {},
  orden: [],
  alertas: {},
  umbrales: null,
  ahoraServidor: null,
  conexion: "conectando",
  error: null,
  sinConexionDesde: null,
  eventos: {},
  notificaciones: [],
  pulso: 0,
  cambios: 0,
  usuarioId: null,
  setConexion: (conexion, error = null) =>
    set((s) => ({ conexion, error, sinConexionDesde: conexion === "reconectando" ? (s.sinConexionDesde ?? Date.now()) : null })),
  vaciar: () => set({ slug: null, usuarioId: null, ...VACIO }),
  reiniciar: (slug, usuarioId) => {
    if (get().slug === slug && get().usuarioId === usuarioId) return;
    set({ slug, usuarioId, ...VACIO });
  },
  aplicar: (m) => {
    const s = get();
    switch (m.t) {
      case "snapshot": {
        const personas = Object.fromEntries(m.personas.map((p) => [p.id, p]));
        set({
          org: m.org,
          rol: m.rol,
          plano: m.plano,
          personas,
          orden: ordenar(personas),
          alertas: Object.fromEntries(m.alertas_abiertas.map((a) => [a.id, a])),
          umbrales: m.umbrales,
          ahoraServidor: m.ahora,
          conexion: "en_vivo",
          error: null,
          sinConexionDesde: null,
          pulso: s.pulso + 1,
        });
        return;
      }
      case "persona_estado": {
        if (!m.persona) return;
        const antes = s.personas[m.persona_id];
        const cambioDeLugar = !antes || antes.habitacion !== m.persona.habitacion || antes.cama !== m.persona.cama;
        const personas = { ...s.personas, [m.persona_id]: m.persona };
        set({ personas, orden: cambioDeLugar ? ordenar(personas) : s.orden, pulso: s.pulso + 1 });
        return;
      }
      case "alerta": {
        const alertas = { ...s.alertas };
        if (m.alerta.estado === "resuelta") delete alertas[m.alerta.id];
        else alertas[m.alerta.id] = m.alerta;
        set({ alertas, pulso: s.pulso + 1 });
        return;
      }
      case "evento": {
        const ev = m.evento as unknown as EventoApi;
        const lista = [ev, ...(s.eventos[m.persona_id] ?? [])].slice(0, 60);
        set({ eventos: { ...s.eventos, [m.persona_id]: lista } });
        return;
      }
      case "notificacion": {
        if (s.usuarioId && m.usuario_id !== s.usuarioId) return;
        set({ notificaciones: [m.notificacion, ...s.notificaciones].slice(0, 30), pulso: s.pulso + 1 });
        return;
      }
      case "plano":
        set({ plano: m.plano, pulso: s.pulso + 1 });
        return;
      default:
        // recargar / reset / traslado / escenario → el socket pide un snapshot nuevo.
        set({ pulso: s.pulso + 1, cambios: s.cambios + 1 });
    }
  },
}));

export const ordenEstado = (e: keyof typeof ORDEN_ESTADO) => ORDEN_ESTADO[e];

/** Alertas activas ordenadas: abiertas antes que reconocidas, luego severidad y antigüedad. */
export function alertasOrdenadas(alertas: Record<string, Alerta>): Alerta[] {
  const sev = { critica: 0, atencion: 1, info: 2 } as const;
  return Object.values(alertas).sort(
    (a, b) =>
      Number(a.estado !== "abierta") - Number(b.estado !== "abierta") ||
      sev[a.severidad] - sev[b.severidad] ||
      a.abierta_en.localeCompare(b.abierta_en),
  );
}

/** La alerta que manda para una persona: la primera de su cola. */
export const alertaPrincipal = (alertas: Record<string, Alerta>, personaId: string): Alerta | null =>
  alertasOrdenadas(alertas).find((a) => a.persona_id === personaId) ?? null;
