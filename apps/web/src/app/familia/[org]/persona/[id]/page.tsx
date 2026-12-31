"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useFicha } from "@/lib/consultas";
import { useVivo } from "@/lib/vivo";
import { fraseEstado } from "@/components/familia/persona-familia";
import { MapaCasa } from "@/components/familia/mapa-casa";
import { PersonaAvatar } from "@/components/vesta/persona-avatar";
import { SyncIndicator } from "@/components/vesta/sync-indicator";
import { TrendPanel } from "@/components/vesta/trend-panel";
import { Timeline } from "@/components/vesta/timeline";
import { MatrizCapacidades } from "@/components/vesta/device-chip";
import { ConsentBanner } from "@/components/vesta/consent";
import { EmptyState } from "@/components/vesta/empty-state";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export default function PersonaFamilia() {
  const { org, id } = useParams<{ org: string; id: string }>();
  const vivo = useVivo((s) => s.personas[id]);
  const rol = useVivo((s) => s.rol);
  const { data: ficha, error } = useFicha(id);
  const p = vivo ?? ficha;
  const vinculado = rol === "familiar_vinculado";
  if (!p && error)
    return (
      <EmptyState
        como="h1"
        titulo="No pudimos abrir esta ficha"
        accion={
          <Button asChild variant="secondary">
            <Link href={`/familia/${org}/hoy`}>Volver a Hoy</Link>
          </Button>
        }
      >
        {error.message}
      </EmptyState>
    );
  if (!p) return <div className="mx-auto h-96 max-w-[960px] p-6" aria-busy="true" />;
  const f = fraseEstado(p, vinculado);
  const sitio = ficha?.sitio;
  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-6 p-4 pb-28 sm:p-6 sm:pb-10">
      <Link href={`/familia/${org}/hoy`} className="inline-flex h-9 max-sm:h-11 items-center gap-1.5 self-start text-small text-muted hover:text-text">
        <ArrowLeft aria-hidden className="size-4" /> Hoy
      </Link>
      <header className="flex items-center gap-4">
        <PersonaAvatar iniciales={p.iniciales} estado={p.estado} tamano="xl" />
        <div>
          <h1 className="font-display text-h1 font-bold">
            {p.nombres} {p.apellidos.split(" ")[0]}
          </h1>
          <p className={cn("text-body font-medium", f.tono === "crit" ? "text-crit" : f.tono === "warn" ? "text-warn" : "text-muted")}>
            {f.texto} · {p.edad} años
          </p>
          <SyncIndicator persona={p} className="mt-1" />
        </div>
      </header>
      {p.monitoreado ? (
        <TrendPanel personaId={id} capacidades={p.capacidades} rangos={["24h", "7d", "30d"]} rangoInicial="7d" metricas={["pasos", "fc", "sueno", "spo2"]} />
      ) : (
        <ConsentBanner>Sin consentimiento vigente: no hay datos que mostrar.</ConsentBanner>
      )}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section id="ubicacion" aria-labelledby="ubic-t" className="scroll-mt-24">
          <h2 id="ubic-t" className="mb-3 text-h3 font-semibold">
            Dónde está
          </h2>
          {vinculado ? (
            <p className="vidrio rounded-lg border border-border bg-bg p-4 text-body">
              En {p.org_nombre}. <span className="text-muted">La residencia cuida su ubicación exacta.</span>
            </p>
          ) : !p.alcances.includes("ubicacion") ? (
            <ConsentBanner>Ubicación no autorizada por la persona.</ConsentBanner>
          ) : sitio ? (
            <MapaCasa sitio={sitio} lat={p.lat} lon={p.lon} nombre={p.nombres} iniciales={p.iniciales} />
          ) : (
            <p className="text-small text-muted">Sin datos de ubicación.</p>
          )}
        </section>
        <section aria-labelledby="ev-t">
          <h2 id="ev-t" className="mb-3 text-h3 font-semibold">
            Lo último
          </h2>
          <div className="vidrio rounded-lg border border-border bg-bg p-4">
            <Timeline personaId={id} limite={10} />
          </div>
        </section>
      </div>
      {p.capacidades && (
        <section aria-labelledby="cap-t">
          <h2 id="cap-t" className="mb-1 text-h3 font-semibold">
            Qué mide su reloj
          </h2>
          <p className="mb-3 text-small text-muted">{p.dispositivo?.nombre_fuente ?? "Reloj"}: no todos los relojes miden lo mismo.</p>
          <MatrizCapacidades capacidades={p.capacidades} />
        </section>
      )}
    </div>
  );
}
