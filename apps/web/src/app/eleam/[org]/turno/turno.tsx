"use client";
import { BellRing, SquareDashed } from "lucide-react";
import { Tabs } from "radix-ui";
import { useCallback, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { alertaPrincipal, useVivo } from "@/lib/vivo";
import type { Alerta, Plano } from "@/lib/tipos";
import { AlertQueue } from "@/components/vesta/alertas";
import { ResidentStrip } from "@/components/vesta/resident-strip";
import { EmptyState } from "@/components/vesta/empty-state";
import { Lente } from "@/components/ui/lente";
import { Segmented } from "@/components/ui/segmented";
import { lugares, nombreZona, REGLA } from "@/lib/formato";
import { ConsentBanner } from "@/components/vesta/consent";
import { EditorPlano } from "@/components/plano/editor";
import { plantilla } from "@/components/plano/plano";
import { PanelPersona } from "./panel-persona";
import { Gemelo } from "@/components/gemelo";
import { lugarDe, zonaDePersona } from "@/components/gemelo/geometria";
import type { ModoGemelo } from "@/components/gemelo/tipos";

type Panel = "alertas" | "plano";

/** Sin plano guardado se parte de aquí. Fijo: el editor compara contra esto para saber si hay cambios. */
const PLANTILLA = plantilla(6);

export function Turno({ slug, panelInicial = "alertas" }: { slug: string; panelInicial?: Panel }) {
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
  // Panel derecho: la cola de alertas o el editor del plano (el gemelo de al lado muestra el borrador en vivo).
  const [panel, setPanel] = useState<Panel>(panelInicial);
  const [planoAbierto, setPlanoAbierto] = useState(panelInicial === "plano");
  const [borrador, setBorrador] = useState<Plano | null>(null);
  const planoVista = panel === "plano" && borrador ? borrador : plano;
  // Sin plano guardado, el editor parte de la plantilla: la vista previa ya se ve en el gemelo.
  const enBorrador = panel === "plano" && !!borrador && !!plano && JSON.stringify(borrador) !== JSON.stringify(plano);

  const personas = useMemo(() => orden.map((id) => personasMap[id]).filter(Boolean), [orden, personasMap]);
  const alertas = useMemo(() => Object.values(alertasMap), [alertasMap]);
  const conSenal = personas.filter((p) => p.estado !== "sin_monitoreo" && p.estado !== "sin_datos").length;
  const sinMon = personas.filter((p) => p.estado === "sin_monitoreo").length;
  const sinDatos = personas.filter((p) => p.estado === "sin_datos").length;
  const urgentes = alertas.filter((a) => a.severidad === "critica" && a.estado === "abierta");
  const puedeGestionar = rol !== "familiar_vinculado";
  const sinPieza = enBorrador ? personas.filter((p) => p.habitacion && !borrador.zonas.some((z) => z.id === p.habitacion)).length : 0;
  const lugaresPlano = lugares(plano) ?? undefined;
  const abiertas = alertas.filter((a) => a.estado !== "resuelta").length;

  const etiqueta = useMemo(() => {
    const base = `${personas.length} residentes`;
    if (!urgentes.length) return `${base}, sin alertas urgentes.`;
    const z = urgentes.map((a) => nombreZona(lugares(plano), a.zona ?? a.habitacion)).filter(Boolean);
    return `${base}, ${urgentes.length} alerta${urgentes.length > 1 ? "s" : ""} urgente${urgentes.length > 1 ? "s" : ""} en ${z.join(", ")}.`;
  }, [personas.length, urgentes, plano]);

  /** Lleva la cámara a una zona. Si se está mirando otro piso, cambia de piso: si no, la cámara llegaba a un lugar oculto. */
  const enfocar = (zona: string | null, abrirPiso = false) => {
    setFoco(zona);
    const z = planoVista && lugarDe(planoVista, zona);
    if (z && planoVista.pisos.length > 1) setPiso((p) => (abrirPiso || p != null ? z.piso : p));
  };

  const elegirAlerta = (a: Alerta) => {
    setAlertaSel(a.id);
    setSeleccion(a.persona_id);
    enfocar(a.zona ?? a.habitacion ?? null, true);
  };

  const elegirPersona = (id: string) => {
    const p = personasMap[id];
    setSeleccion(id);
    setAlertaSel(alertaPrincipal(alertasMap, id)?.id ?? null);
    enfocar(p ? zonaDePersona(p, modo === "3d") : null); // adonde está dibujada en esta vista
  };

  // El editor avisa la zona elegida desde un efecto: la función tiene que ser estable.
  const enfocarBorrador = useCallback((id: string | null, pisoZona: string) => {
    setFoco(id);
    if (id) setPiso((p) => (p != null ? pisoZona : p));
  }, []);

  const cerrarPanel = () => {
    setSeleccion(null);
    setAlertaSel(null);
    setFoco(null);
  };

  return (
    <div className="flex flex-col gap-4 p-3 sm:p-5 lg:h-[calc(100dvh-64px)] lg:min-h-[640px]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-h1 font-bold">Turno</h1>
        <p className="tnum text-small text-muted">
          {conSenal} con señal{sinDatos ? ` · ${sinDatos} sin datos` : ""}
          {sinMon ? ` · ${sinMon} sin monitoreo` : ""}
        </p>
        <div className="ml-auto flex items-center gap-2">
          {planoVista && planoVista.pisos.length > 1 && (
            <Segmented
              etiqueta="Piso"
              tamano="sm"
              valor={piso ?? "todos"}
              onChange={(v) => setPiso(v === "todos" ? null : v)}
              opciones={[{ valor: "todos", texto: "Todos" }, ...planoVista.pisos.map((p) => ({ valor: p.id, texto: p.nombre }))]}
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

      <div className="grid grid-cols-1 min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,65fr)_minmax(320px,35fr)]">
        <div className="relative min-h-[360px] overflow-hidden rounded-xl border border-border bg-surface shadow-1">
          {planoVista ? (
            <Gemelo
              plano={planoVista}
              personas={personas}
              alertas={alertas}
              modo={modo}
              foco={foco}
              seleccion={seleccion}
              onSeleccionar={elegirPersona}
              piso={piso}
              etiqueta={etiqueta}
              className="absolute inset-0"
            />
          ) : (
            <EmptyState titulo="Esta residencia aún no tiene plano" className="h-full">
              Arma el plano en minutos con la plantilla de pasillo y habitaciones.
            </EmptyState>
          )}
          {enBorrador && (
            <p className="pointer-events-none absolute left-3 top-3 animate-aparece rounded-full border border-warn/60 bg-[var(--vidrio-grueso)] px-3 py-1 text-caption font-semibold text-warn">
              Vista previa del plano · sin guardar{sinPieza ? ` · ${sinPieza} sin habitación` : ""}
            </p>
          )}
          {seleccion && personasMap[seleccion] && (
            <PanelPersona
              persona={personasMap[seleccion]}
              alertaId={alertaSel}
              slug={slug}
              zonas={lugaresPlano}
              onCerrar={cerrarPanel}
              puedeGestionar={puedeGestionar}
            />
          )}
        </div>
        {/* En teléfono el panel va primero: una alerta urgente no puede quedar bajo el plano. */}
        <Tabs.Root
          value={panel}
          onValueChange={(v) => {
            setPanel(v as Panel);
            if (v === "plano") setPlanoAbierto(true);
          }}
          className="vidrio flex min-h-0 flex-col rounded-xl border border-border bg-bg p-4 shadow-1 max-lg:order-first"
        >
          <Tabs.List aria-label="Panel del turno" className="relative mb-3 grid grid-cols-2 gap-1 rounded-full border border-border bg-campo p-1">
            <Lente className="bg-accent-500 shadow-acento" />
            {([
              { valor: "alertas", texto: "Alertas", icono: BellRing },
              { valor: "plano", texto: "Plano", icono: SquareDashed },
            ] as const).map(({ valor, texto, icono: I }) => (
              <Tabs.Trigger
                key={valor}
                value={valor}
                className="relative z-[1] flex h-9 items-center justify-center gap-2 rounded-full text-small font-semibold text-muted transition-colors duration-[var(--dur)] ease-resorte hover:text-text focus-visible:shadow-focus focus-visible:outline-none data-[state=active]:text-on-accent max-sm:h-11"
              >
                <I aria-hidden className="size-4 stroke-[2]" />
                {texto}
                {valor === "alertas" && abiertas > 0 && (
                  <span
                    className={cn(
                      "tnum grid min-w-5 place-items-center rounded-full px-1.5 text-[12px] font-bold leading-5",
                      urgentes.length ? "bg-crit-dot text-fondo" : panel === "alertas" ? "bg-fondo text-text" : "bg-surface-2 text-text",
                    )}
                  >
                    {abiertas}
                  </span>
                )}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <Tabs.Content value="alertas" forceMount className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden focus-visible:outline-none">
            <AlertQueue
              alertas={alertasMap}
              zonas={lugaresPlano}
              seleccionada={alertaSel}
              onSeleccionar={elegirAlerta}
              puedeGestionar={puedeGestionar}
              tituloOculto
              vacia={
                <EmptyState titulo="Todo en calma por ahora" className="my-auto">
                  <span className="tnum">
                    {conSenal} {conSenal === 1 ? "residente" : "residentes"} con señal{sinDatos ? ` · ${sinDatos} sin datos` : ""}{sinMon ? ` · ${sinMon} sin monitoreo` : ""}
                  </span>
                </EmptyState>
              }
            />
          </Tabs.Content>
          <Tabs.Content value="plano" forceMount className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-1 data-[state=inactive]:hidden focus-visible:outline-none">
            <h2 className="text-h3 font-semibold">Editar el plano</h2>
            <p className="mb-3 text-small text-muted">Arrastra zonas sobre la grilla de 1 m. El gemelo muestra cada cambio al instante; se guarda para todos al presionar Guardar.</p>
            {rol !== "director" && <ConsentBanner className="mb-3">Solo la dirección puede guardar cambios en el plano.</ConsentBanner>}
            {planoAbierto && org?.sitio && (
              <EditorPlano
                key={org.sitio.id}
                inicial={plano ?? PLANTILLA}
                sitioId={org.sitio.id}
                pro={pro}
                activo={panel === "plano"}
                onCambio={setBorrador}
                onSeleccion={enfocarBorrador}
                puedeGuardar={rol === "director"}
              />
            )}
          </Tabs.Content>
        </Tabs.Root>
      </div>

      <div className="vidrio rounded-xl border border-border bg-bg px-2 py-1 shadow-1">
        <ResidentStrip personas={personas} seleccionada={seleccion} onSeleccionar={(p) => elegirPersona(p.id)} />
      </div>
      <span className="sr-only" aria-live="assertive">
        {urgentes.map((a) => `${REGLA[a.regla]?.corto ?? a.titulo}: ${a.persona_nombre}`).join(". ")}
      </span>
    </div>
  );
}
