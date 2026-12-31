"use client";
import { ArrowLeft } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { conPrevio } from "@/lib/previo";
import { ALCANCE, fecha, num } from "@/lib/formato";
import type { Alcance } from "@/lib/tipos";
import { useVivo } from "@/lib/vivo";
import { Encabezado } from "@/components/vesta/encabezado";
import { PersonaAvatar } from "@/components/vesta/persona-avatar";
import { ConsentimientoEditor } from "@/components/vesta/consentimiento-editor";

interface FilaConsent {
  persona_id: string;
  nombre: string;
  iniciales: string;
  habitacion: string | null;
  estado: "vigente" | "revocado" | "sin_consentimiento";
  alcances: Alcance[];
  version: number | null;
  otorgado_por: string | null;
  representante: { nombre: string; parentesco?: string } | null;
  vigente_desde: string | null;
  versiones: number;
  eventos_rechazados: number;
}

function Contenido() {
  const { org } = useParams<{ org: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const sel = sp.get("persona");
  const pulso = useVivo((s) => s.pulso);
  const personas = useVivo((s) => s.personas);
  const rol = useVivo((s) => s.rol);
  const { data = [] } = useQuery({ ...conPrevio(["consents", org, Math.floor(pulso / 10)]), queryFn: () => api<FilaConsent[]>(`orgs/${org}/consentimientos`) });
  const elegida = sel ? data.find((f) => f.persona_id === sel) : null;
  return (
    <>
      <Encabezado
        titulo="Consentimientos"
        descripcion="Qué autorizó cada residente (o su representante). Lo no autorizado no se guarda: el dato se descarta al llegar y queda constancia en la auditoría."
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
        {/* Con alguien elegido, en pantallas angostas manda su permiso: la lista queda a un toque. */}
        <ul className={cn("flex flex-col gap-1.5", elegida && "max-xl:hidden")} aria-label="Residentes">
          {data.map((f) => (
            <li key={f.persona_id}>
              <button
                onClick={() => router.replace(`?ver=consentimientos&persona=${f.persona_id}`, { scroll: false })}
                aria-current={sel === f.persona_id ? "true" : undefined}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                  sel === f.persona_id ? "border-accent-300 bg-accent-50" : "border-border bg-bg hover:border-border-strong",
                )}
              >
                <PersonaAvatar iniciales={f.iniciales} estado={personas[f.persona_id]?.estado ?? "sin_monitoreo"} tamano="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-small font-medium">{f.nombre}</span>
                  <span className="block truncate text-caption text-muted">
                    {f.estado === "vigente"
                      ? `${f.alcances.length} de 5 · v${f.version} · ${f.otorgado_por === "persona" ? "la persona" : f.representante?.nombre}`
                      : f.estado === "revocado"
                        ? "Revocado"
                        : "Sin consentimiento"}
                  </span>
                </span>
                {f.eventos_rechazados > 0 && (
                  <span className="tnum rounded-full bg-nodata-bg px-2 text-caption text-nodata" title="Datos descartados por falta de permiso">
                    {num(f.eventos_rechazados)}
                    <span className="sr-only"> datos descartados por falta de permiso</span>
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
        <div className={cn("min-w-0", !elegida && "max-md:hidden")}>
          {elegida && (
            <button
              onClick={() => router.replace("?ver=consentimientos", { scroll: false })}
              className="mb-3 inline-flex h-11 items-center gap-1.5 rounded-md text-small text-muted hover:text-text focus-visible:shadow-focus focus-visible:outline-none xl:hidden"
            >
              <ArrowLeft aria-hidden className="size-4" /> Todos los residentes
            </button>
          )}
          {elegida ? (
            <ConsentimientoEditor key={elegida.persona_id} personaId={elegida.persona_id} nombre={elegida.nombre} slug={org} verAuditoria={rol === "director"} />
          ) : (
            <div className="vidrio rounded-xl border border-border bg-bg p-6 shadow-1">
              <h2 className="text-h3 font-semibold">Resumen</h2>
              <p className="mt-1 text-small text-muted">Elige a un residente para ver su historial o actualizar su consentimiento.</p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[560px] text-small">
                  <thead className="text-left text-caption text-muted">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">Residente</th>
                      {(Object.keys(ALCANCE) as Alcance[]).map((a) => (
                        <th key={a} scope="col" className="px-2 py-2 text-center font-medium">
                          {ALCANCE[a].titulo}
                        </th>
                      ))}
                      <th scope="col" className="py-2 pl-3 font-medium">Desde</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.map((f) => (
                      <tr key={f.persona_id} className="border-t border-border">
                        <td className="py-2 pr-3">{f.nombre}</td>
                        {(Object.keys(ALCANCE) as Alcance[]).map((a) => (
                          <td key={a} className="px-2 py-2 text-center">
                            {f.alcances.includes(a) ? <span className="text-ok">Sí</span> : <span className="text-muted">No</span>}
                          </td>
                        ))}
                        <td className="tnum whitespace-nowrap py-2 pl-3 text-muted">{f.vigente_desde ? fecha(f.vigente_desde) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export function Consentimientos() {
  return (
    <Suspense>
      <Contenido />
    </Suspense>
  );
}
