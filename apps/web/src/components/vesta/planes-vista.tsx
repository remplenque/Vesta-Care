"use client";
import { HeartHandshake } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { usePlanes } from "@/lib/consultas";
import { clp, num } from "@/lib/formato";
import type { PlanCfg } from "@/lib/tipos";
import { PlanCard } from "./plan-card";
import { Segmented } from "@/components/ui/segmented";

interface PlanOrg {
  plan: string;
  detalle: PlanCfg;
  personas: number;
  monitoreadas: number;
  familias_vinculadas: number;
  conexion_activas: number;
  ingreso_mensual_eleam_clp: number;
}

function rasgos(id: string, p: PlanCfg): string[] {
  switch (id) {
    case "familia_gratis":
      return [`${p.max_personas} persona`, `Hasta ${p.max_cuidadores} cuidadores`, `${p.historial_dias} días de historial`, "Alertas urgentes al instante; el resto en resumen"];
    case "familia_plus":
      return [`Hasta ${p.max_personas} personas`, `Hasta ${p.max_cuidadores} cuidadores`, `${p.historial_dias} días de historial`, "Todas las alertas en tiempo real"];
    case "eleam_base":
      return [`Hasta ${p.max_residentes} residentes`, "Gemelo 2.5D de la residencia", `${p.historial_dias} días de historial`, "Bitácora exportable en CSV"];
    case "eleam_pro":
      return [`Hasta ${p.max_residentes} residentes`, "Gemelo 3D con pisos y zona por beacon", `${p.historial_dias} días de historial`, "CSV y PDF · varias sedes"];
    default:
      return [];
  }
}

/** Planes: Familia/ELEAM como toggle. ELEAM Base cuesta $0; la Conexión Familia comparte ingresos con la residencia. */
export function PlanesVista({ slug, modoInicial }: { slug: string; modoInicial: "ELEAM" | "FAMILIA" }) {
  const { data: planes } = usePlanes();
  const { data: actual } = useQuery({ queryKey: ["plan", slug], queryFn: () => api<PlanOrg>(`orgs/${slug}/plan`), retry: false });
  const [modo, setModo] = useState<"ELEAM" | "FAMILIA">(modoInicial);
  if (!planes) return <div className="h-96 rounded-xl bg-bg" aria-busy="true" />;
  const ids = modo === "ELEAM" ? ["eleam_base", "eleam_pro"] : ["familia_gratis", "familia_plus"];
  const cf = planes.conexion_familia;
  return (
    <div className="flex flex-col gap-6">
      <Segmented
        etiqueta="Tipo de plan"
        valor={modo}
        onChange={setModo}
        className="self-start"
        opciones={[
          { valor: "ELEAM", texto: "Residencias" },
          { valor: "FAMILIA", texto: "Familias" },
        ]}
      />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {ids.map((id) => (
          <PlanCard
            key={id}
            plan={planes[id]}
            actual={actual?.plan === id}
            rasgos={rasgos(id, planes[id])}
            destacado={id === "eleam_base" ? "Gratis para siempre: la residencia no paga por empezar." : id === "familia_plus" ? "Para quien cuida a más de una persona." : undefined}
          />
        ))}
      </div>
      {cf && (
        <section className="grid grid-cols-1 gap-5 rounded-xl border border-border bg-accent-50 p-6 md:grid-cols-[1fr_auto] md:items-center">
          <div className="flex gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-bg text-accent-600 shadow-1">
              <HeartHandshake aria-hidden className="size-6 stroke-[1.75]" />
            </span>
            <div>
              <h2 className="text-h3 font-semibold">
                {cf.nombre} · {cf.precio_texto}
              </h2>
              <p className="mt-1 max-w-xl text-small text-muted">
                La familia de cada residente puede ver su estado, sus tendencias y recibir las alertas urgentes, sin plano ni ubicación exacta. La residencia recibe el{" "}
                <strong className="text-text">{cf.reparto_eleam_pct} %</strong> de cada suscripción.
              </p>
            </div>
          </div>
          {actual && modoInicial === "ELEAM" && (
            <dl className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-lg bg-bg px-4 py-3 shadow-1">
                <dt className="text-caption text-muted">Familias con Conexión</dt>
                <dd className="text-metric font-semibold">
                  {actual.conexion_activas}
                  <span className="text-small font-normal text-muted"> / {actual.familias_vinculadas}</span>
                </dd>
              </div>
              <div className="rounded-lg bg-bg px-4 py-3 shadow-1">
                <dt className="text-caption text-muted">Ingreso para la residencia</dt>
                <dd className="text-metric font-semibold">{clp(actual.ingreso_mensual_eleam_clp)}</dd>
                <dd className="text-caption text-muted">al mes</dd>
              </div>
            </dl>
          )}
        </section>
      )}
      {actual && (
        <p className="text-small text-muted">
          Hoy: {num(actual.personas)} personas · {num(actual.monitoreadas)} con monitoreo activo.
        </p>
      )}
    </div>
  );
}
