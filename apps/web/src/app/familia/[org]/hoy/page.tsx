"use client";
import { Lightbulb, Sparkles } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import { cn } from "@/lib/cn";
import { useInsights } from "@/lib/consultas";
import { REGLA, hace, horaLocalNum, primerNombre, saludo } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import { useSesion } from "@/lib/sesion";
import type { Persona } from "@/lib/tipos";
import { alertasOrdenadas, useVivo } from "@/lib/vivo";
import { AlertaUrgente, HeroPersona, PersonaBloqueada } from "@/components/familia/persona-familia";
import { SeveridadBadge } from "@/components/vesta/status-badge";
import { EmptyState } from "@/components/vesta/empty-state";

function Insights({ p }: { p: Persona }) {
  const { data = [] } = useInsights(p.id);
  if (!data.length) return null;
  return (
    <section aria-label={`Lo que notamos de ${primerNombre(p.nombres)}`} className="flex flex-col gap-2">
      {data.map((i) => (
        <article
          key={i.tipo + i.texto}
          className={cn("flex gap-3 rounded-lg p-4", i.tono === "atencion" ? "border border-warn/25 bg-warn-bg" : "bg-accent-50")}
        >
          {i.tono === "atencion" ? (
            <Lightbulb aria-hidden className="mt-0.5 size-5 shrink-0 stroke-[1.75] text-warn" />
          ) : (
            <Sparkles aria-hidden className="mt-0.5 size-5 shrink-0 stroke-[1.75] text-accent-600" />
          )}
          <div>
            <p className="text-body text-text">{i.texto}</p>
            {i.sugerencia && <p className="mt-0.5 text-small text-muted">{i.sugerencia}</p>}
          </div>
        </article>
      ))}
      <p className="text-caption text-subtle">Observaciones simples a partir del reloj. No son un diagnóstico.</p>
    </section>
  );
}

export default function Hoy() {
  const { org } = useParams<{ org: string }>();
  const ahora = useAhora(30000);
  const yo = useSesion((s) => s.yo);
  const rol = useVivo((s) => s.rol);
  const orgInfo = useVivo((s) => s.org);
  const personasMap = useVivo((s) => s.personas);
  const alertasMap = useVivo((s) => s.alertas);
  const vinculado = rol === "familiar_vinculado";
  const personas = useMemo(() => Object.values(personasMap), [personasMap]);
  const alertas = useMemo(() => alertasOrdenadas(alertasMap), [alertasMap]);
  const urgentes = alertas.filter((a) => a.severidad === "critica" && a.estado !== "resuelta");
  const recientes = alertas.filter((a) => !urgentes.includes(a)).slice(0, 4);
  const h = ahora ? horaLocalNum(new Date(ahora).toISOString()) : 12;
  const gratis = orgInfo?.plan === "familia_gratis";

  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-6 p-4 pb-28 sm:p-6 sm:pb-10">
      <header>
        <h1 className="font-display text-h1 font-bold">
          {saludo(h)}, {yo ? primerNombre(yo.nombre) : ""}
        </h1>
        <p className="mt-1 text-body text-muted">
          {vinculado && orgInfo ? `En ${orgInfo.nombre}` : urgentes.length ? "Hay algo que necesita tu atención." : "Así va el día."}
        </p>
      </header>

      {urgentes.map((a) => {
        const p = personasMap[a.persona_id];
        return p ? <AlertaUrgente key={a.id} alerta={a} persona={p} slug={org} vinculado={vinculado} puedeGestionar={!vinculado} /> : null;
      })}

      {personas.length === 0 && <EmptyState titulo="Aún no hay nadie aquí">Cuando agregues a alguien a tu círculo, verás cómo está cada día.</EmptyState>}

      {personas.map((p) =>
        p.bloqueo ? (
          <PersonaBloqueada key={p.id} p={p} slug={org} onActivar={() => useSesion.getState().recargar()} />
        ) : (
          <div key={p.id} className="flex flex-col gap-4">
            <HeroPersona p={p} slug={org} vinculado={vinculado} />
            {p.monitoreado && <Insights p={p} />}
          </div>
        ),
      )}

      {recientes.length > 0 && (
        <section aria-labelledby="recientes">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="recientes" className="text-h3 font-semibold">
              Avisos recientes
            </h2>
            <Link href={`/familia/${org}/alertas`} className="-my-3 -mr-2 inline-flex h-11 items-center rounded-md px-2 text-small font-medium text-accent-700 hover:underline focus-visible:shadow-focus focus-visible:outline-none">
              Ver todos
            </Link>
          </div>
          <ul className="flex flex-col gap-2">
            {recientes.map((a) => (
              <li key={a.id} className="vidrio flex items-center gap-3 rounded-lg border border-border bg-bg px-4 py-3">
                {a.estado === "abierta" ? <SeveridadBadge severidad={a.severidad} /> : <span className="shrink-0 text-caption font-medium text-muted">{a.estado === "reconocida" ? "En curso" : "Resuelta"}</span>}
                <span className="min-w-0 flex-1 text-small">
                  <span className="font-medium">{primerNombre(a.persona_nombre)}</span> · {REGLA[a.regla]?.familia ?? a.titulo}
                </span>
                <span className="tnum shrink-0 text-caption text-muted">{hace(a.abierta_en, ahora)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {gratis && (
        <p className="vidrio rounded-lg border border-border bg-bg p-4 text-small text-muted">
          Con Familia Gratis recibes las alertas urgentes al instante y el resto en un resumen.{" "}
          <Link href={`/familia/${org}/planes`} className="font-medium text-accent-700 underline">
            Ver Familia Plus
          </Link>
        </p>
      )}
    </div>
  );
}
