"use client";
import { Table2, ChartLine } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { useTendencia } from "@/lib/consultas";
import { duracionSueno, num } from "@/lib/formato";
import type { Capacidad, Tendencia } from "@/lib/tipos";
import { LeyendaUmbrales, TrendChart } from "@/components/graficos/trend-chart";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";

type Metrica = Tendencia["metrica"];
type Rango = Tendencia["rango"];

const NOMBRE: Record<Metrica, string> = { fc: "Pulso", spo2: "Oxígeno", pasos: "Pasos", sueno: "Sueño" };

/** Panel de tendencias: filtros en una fila arriba (métrica, rango), gráfico y vista de tabla. */
export function TrendPanel({
  personaId,
  capacidades,
  rangos = ["24h", "7d", "30d"],
  rangoInicial = "24h",
  metricas = ["fc", "spo2", "pasos", "sueno"],
  className,
}: {
  personaId: string;
  capacidades?: Record<string, Capacidad>;
  rangos?: Rango[];
  rangoInicial?: Rango;
  metricas?: Metrica[];
  className?: string;
}) {
  const [metrica, setMetrica] = useState<Metrica>(metricas[0]);
  const [rango, setRango] = useState<Rango>(rangoInicial);
  const [tabla, setTabla] = useState(false);
  const { data, isFetching, isError } = useTendencia(personaId, metrica, rango);
  const cap = capacidades?.[metrica];
  const noMide = cap?.nivel === "no" || (data && !data.disponible);
  const r = data?.resumen;
  const fmt = (v?: number | null) => (metrica === "sueno" ? duracionSueno(v) : num(v, metrica === "spo2" ? 1 : 0));

  return (
    <section className={cn("vidrio rounded-lg border border-border bg-bg p-4 shadow-1 sm:p-5", className)} aria-labelledby="tendencias-titulo">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 id="tendencias-titulo" className="mr-auto text-h3 font-semibold">
          Tendencias
        </h2>
        <Segmented
          etiqueta="Métrica"
          tamano="sm"
          valor={metrica}
          onChange={setMetrica}
          opciones={metricas.map((m) => ({ valor: m, texto: NOMBRE[m] }))}
        />
        <Segmented
          etiqueta="Rango"
          tamano="sm"
          valor={rango}
          onChange={setRango}
          opciones={rangos.map((x) => ({ valor: x, texto: x === "24h" ? "24 h" : x === "7d" ? "7 días" : "30 días" }))}
        />
        <Button variant="ghost" size="icon-sm" aria-pressed={tabla} aria-label={tabla ? "Ver gráfico" : "Ver como tabla"} onClick={() => setTabla((t) => !t)}>
          {tabla ? <ChartLine aria-hidden /> : <Table2 aria-hidden />}
        </Button>
      </div>
      {data && !data.autorizado ? (
        <p className="rounded-md bg-surface px-4 py-8 text-center text-small text-muted">{NOMBRE[metrica]}: no autorizado por la persona.</p>
      ) : noMide ? (
        <p className="rounded-md bg-surface px-4 py-8 text-center text-small text-muted">
          {NOMBRE[metrica]}: no disponible con este reloj. {cap?.nota}
        </p>
      ) : isError ? (
        <p className="py-8 text-center text-small text-muted">No pudimos cargar las tendencias. Reintentaremos en un momento.</p>
      ) : !data ? (
        <div className="h-[220px] rounded-md bg-surface" aria-busy="true" />
      ) : data.puntos.length === 0 ? (
        <p className="rounded-md bg-surface px-4 py-8 text-center text-small text-muted">Aún no hay datos en este rango.</p>
      ) : (
        <div className={cn("transition-opacity duration-[var(--dur)]", isFetching && "opacity-60")}>
          {r && (
            <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-small">
              <div>
                <dt className="inline text-muted">Promedio </dt>
                <dd className="inline font-semibold">
                  {fmt(r.promedio)} {metrica !== "sueno" && data.unidad}
                </dd>
              </div>
              <div>
                <dt className="inline text-muted">Mín. </dt>
                <dd className="tnum inline">{fmt(r.min)}</dd>
              </div>
              <div>
                <dt className="inline text-muted">Máx. </dt>
                <dd className="tnum inline">{fmt(r.max)}</dd>
              </div>
            </dl>
          )}
          <TrendChart datos={data} tabla={tabla} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            {(metrica === "fc" || metrica === "spo2") && <LeyendaUmbrales />}
            {data.limitado_por_plan && (
              <p className="text-caption text-muted">Tu plan guarda {data.historial_dias} días de historial.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
