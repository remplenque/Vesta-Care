"use client";
import { Activity, BatteryLow, Bell, Droplet, Footprints, HeartPulse, LogIn, LogOut, MapPin, Moon, Radio, TriangleAlert, Watch } from "lucide-react";
import { useMemo } from "react";
import { useEventos } from "@/lib/consultas";
import { FUENTE, dia, duracionSueno, fechaHora, hace, hora, enZona, num, type Lugar } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import type { EventoApi } from "@/lib/tipos";
import { useVivo } from "@/lib/vivo";

function describir(e: EventoApi, zonas?: Lugar[]) {
  const s = e.subtipo;
  switch (s) {
    case "fc":
      return { icono: HeartPulse, texto: `Pulso ${num(e.valor)} bpm` };
    case "spo2":
      return { icono: Droplet, texto: `Oxígeno ${num(e.valor, 1)} %` };
    case "pasos":
      return { icono: Footprints, texto: `${num(e.valor)} pasos` };
    case "sueno":
    case "sueno_min":
      return { icono: Moon, texto: `Durmió ${duracionSueno(e.valor)}` };
    case "sos":
      return { icono: Bell, texto: "Presionó el botón SOS", fuerte: true };
    case "caida":
      return { icono: TriangleAlert, texto: "Posible caída detectada", fuerte: true };
    case "bateria":
      return { icono: BatteryLow, texto: `Batería ${num(e.valor)} %` };
    case "heartbeat":
      return { icono: Radio, texto: "Señal del reloj" };
    case "en_muneca":
      return { icono: Watch, texto: "Se puso el reloj" };
    case "fuera_muneca":
      return { icono: Watch, texto: "Se sacó el reloj" };
    case "entra_geocerca":
      return { icono: LogIn, texto: "Volvió (entró a la zona segura)" };
    case "sale_geocerca":
      return { icono: LogOut, texto: "Salió de la zona segura", fuerte: true };
    case "zona":
    case "beacon":
    case "zona_beacon":
      return { icono: MapPin, texto: enZona(zonas, e.zona) ?? "En otra zona" };
    case "gps":
      return { icono: MapPin, texto: enZona(zonas, e.zona) ?? "Posición actualizada" };
    default:
      return { icono: Activity, texto: `${e.tipo} · ${s}` };
  }
}

/** Línea de tiempo: historial REST + eventos que llegan por el WebSocket. Agrupa latidos repetidos. */
export function Timeline({ personaId, zonas, limite = 30 }: { personaId: string; zonas?: Lugar[]; limite?: number }) {
  const ahora = useAhora(15000);
  const { data = [] } = useEventos(personaId, 80);
  const vivos = useVivo((s) => s.eventos[personaId]);
  const lista = useMemo(() => {
    const vistos = new Set<string>();
    const todos = [...(vivos ?? []), ...data]
      .filter((e) => {
        const k = e.id ?? `${e.ts}${e.subtipo}`;
        if (vistos.has(k)) return false;
        vistos.add(k);
        return true;
      })
      .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
    // Solo lo que cuenta una historia: sin latidos, GPS sin zona, pasos sueltos ni batería normal.
    // Lecturas seguidas del mismo tipo se agrupan en una fila ("6 lecturas").
    const utiles = todos.filter(
      (e) =>
        e.subtipo !== "heartbeat" &&
        e.subtipo !== "pasos" &&
        !(e.subtipo === "gps" && !e.zona) &&
        !(e.subtipo === "bateria" && (e.valor ?? 100) >= 20),
    );
    const grupos: (EventoApi & { n: number })[] = [];
    for (const e of utiles) {
      const u = grupos[grupos.length - 1];
      if (u && u.subtipo === e.subtipo && (e.subtipo === "fc" || e.subtipo === "spo2" || (e.zona && e.zona === u.zona))) u.n++;
      else grupos.push({ ...e, n: 1 });
    }
    return grupos.slice(0, limite);
  }, [vivos, data, limite]);

  const hoy = ahora ? dia(new Date(ahora).toISOString()) : "";
  if (!lista.length) return <p className="py-6 text-center text-small text-muted">Sin eventos recientes.</p>;
  return (
    <ol className="relative flex flex-col">
      {lista.map((e, i) => {
        const d = describir(e, zonas);
        const I = d.icono;
        return (
          <li key={e.id ?? `${e.ts}${i}`} className="relative flex gap-3 pb-3 last:pb-0">
            {i < lista.length - 1 && <span aria-hidden className="absolute bottom-0 left-[15px] top-8 w-px bg-border" />}
            <span className={`grid size-8 shrink-0 place-items-center rounded-full ${d.fuerte ? "bg-crit-bg text-crit" : "bg-surface text-accent-500"}`}>
              <I aria-hidden className="size-4 stroke-[1.75]" />
            </span>
            <div className="min-w-0 flex-1 pt-1">
              <p className={`text-small ${d.fuerte ? "font-semibold text-text" : "text-text"}`}>{d.texto}</p>
              <p className="tnum text-caption text-muted">
                {dia(e.ts) === hoy ? hora(e.ts) : fechaHora(e.ts)} · {hace(e.ts, ahora)}
                {e.n > 1 ? ` · ${e.n} lecturas` : ""} · {FUENTE[e.fuente]?.nombre ?? e.fuente}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
