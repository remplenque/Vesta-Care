"use client";
import { useParams } from "next/navigation";
import { useAlertasOrg } from "@/lib/consultas";
import { REGLA, fechaHora, hace, primerNombre } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import { useVivo } from "@/lib/vivo";
import { SeveridadBadge } from "@/components/vesta/status-badge";
import { EmptyState } from "@/components/vesta/empty-state";
import { AlertaUrgente } from "@/components/familia/persona-familia";
import { cn } from "@/lib/cn";

const RES: Record<string, string> = { atendida: "Atendida", falsa_alarma: "Falsa alarma", derivada: "Derivada", automatica: "Se resolvió sola" };

export default function AlertasFamilia() {
  const { org } = useParams<{ org: string }>();
  const ahora = useAhora(15000);
  const pulso = useVivo((s) => s.pulso);
  const rol = useVivo((s) => s.rol);
  const personas = useVivo((s) => s.personas);
  const vinculado = rol === "familiar_vinculado";
  const { data = [] } = useAlertasOrg(org, "limite=60", Math.floor(pulso / 3));
  const abiertas = data.filter((a) => a.estado !== "resuelta" && a.severidad === "critica");
  const resto = data.filter((a) => !abiertas.includes(a));
  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-5 p-4 pb-28 sm:p-6 sm:pb-10">
      <header>
        <h1 className="font-display text-h1 font-bold">Alertas</h1>
        <p className="mt-1 text-body text-muted">
          {vinculado ? "Solo las urgentes. La residencia atiende el resto." : "Todo lo que el reloj nos avisó, de lo más reciente a lo más antiguo."}
        </p>
      </header>
      {abiertas.map((a) => {
        const p = personas[a.persona_id];
        return p ? <AlertaUrgente key={a.id} alerta={a} persona={p} slug={org} vinculado={vinculado} puedeGestionar={!vinculado} /> : null;
      })}
      {data.length === 0 && <EmptyState titulo="Sin alertas">Cuando el reloj avise algo, aparecerá aquí.</EmptyState>}
      <ol className="flex flex-col gap-2">
        {resto.map((a) => (
          <li key={a.id} className={cn("vidrio flex flex-wrap items-center gap-3 rounded-lg border border-border bg-bg px-4 py-3", a.estado === "resuelta" && "text-muted")}>
            <SeveridadBadge severidad={a.severidad} />
            <div className="min-w-0 flex-1">
              <p className="text-small text-text">
                <span className="font-medium">{primerNombre(a.persona_nombre)}</span> · {REGLA[a.regla]?.familia ?? a.titulo}
              </p>
              <p className="text-caption text-muted">
                {fechaHora(a.abierta_en)}
                {a.estado === "resuelta" ? ` · ${RES[a.tipo_resolucion ?? ""] ?? "Resuelta"}${a.resuelta_por_nombre ? ` por ${a.resuelta_por_nombre}` : ""}` : a.estado === "reconocida" ? ` · A cargo de ${a.reconocida_por_nombre ?? "alguien del círculo"}` : ""}
              </p>
            </div>
            <span className="tnum text-caption text-muted">{hace(a.abierta_en, ahora)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
