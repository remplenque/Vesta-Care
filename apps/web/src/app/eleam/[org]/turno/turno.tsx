"use client";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { useVivo } from "@/lib/vivo";
import type { Alerta } from "@/lib/tipos";
import { AlertQueue } from "@/components/vesta/alertas";
import { ResidentStrip } from "@/components/vesta/resident-strip";
import { EmptyState } from "@/components/vesta/empty-state";
import { Segmented } from "@/components/ui/segmented";
import { nombreZona, REGLA } from "@/lib/formato";
import { PanelPersona } from "./panel-persona";
import type { ModoGemelo } from "@/components/gemelo/gemelo";

const Gemelo = dynamic(() => import("@/components/gemelo/gemelo"), {
  ssr: false,
  loading: () => <div className="size-full animate-pulse rounded-xl bg-surface-2/60" aria-hidden />,
});

export function Turno({ slug }: { slug: string }) {
  const org = useVivo((s) => s.org);
  const plano = useVivo((s) => s.plano);
  const personasMap = useVivo((s) => s.personas);
  const orden = useVivo((s) => s.orden);
  const alertasMap = useVivo((s) => s.alertas);
  const rol = useVivo((s) => s.rol);
  const pro = org?.plan === "eleam_pro";
  const [modo, setModo] = useState<ModoGemelo>(pro ? "3d" : "2.5d");
  const [piso, setPiso] = useState<string | null>(null);
  const [foco, setFoco] = useState<string | null>(null);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [alertaSel, setAlertaSel] = useState<string | null>(null);

  const personas = useMemo(() => orden.map((id) => personasMap[id]).filter(Boolean), [orden, personasMap]);
  const alertas = useMemo(() => Object.values(alertasMap), [alertasMap]);
  const conSenal = personas.filter((p) => p.estado !== "sin_monitoreo" && p.estado !== "sin_datos").length;
  const sinMon = personas.filter((p) => p.estado === "sin_monitoreo").length;
  const sinDatos = personas.filter((p) => p.estado === "sin_datos").length;
  const urgentes = alertas.filter((a) => a.severidad === "critica" && a.estado === "abierta");
  const puedeGestionar = rol !== "familiar_vinculado";

  const etiqueta = useMemo(() => {
    const base = `${personas.length} residentes`;
    if (!urgentes.length) return `${base}, sin alertas urgentes.`;
    const z = urgentes.map((a) => nombreZona(plano?.zonas, a.zona ?? a.habitacion)).filter(Boolean);
    return `${base}, ${urgentes.length} alerta${urgentes.length > 1 ? "s" : ""} urgente${urgentes.length > 1 ? "s" : ""} en ${z.join(", ")}.`;
  }, [personas.length, urgentes, plano]);

  const elegirAlerta = (a: Alerta) => {
    setAlertaSel(a.id);
    setSeleccion(a.persona_id);
    setFoco(a.zona ?? a.habitacion ?? null);
    const p = personasMap[a.persona_id];
    if (pro && p && plano) {
      const z = plano.zonas.find((z) => z.id === (a.zona ?? a.habitacion));
      if (z) setPiso(z.piso);
    }
  };

  const elegirPersona = (id: string) => {
    const p = personasMap[id];
    setSeleccion(id);
    setAlertaSel(p?.alerta_principal?.id ?? null);
    setFoco(p ? (pro ? p.zona : p.habitacion) ?? null : null);
  };

  const cerrarPanel = () => {
    setSeleccion(null);
    setAlertaSel(null);
    setFoco(null);
  };

  return (
    <div className="flex flex-col gap-4 p-3 sm:p-5 lg:h-[calc(100dvh-56px)] lg:min-h-[640px]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-h1 font-bold">Turno</h1>
        <p className="tnum text-small text-muted">
          {conSenal} con señal{sinDatos ? ` · ${sinDatos} sin datos` : ""}
          {sinMon ? ` · ${sinMon} sin monitoreo` : ""}
        </p>
        <div className="ml-auto flex items-center gap-2">
          {pro && modo === "3d" && plano && plano.pisos.length > 1 && (
            <Segmented
              etiqueta="Piso"
              tamano="sm"
              valor={piso ?? "todos"}
              onChange={(v) => setPiso(v === "todos" ? null : v)}
              opciones={[{ valor: "todos", texto: "Todos" }, ...plano.pisos.map((p) => ({ valor: p.id, texto: p.nombre }))]}
            />
          )}
          {pro ? (
            <Segmented
              etiqueta="Vista del gemelo"
              tamano="sm"
              valor={modo}
              onChange={setModo}
              opciones={[
                { valor: "2.5d", texto: "2.5D" },
                { valor: "3d", texto: "3D" },
              ]}
            />
          ) : (
            <span className="rounded-full border border-border px-3 py-1 text-caption text-muted">Vista 2.5D · ELEAM Base</span>
          )}
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,65fr)_minmax(320px,35fr)]">
        <div className="relative min-h-[360px] overflow-hidden rounded-xl border border-border bg-surface shadow-1">
          {plano ? (
            <Gemelo
              plano={plano}
              personas={personas}
              alertas={alertas}
              modo={modo}
              foco={foco}
              seleccion={seleccion}
              onSeleccionar={elegirPersona}
              piso={modo === "3d" ? piso : null}
              etiqueta={etiqueta}
              className="absolute inset-0"
            />
          ) : (
            <EmptyState titulo="Esta residencia aún no tiene plano" className="h-full">
              Arma el plano en minutos con la plantilla de pasillo y habitaciones.
            </EmptyState>
          )}
          <p className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-bg/85 px-2.5 py-1 text-caption text-muted">
            {modo === "3d" ? "Arrastra para girar · rueda para acercar" : "Arrastra para mover · rueda para acercar"}
          </p>
          {seleccion && personasMap[seleccion] && (
            <PanelPersona
              persona={personasMap[seleccion]}
              alertaId={alertaSel}
              slug={slug}
              zonas={plano?.zonas}
              onCerrar={cerrarPanel}
              puedeGestionar={puedeGestionar}
            />
          )}
        </div>
        {/* En teléfono la cola va primero: una alerta urgente no puede quedar bajo el plano. */}
        <div className="flex min-h-0 flex-col rounded-xl border border-border bg-bg p-4 shadow-1 max-lg:order-first">
          <AlertQueue
            alertas={alertasMap}
            zonas={plano?.zonas}
            seleccionada={alertaSel}
            onSeleccionar={elegirAlerta}
            puedeGestionar={puedeGestionar}
            vacia={
              <EmptyState titulo="Todo en calma por ahora" className="my-auto">
                <span className="tnum">
                  {conSenal} residentes con señal{sinMon ? ` · ${sinMon} sin monitoreo` : ""}
                </span>
              </EmptyState>
            }
          />
        </div>
      </div>

      <div className="rounded-xl border border-border bg-bg px-2 py-1 shadow-1">
        <ResidentStrip personas={personas} seleccionada={seleccion} onSeleccionar={(p) => elegirPersona(p.id)} />
      </div>
      <span className="sr-only" aria-live="assertive">
        {urgentes.map((a) => `${REGLA[a.regla]?.corto ?? a.titulo}: ${a.persona_nombre}`).join(". ")}
      </span>
    </div>
  );
}
