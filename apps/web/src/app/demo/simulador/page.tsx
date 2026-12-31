"use client";
import { ExternalLink, Pause, Play, RotateCcw, Square, Terminal, Timer } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, urlWs, WS_RENOVAR } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { cn } from "@/lib/cn";
import { FUENTE, fecha, hora, num } from "@/lib/formato";
import { refrescarReloj } from "@/lib/reloj";
import type { Escenario, EstadoSim, Fuente } from "@/lib/tipos";
import { Logotipo } from "@/components/marca/marca";
import { TemaBoton } from "@/components/shell/tema-boton";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Dialog, DialogContent } from "@/components/ui/dialog";

interface ItemCrudo {
  fuente: Fuente;
  recibido_en: string;
  payload: unknown;
  resultado: { recibidos?: number; aceptados?: number; duplicados?: number; rechazados_consentimiento?: number; dispositivo_desconocido?: number; descartados?: number; alertas?: string[] };
  latencia_s: number | null;
}

/** Usuario demo y vista que conviene abrir para mirar cada escenario. */
const VISTA: Record<string, { como: string; nombre: string; ir: string }> = {
  "los-aromos": { como: "paula@losaromos.demo", nombre: "Paula (dirección)", ir: "/eleam/los-aromos/turno" },
  "santa-clara": { como: "marcelo@santaclara.demo", nombre: "Marcelo (dirección)", ir: "/eleam/santa-clara/turno" },
  "fam-gonzalez": { como: "carolina@familia.demo", nombre: "Carolina", ir: "/familia/fam-gonzalez/hoy" },
  "fam-perez": { como: "felipe@familia.demo", nombre: "Felipe", ir: "/familia/fam-perez/hoy" },
  "fam-munoz": { como: "patricia@familia.demo", nombre: "Patricia", ir: "/familia/fam-munoz/hoy" },
  "fam-araya": { como: "rodrigo@familia.demo", nombre: "Rodrigo", ir: "/familia/fam-araya/hoy" },
};
const EXTRA: Record<string, { como: string; nombre: string; ir: string }[]> = {
  S02: [{ como: "claudia@familia.demo", nombre: "Claudia (familia vinculada)", ir: "/familia/los-aromos/hoy" }],
  S06: [{ como: "paula@losaromos.demo", nombre: "Paula · consentimientos", ir: "/eleam/los-aromos/registro?ver=consentimientos" }],
  S10: [{ como: "paula@losaromos.demo", nombre: "Paula · traslados", ir: "/eleam/los-aromos/registro?ver=traslados" }],
};
const VELOCIDADES = [1, 10, 60, 360] as const;
const enlace = (v: { como: string; ir: string }) => `/entrar?como=${encodeURIComponent(v.como)}&ir=${encodeURIComponent(v.ir)}`;
const duracion = (s: number) => (s >= 3600 ? `${num(s / 3600, 1)} h` : `${Math.round(s / 60)} min`);

export default function Simulador() {
  const [estado, setEstado] = useState<EstadoSim | null>(null);
  const [log, setLog] = useState<ItemCrudo[]>([]);
  const [filtro, setFiltro] = useState<"todas" | Fuente>("todas");
  const [congelado, setCongelado] = useState(false);
  const [conectado, setConectado] = useState(false);
  const [reset, setReset] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const congeladoRef = useRef(false);
  useEffect(() => {
    congeladoRef.current = congelado;
  }, [congelado]);
  const { data: escenarios = [] } = useQuery({ queryKey: ["escenarios"], queryFn: () => api<Escenario[]>("sim/escenarios"), staleTime: Infinity });

  useEffect(() => {
    let ws: WebSocket | null = null;
    let intento = 0;
    let vivo = true;
    let timer: ReturnType<typeof setTimeout>;
    const abrir = () => {
      ws = new WebSocket(urlWs("/ws/demo"));
      ws.onopen = () => {
        intento = 0;
        setConectado(true);
      };
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.t === "estado") {
          const { log: inicial, ...resto } = m;
          delete resto.t;
          setEstado(resto as EstadoSim);
          if (inicial) setLog((inicial as ItemCrudo[]).slice().reverse());
        } else if (m.t === "crudo" && !congeladoRef.current) {
          const item = { ...m };
          delete item.t;
          setLog((l) => [item as ItemCrudo, ...l].slice(0, 150));
        }
      };
      ws.onclose = (e) => {
        if (vivo && e.code === WS_RENOVAR) return abrir();
        setConectado(false);
        if (vivo) timer = setTimeout(abrir, Math.min(8000, 500 * 2 ** intento++));
      };
    };
    abrir();
    return () => {
      vivo = false;
      clearTimeout(timer);
      ws?.close();
    };
  }, []);

  const accion = async (clave: string, ruta: string, json?: unknown, texto?: string) => {
    setOcupado(clave);
    try {
      const e = await api<EstadoSim>(ruta, { method: "POST", json });
      if (e && "ahora" in e) setEstado(e);
      refrescarReloj();
      if (texto) avisar(texto);
    } catch (err) {
      avisar((err as Error).message, "error");
    } finally {
      setOcupado(null);
    }
  };

  const activo = estado?.escenario_activo && estado.escenario_activo.restante_s > 0 ? estado.escenario_activo : null;
  const esc = activo ? escenarios.find((e) => e.id === activo.id) : null;
  const visibles = useMemo(() => (filtro === "todas" ? log : log.filter((l) => l.fuente === filtro)), [log, filtro]);
  const fuentes = useMemo(() => [...new Set(log.map((l) => l.fuente))], [log]);

  return (
    <div className="min-h-dvh bg-surface">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-4 px-4 max-sm:gap-2 sm:px-6">
          <Link href="/" aria-label="Vesta Care, inicio" className="inline-flex min-h-11 items-center">
            <Logotipo className="max-sm:[&>span]:hidden" />
          </Link>
          <span className="flex items-center gap-2 rounded-md bg-surface-2 px-2.5 py-1 font-mono text-caption text-muted">
            <Terminal aria-hidden className="size-3.5" /> simulador
          </span>
          <span className={cn("ml-auto flex items-center gap-2 text-small", conectado ? "text-ok" : "text-muted")} role="status">
            <span aria-hidden className={cn("size-2 rounded-full", conectado ? "animate-respira bg-ok-dot" : "bg-border-strong")} />
            <span className="whitespace-nowrap">
              {conectado ? "Conectado" : "Conectando…"}
              {conectado && <span className="max-sm:sr-only"> a la API</span>}
            </span>
          </span>
          <TemaBoton />
        </div>
      </header>

      <main id="contenido" className="mx-auto grid grid-cols-1 max-w-[1400px] gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_460px]">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="reloj-t" className="vidrio flex flex-wrap items-center gap-6 rounded-xl border border-border bg-bg p-5 shadow-1">
            <div className="min-w-[200px]">
              <h1 id="reloj-t" className="flex items-center gap-2 text-small text-muted">
                <Timer aria-hidden className="size-4" /> Hora virtual · America/Santiago
              </h1>
              <p className="tnum font-mono text-display font-semibold leading-none" aria-live="off">
                {estado ? hora(estado.ahora) : "--:--"}
              </p>
              <p className="mt-1 text-small text-muted">
                {estado ? fecha(estado.ahora) : ""} · {estado?.pausado ? "en pausa" : `x${estado?.velocidad ?? 1}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                etiqueta="Velocidad del reloj"
                valor={String(estado?.velocidad ?? 1)}
                onChange={(v) => accion("vel", "sim/velocidad", { x: Number(v) }, `Reloj a x${v}.`)}
                opciones={VELOCIDADES.map((v) => ({ valor: String(v), texto: `x${v}` }))}
              />
              <Button
                variant="secondary"
                loading={ocupado === "pausa"}
                onClick={() => accion("pausa", "sim/pausar", { pausado: !estado?.pausado })}
                aria-pressed={!!estado?.pausado}
              >
                {estado?.pausado ? <Play aria-hidden /> : <Pause aria-hidden />}
                {estado?.pausado ? "Reanudar" : "Pausar"}
              </Button>
              <Button variant="danger-soft" onClick={() => setReset(true)}>
                <RotateCcw aria-hidden /> Reiniciar demo
              </Button>
            </div>
          </section>

          {activo && (
            <section aria-live="polite" className="animate-entra rounded-xl border border-accent-300 bg-accent-50 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-md bg-accent-500 px-2 py-0.5 font-mono text-caption font-semibold text-on-accent">{activo.id}</span>
                <h2 className="text-h3 font-semibold">{activo.nombre}</h2>
                <Button size="sm" variant="ghost" className="ml-auto" loading={ocupado === "detener"} onClick={() => accion("detener", "sim/escenarios/detener", undefined, "Escenario detenido.")}>
                  <Square aria-hidden /> Detener
                </Button>
              </div>
              {esc && esc.duracion_s > 0 && (
                <div className="mt-3">
                  <div className="h-2 overflow-hidden rounded-full bg-bg" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(100 * (1 - activo.restante_s / esc.duracion_s))} aria-label="Avance del escenario">
                    <div className="h-full rounded-full bg-accent-500 transition-[width] duration-700 ease-vesta" style={{ width: `${Math.max(2, 100 * (1 - activo.restante_s / esc.duracion_s))}%` }} />
                  </div>
                  <p className="tnum mt-1.5 text-caption text-muted">
                    Quedan {duracion(activo.restante_s)} virtuales{esc.n_pasos ? ` · paso ${Math.max(0, activo.paso + 1)} de ${esc.n_pasos}` : ""}
                  </p>
                </div>
              )}
              {esc && <p className="mt-2 text-small"><span className="font-medium">Criterio:</span> {esc.criterio}</p>}
            </section>
          )}

          <section aria-labelledby="esc-t">
            <h2 id="esc-t" className="mb-3 text-h3 font-semibold">
              Escenarios
            </h2>
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {escenarios.map((e) => {
                const slug = e.org.replace(/^org-/, "");
                const vistas = [VISTA[slug], ...(EXTRA[e.id] ?? [])].filter(Boolean);
                const corriendo = activo?.id === e.id;
                return (
                  <li key={e.id} className={cn("vidrio flex flex-col gap-3 rounded-xl border bg-bg p-4 shadow-1", corriendo ? "border-accent-300" : "border-border")}>
                    <div className="flex items-start gap-3">
                      <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-caption font-semibold text-accent-700">{e.id}</span>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-body font-semibold">{e.nombre}</h3>
                        <p className="text-caption text-muted">
                          {e.modo} · x{e.velocidad} · {duracion(e.duracion_s)} virtuales
                        </p>
                      </div>
                    </div>
                    <p className="text-small text-muted">{e.descripcion}</p>
                    <p className="rounded-md bg-surface px-3 py-2 text-small">
                      <span className="font-medium">Debería pasar:</span> {e.criterio}
                    </p>
                    {e.instrucciones.length > 0 && (
                      <ol className="list-decimal pl-5 text-small text-muted">
                        {e.instrucciones.map((i) => (
                          <li key={i}>{i}</li>
                        ))}
                      </ol>
                    )}
                    <div className="mt-auto flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="secondary" loading={ocupado === e.id} disabled={corriendo} onClick={() => accion(e.id, `sim/escenarios/${e.id}/iniciar`, undefined, `${e.id} iniciado. Ábrelo en otra pestaña para mirarlo.`)}>
                        <Play aria-hidden /> {corriendo ? "En curso" : "Iniciar"}
                      </Button>
                      {vistas.map((v) => (
                        <a key={v.ir + v.como} href={enlace(v)} target="_blank" rel="noopener" className="inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-small font-medium text-accent-700 hover:bg-accent-50 max-sm:h-11">
                          {v.nombre} <ExternalLink aria-hidden className="size-3.5" />
                        </a>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-6 xl:sticky xl:top-22 xl:max-h-[calc(100dvh-6rem)]">
          <section aria-labelledby="lat-t" className="vidrio rounded-xl border border-border bg-bg p-4 shadow-1">
            <h2 id="lat-t" className="mb-1 text-h3 font-semibold">
              Latencia por fuente
            </h2>
            <p className="mb-3 text-caption text-muted">Desde que el reloj midió hasta que Vesta lo guardó (últimos 200 datos).</p>
            <table className="tnum w-full text-small">
              <thead className="text-left text-caption text-muted">
                <tr>
                  <th className="py-1.5 font-medium">Fuente</th>
                  <th className="py-1.5 text-right font-medium">p50</th>
                  <th className="py-1.5 text-right font-medium">p95</th>
                  <th className="py-1.5 text-right font-medium">máx</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(estado?.latencias ?? {}).map(([f, l]) => (
                  <tr key={f} className="border-t border-border">
                    <td className="py-1.5">{FUENTE[f as Fuente]?.nombre ?? f}</td>
                    <td className="py-1.5 text-right">{seg(l.p50_s)}</td>
                    <td className="py-1.5 text-right">{seg(l.p95_s)}</td>
                    <td className="py-1.5 text-right text-muted">{seg(l.max_s)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section aria-labelledby="log-t" className="flex min-h-[420px] flex-1 flex-col overflow-hidden rounded-xl border border-border bg-[var(--terminal)] text-white shadow-2">
            <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-3">
              <h2 id="log-t" className="mr-auto font-mono text-small font-semibold">
                payloads crudos
              </h2>
              {(["todas", ...fuentes] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFiltro(f as typeof filtro)}
                  aria-pressed={filtro === f}
                  className={cn("rounded px-2 py-0.5 font-mono text-caption focus-visible:shadow-focus focus-visible:outline-none max-sm:min-h-11 max-sm:min-w-11", filtro === f ? "bg-white/20 text-white" : "text-white/60 hover:text-white")}
                >
                  {f}
                </button>
              ))}
              <button onClick={() => setCongelado((c) => !c)} aria-pressed={congelado} className="rounded px-2 py-0.5 font-mono text-caption text-white/60 hover:text-white focus-visible:shadow-focus focus-visible:outline-none max-sm:min-h-11">
                {congelado ? "▶ seguir" : "❚❚ congelar"}
              </button>
            </div>
            <ol className="flex-1 overflow-auto px-4 py-2 font-mono text-[12px] leading-5" aria-label="Últimos payloads recibidos">
              {visibles.map((l, i) => {
                const r = l.resultado ?? {};
                const rech = (r.rechazados_consentimiento ?? 0) + (r.dispositivo_desconocido ?? 0) + (r.descartados ?? 0);
                return (
                  <li key={l.recibido_en + i} className="border-b border-white/5 py-1.5">
                    <span className="text-white/50">{hora(l.recibido_en)}</span> <span className="text-[var(--accent-300)]">{l.fuente}</span>{" "}
                    <span className={rech ? "text-[var(--warn-dot)]" : "text-[var(--ok-dot)]"}>
                      {rech ? `✕ ${rech} rechazado${rech > 1 ? "s" : ""}${r.rechazados_consentimiento ? " (consentimiento)" : ""}` : `✓ ${r.aceptados ?? 0}/${r.recibidos ?? 0}`}
                    </span>
                    {l.latencia_s != null && <span className="text-white/50"> · {seg(l.latencia_s)}</span>}
                    {r.alertas?.length ? <span className="text-[var(--crit-dot)]"> · {r.alertas.join(", ")}</span> : null}
                    <pre className="mt-0.5 truncate text-white/75">{typeof l.payload === "string" ? l.payload : JSON.stringify(l.payload)}</pre>
                  </li>
                );
              })}
              {visibles.length === 0 && <li className="py-6 text-center text-white/50">Esperando datos del simulador…</li>}
            </ol>
          </section>
        </aside>
      </main>

      <Dialog open={reset} onOpenChange={setReset}>
        <DialogContent titulo="¿Reiniciar la demo?" descripcion="Vuelve a sembrar residentes, familias, alertas e historial.">
          <p className="text-body text-muted">Se pierden los cambios hechos en esta sesión (planos, consentimientos, traslados). Las pestañas abiertas se recargan solas.</p>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setReset(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger-soft"
              loading={ocupado === "reset"}
              onClick={async () => {
                await accion("reset", "sim/reset", undefined, "Demo reiniciada.");
                setReset(false);
                setLog([]);
              }}
            >
              Sí, reiniciar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function seg(s: number) {
  if (s >= 120) return `${Math.round(s / 60)} min`;
  return `${num(s, 1)} s`;
}
