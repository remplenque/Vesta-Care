"use client";
import { Download } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { api, descargar } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { cn } from "@/lib/cn";
import { conPrevio } from "@/lib/previo";
import { REGLA, fechaHora, lugares, nombreZona, num } from "@/lib/formato";
import { useTelefono } from "@/lib/medios";
import { ahoraVirtual } from "@/lib/reloj";
import type { Alerta } from "@/lib/tipos";
import { useVivo } from "@/lib/vivo";
import { Encabezado } from "@/components/vesta/encabezado";
import { SeveridadBadge } from "@/components/vesta/status-badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/campo";
import { Segmented } from "@/components/ui/segmented";
import { EmptyState } from "@/components/vesta/empty-state";

interface Bitacora {
  alertas: Alerta[];
  hitos: { ts: string; accion: string; actor_nombre: string; persona_nombre: string | null; detalle: Record<string, unknown> }[];
  resumen: { total: number; resueltas: number; criticas: number; falsas_alarmas: number; min_reconocer_mediana: number | null };
}

const RES: Record<string, string> = { atendida: "Atendida", falsa_alarma: "Falsa alarma", derivada: "Derivada", automatica: "Se resolvió sola" };
const HITO: Record<string, string> = {
  consentimiento_version: "Actualizó un consentimiento",
  revocar: "Revocó un consentimiento",
  trasladar: "Traslado completado",
  trasladar_solicitud: "Solicitud de traslado",
  trasladar_rechazo: "Traslado rechazado",
  trasladar_retiro: "La familia retiró la solicitud de traslado",
  editar_plano: "Editó el plano",
  escalar_alerta: "Alerta escalada a la dirección",
  reabrir_alerta: "Alerta reabierta: volvió a ocurrir o empeoró",
};

/** Cómo terminó una alerta y quién la cerró. En las tarjetas del teléfono suma quién la reconoció. */
function Resolucion({ a, conQuien }: { a: Alerta; conQuien?: boolean }) {
  if (a.estado !== "resuelta")
    return (
      <span className="text-muted">
        {a.estado === "reconocida" ? "En curso" : "Abierta"}
        {conQuien && a.reconocida_por_nombre ? ` · la tomó ${a.reconocida_por_nombre}` : ""}
      </span>
    );
  return (
    <div>
      <span className="font-medium">{RES[a.tipo_resolucion ?? ""] ?? a.tipo_resolucion}</span>
      {a.nota_resolucion && <span className="block text-caption text-muted">“{a.nota_resolucion}”</span>}
      <span className="block text-caption text-muted">{a.resuelta_por_nombre ?? "Sistema"}</span>
    </div>
  );
}

export function Bitacora() {
  const { org } = useParams<{ org: string }>();
  const pulso = useVivo((s) => s.pulso);
  const zonas = lugares(useVivo((s) => s.plano));
  const telefono = useTelefono();
  const [rango, setRango] = useState<"24h" | "7d" | "30d">("7d");
  const [regla, setRegla] = useState("");
  const [estado, setEstado] = useState("");
  const tramo = Math.floor(pulso / 15); // se vuelve a pedir cada 15 pulsos del reloj virtual
  const params = useMemo(() => {
    const dias = rango === "24h" ? 1 : rango === "7d" ? 7 : 30;
    const desde = new Date(ahoraVirtual() - dias * 86400_000).toISOString();
    const q = new URLSearchParams({ desde });
    if (regla) q.set("regla", regla);
    if (estado) q.set("estado", estado);
    return q.toString();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rango, regla, estado, tramo]);
  const { data, isFetching } = useQuery({ ...conPrevio(["bitacora", org, params]), queryFn: () => api<Bitacora>(`orgs/${org}/bitacora?${params}`) });
  const r = data?.resumen;
  return (
    <>
      <Encabezado
        titulo="Bitácora"
        descripcion="La evidencia operativa del turno: cada alerta, quién la atendió y cómo se resolvió."
        acciones={
          <Button
            variant="secondary"
            onClick={() => descargar(`orgs/${org}/bitacora.csv?${params}`, `bitacora-${org}.csv`).then(() => avisar("Bitácora exportada en CSV."), (e) => avisar(e.message, "error"))}
          >
            <Download aria-hidden /> Exportar CSV
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented etiqueta="Período" valor={rango} onChange={setRango} opciones={[{ valor: "24h", texto: "24 h" }, { valor: "7d", texto: "7 días" }, { valor: "30d", texto: "30 días" }]} />
        <div className="max-sm:w-full sm:w-56">
          <Select aria-label="Tipo de alerta" value={regla} onChange={(e) => setRegla(e.target.value)}>
            <option value="">Todos los tipos</option>
            {Object.entries(REGLA).map(([k, v]) => (
              <option key={k} value={k}>
                {v.corto}
              </option>
            ))}
          </Select>
        </div>
        <div className="max-sm:w-full sm:w-52">
          <Select aria-label="Estado" value={estado} onChange={(e) => setEstado(e.target.value)}>
            <option value="">Todos los estados</option>
            <option value="abierta">Abiertas</option>
            <option value="reconocida">Reconocidas</option>
            <option value="resuelta">Resueltas</option>
          </Select>
        </div>
      </div>
      <div className={cn("transition-opacity", isFetching && "opacity-70")}>
        {r && (
          <dl className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ["Alertas", num(r.total)],
              ["Urgentes", num(r.criticas)],
              ["Resueltas", num(r.resueltas)],
              ["Mediana para reconocer", r.min_reconocer_mediana != null ? `${num(r.min_reconocer_mediana, 1)} min` : "—"],
            ].map(([k, v]) => (
              <div key={k} className="vidrio rounded-lg border border-border bg-bg p-4 shadow-1">
                <dt className="text-small text-muted">{k}</dt>
                <dd className="mt-1 text-metric font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          {telefono ? (
            <ul className="flex flex-col gap-2" aria-label="Alertas del período">
              {data?.alertas.map((a) => (
                <li key={a.id} className="vidrio flex flex-col gap-1.5 rounded-lg border border-border bg-bg p-4 text-small shadow-1">
                  <div className="flex items-center justify-between gap-3">
                    <SeveridadBadge severidad={a.severidad} />
                    <span className="tnum text-caption text-muted">{fechaHora(a.abierta_en)}</span>
                  </div>
                  <p className="text-body font-semibold">{REGLA[a.regla]?.corto ?? a.titulo}</p>
                  <p className="text-muted">
                    {a.persona_nombre}
                    {a.zona ?? a.habitacion ? ` · ${nombreZona(zonas, a.zona ?? a.habitacion)}` : ""}
                  </p>
                  <Resolucion a={a} conQuien />
                </li>
              ))}
              {data && data.alertas.length === 0 && (
                <li>
                  <EmptyState titulo="Sin alertas en este período" ilustracion={false} />
                </li>
              )}
            </ul>
          ) : (
          <div className="vidrio overflow-x-auto rounded-xl border border-border bg-bg shadow-1">
            <table className="w-full min-w-[720px] text-small">
              <caption className="sr-only">Alertas del período</caption>
              <thead className="border-b border-border bg-surface text-left text-caption text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Abierta</th>
                  <th scope="col" className="px-4 py-3 font-medium">Alerta</th>
                  <th scope="col" className="px-4 py-3 font-medium">Residente</th>
                  <th scope="col" className="px-4 py-3 font-medium">Reconoció</th>
                  <th scope="col" className="px-4 py-3 font-medium">Resolución</th>
                </tr>
              </thead>
              <tbody>
                {data?.alertas.map((a) => (
                  <tr key={a.id} className="border-b border-border align-top last:border-0">
                    <td className="tnum whitespace-nowrap px-4 py-3 text-muted">{fechaHora(a.abierta_en)}</td>
                    <td className="px-4 py-3">
                      <SeveridadBadge severidad={a.severidad} />
                      <p className="mt-1 font-medium">{REGLA[a.regla]?.corto ?? a.titulo}</p>
                    </td>
                    <td className="px-4 py-3">
                      {a.persona_nombre}
                      <span className="block text-caption text-muted">{nombreZona(zonas, a.zona ?? a.habitacion)}</span>
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {a.reconocida_por_nombre ?? "—"}
                      {a.reconocida_en && <span className="tnum block text-caption">{fechaHora(a.reconocida_en)}</span>}
                    </td>
                    <td className="px-4 py-3">
                      <Resolucion a={a} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data && data.alertas.length === 0 && <EmptyState titulo="Sin alertas en este período" ilustracion={false} />}
          </div>
          )}
          <section className="vidrio rounded-xl border border-border bg-bg p-4 shadow-1" aria-labelledby="hitos">
            <h2 id="hitos" className="mb-3 text-h3 font-semibold">
              Hitos
            </h2>
            <ol className="flex flex-col gap-3">
              {data?.hitos.map((h, i) => (
                <li key={i} className="text-small">
                  <p className="font-medium">{HITO[h.accion] ?? h.accion}</p>
                  <p className="text-caption text-muted">
                    {h.persona_nombre ? `${h.persona_nombre} · ` : ""}
                    {h.actor_nombre} · {fechaHora(h.ts)}
                  </p>
                </li>
              ))}
              {data && data.hitos.length === 0 && <li className="text-small text-muted">Nada que destacar.</li>}
            </ol>
          </section>
        </div>
      </div>
    </>
  );
}
