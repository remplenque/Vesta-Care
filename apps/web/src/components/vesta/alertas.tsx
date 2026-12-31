"use client";
import { Check, ChevronRight, MapPin, Repeat2 } from "lucide-react";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { api } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { cn } from "@/lib/cn";
import { REGLA, hace, hora, nombreZona, type Lugar } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import type { Alerta, Severidad } from "@/lib/tipos";
import { alertasOrdenadas } from "@/lib/vivo";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/campo";
import { EmptyState } from "./empty-state";
import { PersonaAvatar } from "./persona-avatar";
import { SeveridadBadge, SEVERIDAD_ESTADO } from "./status-badge";

const BARRA: Record<Severidad, string> = { critica: "bg-crit-dot", atencion: "bg-warn-dot", info: "bg-accent-300" };

export async function reconocerAlerta(a: Alerta) {
  try {
    await api(`alertas/${a.id}/reconocer`, { method: "POST" });
    avisar(`Reconociste: ${REGLA[a.regla]?.corto ?? a.titulo} · ${a.persona_nombre}`);
  } catch (e) {
    avisar((e as Error).message, "error");
  }
}

/** Tarjeta de alerta: primero el hecho, luego la acción. */
export function AlertCard({
  alerta,
  zonas,
  seleccionada,
  onSeleccionar,
  onResolver,
  puedeGestionar = true,
  compacta,
}: {
  alerta: Alerta;
  zonas?: Lugar[];
  seleccionada?: boolean;
  onSeleccionar?: (a: Alerta) => void;
  onResolver?: (a: Alerta) => void;
  puedeGestionar?: boolean;
  compacta?: boolean;
}) {
  const ahora = useAhora(15000);
  const [ocupado, setOcupado] = useState(false);
  const reconocida = alerta.estado === "reconocida";
  const zona = nombreZona(zonas, alerta.zona ?? alerta.habitacion);
  const titulo = REGLA[alerta.regla]?.corto ?? alerta.titulo;
  return (
    <article
      data-alerta={alerta.id}
      aria-label={`${titulo}, ${alerta.persona_nombre}${zona ? `, ${zona}` : ""}`}
      className={cn(
        "vidrio group relative flex animate-entra gap-3 overflow-hidden rounded-lg border bg-bg py-3 pl-5 pr-3 transition-[box-shadow,border-color] duration-[var(--dur)] ease-vesta",
        seleccionada ? "border-accent-300 shadow-2" : "border-border shadow-1 hover:border-border-strong",
        alerta.severidad === "critica" && !reconocida && "border-crit/40 bg-crit-bg shadow-crit",
      )}
    >
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", BARRA[alerta.severidad], reconocida && "opacity-40")} />
      <PersonaAvatar
        iniciales={alerta.iniciales}
        estado={reconocida ? "sin_datos" : SEVERIDAD_ESTADO[alerta.severidad]}
        tamano="md"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <SeveridadBadge severidad={alerta.severidad} />
          {alerta.repeticiones > 1 && (
            <span className="inline-flex items-center gap-1 text-caption text-muted">
              <Repeat2 aria-hidden className="size-3.5" /> {alerta.repeticiones} veces
            </span>
          )}
          <span className="tnum ml-auto text-caption text-muted" title={hora(alerta.pide_atencion_desde ?? alerta.abierta_en)}>
            {hace(alerta.pide_atencion_desde ?? alerta.abierta_en, ahora)}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onSeleccionar?.(alerta)}
          className={cn(
            "mt-1 block w-full rounded text-left focus-visible:shadow-focus focus-visible:outline-none",
            onSeleccionar && "cursor-pointer",
          )}
        >
          <span className={cn("block text-body font-semibold", reconocida ? "text-muted" : "text-text")}>{titulo}</span>
          <span className="flex items-center gap-1.5 text-small text-muted">
            {alerta.persona_nombre}
            {zona && (
              <>
                <span aria-hidden>·</span>
                <MapPin aria-hidden className="size-3.5 stroke-[1.75]" />
                {zona}
              </>
            )}
            {onSeleccionar && <ChevronRight aria-hidden className="ml-auto size-4 text-subtle transition-transform group-hover:translate-x-0.5" />}
          </span>
        </button>
        {reconocida && (
          <p className="mt-1 flex items-center gap-1 text-caption text-muted">
            <Check aria-hidden className="size-3.5" /> Reconocida por {alerta.reconocida_por_nombre ?? "el equipo"} · {hace(alerta.reconocida_en, ahora)}
          </p>
        )}
        {alerta.escalada_en && !reconocida && alerta.severidad === "critica" && (
          <p className="mt-1 text-caption text-crit">Se avisó a la dirección: lleva más de 3 min sin respuesta.</p>
        )}
        {puedeGestionar && !compacta && (
          <div className="mt-2.5 flex gap-2">
            {!reconocida && (
              <Button
                size="sm"
                variant={alerta.severidad === "critica" ? "primary" : "secondary"}
                loading={ocupado}
                onClick={async () => {
                  setOcupado(true);
                  await reconocerAlerta(alerta);
                  setOcupado(false);
                }}
              >
                Reconocer
              </Button>
            )}
            <Button size="sm" variant={reconocida ? "primary" : "ghost"} onClick={() => onResolver?.(alerta)}>
              Resolver
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}

type Filtro = "todas" | Severidad;

/** Cola de alertas: contadores por severidad, filtro, navegación con flechas. */
export function AlertQueue({
  alertas,
  zonas,
  seleccionada,
  onSeleccionar,
  puedeGestionar,
  vacia,
  tituloOculto,
}: {
  alertas: Record<string, Alerta>;
  zonas?: Lugar[];
  seleccionada?: string | null;
  onSeleccionar?: (a: Alerta) => void;
  puedeGestionar?: boolean;
  vacia?: React.ReactNode;
  /** El título lo da otro control (p. ej. la pestaña del panel del turno): queda solo para lectores de pantalla. */
  tituloOculto?: boolean;
}) {
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [resolver, setResolver] = useState<Alerta | null>(null);
  const lista = useMemo(() => alertasOrdenadas(alertas), [alertas]);
  const cuenta = useMemo(() => {
    const c = { critica: 0, atencion: 0, info: 0 };
    lista.forEach((a) => c[a.severidad]++);
    return c;
  }, [lista]);
  // Resuelta la última del filtro, su botón desaparece: se vuelve a "Todas" para no dejar la lista en blanco.
  if (filtro !== "todas" && !cuenta[filtro]) setFiltro("todas");
  const visibles = filtro === "todas" ? lista : lista.filter((a) => a.severidad === filtro);
  const ref = useRef<HTMLUListElement>(null);

  const teclas = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const botones = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("article > div > button") ?? []);
    const i = botones.indexOf(document.activeElement as HTMLButtonElement);
    const sig = botones[Math.max(0, Math.min(botones.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
    if (sig) {
      e.preventDefault();
      sig.focus();
    }
  };

  const filtros: { valor: Filtro; texto: string; n: number }[] = [
    { valor: "todas", texto: "Todas", n: lista.length },
    { valor: "critica", texto: "Urgentes", n: cuenta.critica },
    { valor: "atencion", texto: "Atención", n: cuenta.atencion },
    { valor: "info", texto: "Avisos", n: cuenta.info },
  ];

  return (
    <section aria-labelledby="cola-titulo" className="flex min-h-0 flex-col">
      <div className={cn("flex items-center justify-between gap-2 pb-3", tituloOculto && "sr-only")}>
        <h2 id="cola-titulo" className="text-h3 font-semibold">
          Alertas
        </h2>
        <span className="tnum text-small text-muted" aria-live="polite">
          {lista.length === 0 ? "Ninguna abierta" : `${lista.length} activa${lista.length === 1 ? "" : "s"}`}
        </span>
      </div>
      {lista.length > 0 && (
        <div role="group" aria-label="Filtrar alertas por severidad" className="mb-3 flex flex-wrap gap-1.5">
          {filtros.filter((f) => f.valor === "todas" || f.n > 0).map((f) => (
            <button
              key={f.valor}
              type="button"
              aria-pressed={filtro === f.valor}
              onClick={() => setFiltro(f.valor)}
              disabled={f.n === 0 && f.valor !== "todas"}
              className={cn(
                "tnum inline-flex h-8 max-sm:h-11 items-center gap-1.5 rounded-full border px-3 text-caption font-medium transition-colors duration-[var(--dur-fast)] focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-40",
                filtro === f.valor ? "border-accent-300 bg-accent-50 text-accent-700" : "border-border bg-bg text-muted hover:text-text",
              )}
            >
              {f.valor === "critica" && <span aria-hidden className="size-1.5 rounded-full bg-crit-dot" />}
              {f.valor === "atencion" && <span aria-hidden className="size-1.5 rounded-full bg-warn-dot" />}
              {f.texto}
              <span className="text-subtle">{f.n}</span>
            </button>
          ))}
        </div>
      )}
      {lista.length === 0 ? (
        vacia ?? <EmptyState titulo="Todo en calma por ahora" />
      ) : (
        <ul ref={ref} onKeyDown={teclas} className="-mx-1 flex min-h-0 flex-col gap-2 overflow-y-auto px-1 pb-2" aria-label="Cola de alertas">
          {visibles.map((a) => (
            <li key={a.id}>
              <AlertCard
                alerta={a}
                zonas={zonas}
                seleccionada={seleccionada === a.id}
                onSeleccionar={onSeleccionar}
                onResolver={setResolver}
                puedeGestionar={puedeGestionar}
              />
            </li>
          ))}
        </ul>
      )}
      <ResolveDialog alerta={resolver} onClose={() => setResolver(null)} />
    </section>
  );
}

const TIPOS = [
  { valor: "atendida", texto: "Atendida", ayuda: "Alguien del equipo fue y se hizo cargo." },
  { valor: "falsa_alarma", texto: "Falsa alarma", ayuda: "Estaba bien; el reloj se equivocó o fue un golpe." },
  { valor: "derivada", texto: "Derivada", ayuda: "Se llamó a urgencias, al médico o a la familia." },
] as const;

/** Resolver exige tipo + una nota corta (spec 9.1). */
export function ResolveDialog({ alerta, onClose }: { alerta: Alerta | null; onClose: () => void }) {
  const [tipo, setTipo] = useState<(typeof TIPOS)[number]["valor"]>("atendida");
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const cerrar = () => {
    setNota("");
    setError(null);
    setTipo("atendida");
    onClose();
  };
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alerta) return;
    if (nota.trim().length < 3) {
      setError("Escribe una nota corta: qué pasó o qué se hizo.");
      return;
    }
    setOcupado(true);
    try {
      await api(`alertas/${alerta.id}/resolver`, { method: "POST", json: { tipo, nota: nota.trim() } });
      avisar(`Alerta resuelta · ${alerta.persona_nombre}`);
      cerrar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <Dialog open={!!alerta} onOpenChange={(o) => !o && cerrar()}>
      {alerta && (
        <DialogContent
          titulo="Resolver alerta"
          descripcion={`${REGLA[alerta.regla]?.corto ?? alerta.titulo} · ${alerta.persona_nombre}`}
        >
          <form onSubmit={enviar} className="flex flex-col gap-4">
            <fieldset>
              <legend className="mb-2 text-small font-medium">¿Cómo se resolvió?</legend>
              <div className="flex flex-col gap-2" role="radiogroup">
                {TIPOS.map((t) => (
                  <label
                    key={t.valor}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 transition-colors has-[:focus-visible]:shadow-focus",
                      tipo === t.valor ? "border-accent-300 bg-accent-50" : "border-border hover:bg-surface",
                    )}
                  >
                    <input
                      type="radio"
                      name="tipo"
                      value={t.valor}
                      checked={tipo === t.valor}
                      onChange={() => setTipo(t.valor)}
                      className="mt-1 size-4 accent-[var(--accent-600)]"
                    />
                    <span>
                      <span className="block text-body font-medium">{t.texto}</span>
                      <span className="block text-small text-muted">{t.ayuda}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="nota-resolver" className="text-small font-medium">
                Nota <span className="font-normal text-muted">(obligatoria)</span>
              </label>
              <Textarea
                id="nota-resolver"
                value={nota}
                onChange={(e) => {
                  setNota(e.target.value);
                  setError(null);
                }}
                placeholder="Ej.: estaba sentado en el suelo, sin golpes; se avisó a enfermería…"
                maxLength={500}
                aria-invalid={!!error}
                aria-describedby={error ? "nota-error" : undefined}
                // en teléfono no abrimos el teclado de golpe: tapa el diálogo
                autoFocus={typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches}
              />
              {error && (
                <p id="nota-error" role="alert" className="text-small text-crit">
                  {error}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={cerrar}>
                Cancelar
              </Button>
              <Button type="submit" loading={ocupado}>
                Resolver
              </Button>
            </div>
          </form>
        </DialogContent>
      )}
    </Dialog>
  );
}
