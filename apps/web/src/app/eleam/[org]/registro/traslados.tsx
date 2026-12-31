"use client";
import { ArrowRightLeft } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { cn } from "@/lib/cn";
import { conPrevio } from "@/lib/previo";
import { fechaHora, marcaCuidado, nombreZona } from "@/lib/formato";
import { useVivo } from "@/lib/vivo";
import { Encabezado } from "@/components/vesta/encabezado";
import { EmptyState } from "@/components/vesta/empty-state";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Campo, Select } from "@/components/ui/campo";
import { Chip } from "@/components/ui/card";

interface Traslado {
  id: string;
  estado: "pendiente" | "aceptado" | "rechazado" | "retirado";
  persona_id: string;
  persona_nombre: string;
  edad: number | null;
  movilidad: string | null;
  flags: string[];
  origen: string;
  destino: string;
  iniciado_por: string;
  nota: string | null;
  creado_en: string;
  resuelto_en: string | null;
  habitacion_id: string | null;
  cama: string | null;
}

const ESTADO: Record<Traslado["estado"], string> = { pendiente: "Pendiente", aceptado: "Aceptado", rechazado: "Rechazado", retirado: "Retirado por la familia" };

export function Traslados() {
  const { org } = useParams<{ org: string }>();
  const cambios = useVivo((s) => s.cambios);
  const orgInfo = useVivo((s) => s.org);
  const zonas = useVivo((s) => s.plano?.zonas);
  const decide = useVivo((s) => s.rol) === "director";
  const { data = [], refetch } = useQuery({ ...conPrevio(["traslados", org, cambios]), queryFn: () => api<Traslado[]>(`orgs/${org}/traslados`) });
  const { data: camas = [] } = useQuery({
    ...conPrevio(["camas", org, cambios]),
    queryFn: () => api<{ habitacion: string; nombre: string; cama: string }[]>(`orgs/${org}/camas-libres`),
  });
  const [aceptar, setAceptar] = useState<Traslado | null>(null);
  const [cama, setCama] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const confirmar = async () => {
    if (!aceptar) return;
    setOcupado(true);
    const [habitacion_id, c] = cama.split("|");
    try {
      await api(`traslados/${aceptar.id}/aceptar`, { method: "POST", json: { habitacion_id: habitacion_id || null, cama: c || null, reconfirmar_consentimiento: true } });
      avisar(`${aceptar.persona_nombre} ya es residente. También llegaron su historial y su familia.`);
      setAceptar(null);
      refetch();
    } catch (e) {
      avisar((e as Error).message, "error");
    } finally {
      setOcupado(false);
    }
  };
  const rechazar = async (t: Traslado) => {
    try {
      await api(`traslados/${t.id}/rechazar`, { method: "POST" });
      avisar("Solicitud rechazada. Avisamos a la familia.", "info");
      refetch();
    } catch (e) {
      avisar((e as Error).message, "error");
    }
  };
  const pendientes = data.filter((t) => t.estado === "pendiente" && t.destino === orgInfo?.nombre);
  const resto = data.filter((t) => !pendientes.includes(t));
  return (
    <>
      <Encabezado
        titulo="Traslados"
        descripcion="Cuando una familia que ya usa Vesta trae a alguien a la residencia, su historial, su reloj y su círculo familiar también llegan."
      />
      {pendientes.length === 0 && resto.length === 0 && (
        <EmptyState titulo="No hay traslados por ahora">Cuando una familia pida trasladar a alguien, la solicitud aparece aquí.</EmptyState>
      )}
      <div className="flex flex-col gap-3">
        {pendientes.map((t) => (
          <article key={t.id} className="vidrio flex flex-wrap items-center gap-4 rounded-xl border border-accent-300 bg-bg p-5 shadow-2">
            <span className="grid size-11 place-items-center rounded-lg bg-accent-50 text-accent-600">
              <ArrowRightLeft aria-hidden className="size-5 stroke-[1.75]" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-h3 font-semibold">{t.persona_nombre}</h2>
              <p className="text-small text-muted">
                {[t.edad != null && `${t.edad} años`, t.movilidad, `desde ${t.origen}`, t.iniciado_por && `lo pide ${t.iniciado_por}`, fechaHora(t.creado_en)].filter(Boolean).join(" · ")}
              </p>
              {t.nota && <p className="mt-1 text-small">“{t.nota}”</p>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {t.flags.map((f) => (
                  <Chip key={f}>{marcaCuidado(f, true)}</Chip>
                ))}
              </div>
            </div>
            {!decide && <p className="text-small text-muted">La dirección decide si se acepta.</p>}
            <div className={cn("flex gap-2 max-sm:w-full max-sm:[&>button]:flex-1", !decide && "hidden")}>
              <Button variant="ghost" onClick={() => rechazar(t)}>
                Rechazar
              </Button>
              <Button
                onClick={() => {
                  setAceptar(t);
                  setCama(camas[0] ? `${camas[0].habitacion}|${camas[0].cama}` : "");
                }}
              >
                Aceptar traslado
              </Button>
            </div>
          </article>
        ))}
        {resto.map((t) => (
          <article key={t.id} className="vidrio flex flex-wrap items-center gap-3 rounded-lg border border-border bg-bg px-4 py-3 text-small">
            <span className="font-medium">{t.persona_nombre}</span>
            <span className="text-muted">
              {t.origen} → {t.destino}
            </span>
            <span className="ml-auto text-muted">
              {ESTADO[t.estado]}
              {t.estado === "aceptado" && t.habitacion_id && t.destino === orgInfo?.nombre ? ` · ${nombreZona(zonas, t.habitacion_id)}${t.cama ? `, cama ${t.cama}` : ""}` : ""} ·{" "}
              {fechaHora(t.resuelto_en ?? t.creado_en)}
            </span>
          </article>
        ))}
      </div>
      <Dialog open={!!aceptar} onOpenChange={(o) => !o && setAceptar(null)}>
        {aceptar && (
          <DialogContent titulo={`Recibir a ${aceptar.persona_nombre}`} descripcion="Asigna una cama. El consentimiento se reconfirma con la familia al aceptar.">
            <div className="flex flex-col gap-4">
              <Campo etiqueta="Cama">
                {(p) => (
                  <Select {...p} value={cama} onChange={(e) => setCama(e.target.value)}>
                    {camas.length === 0 && <option value="">Sin camas libres</option>}
                    {camas.map((c) => (
                      <option key={`${c.habitacion}${c.cama}`} value={`${c.habitacion}|${c.cama}`}>
                        {c.nombre} · cama {c.cama}
                      </option>
                    ))}
                  </Select>
                )}
              </Campo>
              <ul className="rounded-md bg-surface p-3 text-small text-muted">
                <li>· Su historial y su reloj pasan a la residencia.</li>
                <li>· Quien pidió el traslado queda como familiar vinculado, con Conexión Familia.</li>
                <li>· La familia no ve el plano ni la ubicación exacta.</li>
              </ul>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setAceptar(null)}>
                  Cancelar
                </Button>
                <Button onClick={confirmar} loading={ocupado} disabled={!cama}>
                  Aceptar traslado
                </Button>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
