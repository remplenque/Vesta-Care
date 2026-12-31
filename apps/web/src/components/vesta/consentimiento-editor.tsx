"use client";
import { Check, History, ShieldCheck } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { cn } from "@/lib/cn";
import { conPrevio } from "@/lib/previo";
import { ALCANCE, fecha, fechaHora } from "@/lib/formato";
import type { Alcance, Consentimiento } from "@/lib/tipos";
import { Button } from "@/components/ui/button";
import { Campo, Input } from "@/components/ui/campo";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ConsentBanner, ConsentToggleRow } from "./consent";

interface DatosConsent {
  persona_id: string;
  versiones: Consentimiento[];
  vigente: Consentimiento | null;
  alcances_posibles: Alcance[];
  puede_editar: boolean;
}

interface Auditoria {
  id: string;
  ts: string;
  actor_nombre: string;
  accion: string;
  detalle: Record<string, unknown>;
}

const PASOS = ["Quién otorga", "Qué se comparte", "Revisar y confirmar"];

const ACCION: Record<string, string> = {
  consentimiento_version: "Nueva versión del consentimiento",
  revocar: "Revocó el consentimiento",
  ver_persona: "Abrió la ficha",
  evento_rechazado_consentimiento: "Dato descartado por falta de permiso",
  exportar_bitacora: "Exportó la bitácora",
  trasladar: "Traslado completado",
  trasladar_solicitud: "Solicitud de traslado",
  trasladar_rechazo: "Traslado rechazado",
  trasladar_retiro: "Solicitud de traslado retirada",
  asignar_dispositivo: "Asignó un reloj",
  configurar_vinculo: "Cambió la conexión de un familiar",
  invitar: "Invitó a alguien",
  cancelar_invitacion: "Canceló una invitación",
  quitar_acceso: "Quitó un acceso",
  reconocer_alerta: "Reconoció una alerta",
  resolver_alerta: "Resolvió una alerta",
  reabrir_alerta: "Alerta reabierta",
  escalar_alerta: "Alerta escalada a la dirección",
};

/** Pantalla de consentimiento (spec 8.2) en pasos: quién otorga → alcances → confirmar. */
export function ConsentimientoEditor({
  personaId,
  nombre,
  slug,
  verAuditoria,
}: {
  personaId: string;
  nombre: string;
  slug: string;
  verAuditoria?: boolean;
}) {
  const qc = useQueryClient();
  const { data, refetch, error: sinAcceso } = useQuery({
    queryKey: ["consent", personaId],
    queryFn: () => api<DatosConsent>(`personas/${personaId}/consentimientos`),
  });
  const { data: auditoria } = useQuery({
    ...conPrevio(["auditoria", personaId, slug, data?.versiones.length]),
    queryFn: () => api<Auditoria[]>(`orgs/${slug}/auditoria?persona=${personaId}&limite=15`),
    enabled: !!verAuditoria,
    retry: false,
  });
  const [paso, setPaso] = useState(0);
  const [otorga, setOtorga] = useState<"persona" | "representante">("persona");
  const [rep, setRep] = useState({ nombre: "", parentesco: "", respaldo_doc: "" });
  const [alcances, setAlcances] = useState<Set<Alcance>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [revocar, setRevocar] = useState(false);

  // Cuando llega (o cambia) la versión vigente, el formulario parte de ella. Se ajusta durante el render,
  // no en un efecto, para no pintar primero el formulario vacío (react.dev: «you might not need an effect»).
  const [cargado, setCargado] = useState<typeof data>(undefined);
  if (data && data !== cargado) {
    setCargado(data);
    // Tras revocar todo se parte de quién lo otorgó la última vez, sin ningún dato marcado.
    const v = data.vigente ?? (data.versiones[0] && { ...data.versiones[0], alcances: [] });
    setOtorga(v?.otorgado_por ?? "persona");
    setRep({ nombre: v?.representante?.nombre ?? "", parentesco: v?.representante?.parentesco ?? "", respaldo_doc: v?.representante?.respaldo_doc ?? "" });
    setAlcances(new Set(v?.alcances ?? []));
  }

  if (!data && sinAcceso) return <p className="vidrio rounded-lg border border-border bg-bg p-4 text-small text-muted">{sinAcceso.message}</p>;
  if (!data) return <div className="h-64 rounded-lg bg-surface" aria-busy="true" />;
  const v = data.vigente;
  const editable = data.puede_editar;
  const cambiar = (a: Alcance, on: boolean) => {
    const n = new Set(alcances);
    if (on) n.add(a);
    else n.delete(a);
    setAlcances(n);
    setError(null);
  };
  const siguiente = () => {
    if (paso === 0 && otorga === "representante" && (rep.nombre.trim().length < 3 || rep.parentesco.trim().length < 3)) {
      setError("Escribe el nombre y el parentesco de quien representa a la persona.");
      return;
    }
    if (paso === 1 && alcances.size === 0) {
      setError(v ? "Elige al menos un permiso. Para no compartir nada, usa «Revocar todo»." : "Elige al menos un permiso para empezar a monitorear.");
      return;
    }
    setError(null);
    setPaso((p) => Math.min(2, p + 1));
  };
  const guardar = async () => {
    setOcupado(true);
    try {
      await api(`personas/${personaId}/consentimientos`, {
        method: "POST",
        json: {
          otorgado_por: otorga,
          representante: otorga === "representante" ? rep : null,
          alcances: [...alcances],
          motivo: "Actualizado desde la web",
        },
      });
      avisar("Consentimiento guardado. Los cambios ya se aplican.");
      setPaso(0);
      await refetch();
      qc.invalidateQueries({ queryKey: ["ficha", personaId] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };
  const revocarTodo = async () => {
    if (!v) return;
    setOcupado(true);
    try {
      await api(`consentimientos/${v.id}/revocar`, { method: "POST" });
      avisar("Revocaste el consentimiento. Vesta dejó de recibir datos de esta persona.", "info");
      setRevocar(false);
      setPaso(0);
      setError(null);
      await refetch();
      qc.invalidateQueries({ queryKey: ["ficha", personaId] });
    } catch (e) {
      avisar((e as Error).message, "error");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="@container">
    {/* Mide su propio ancho: la misma tarjeta vive sola en la familia y junto a la lista de residentes en el ELEAM. */}
    <div className="grid grid-cols-1 gap-6 @4xl:grid-cols-[minmax(0,1fr)_320px]">
      <section className="@container vidrio rounded-xl border border-border bg-bg shadow-1">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-5">
          <div>
            <p className="flex items-center gap-2 text-small text-muted">
              <ShieldCheck aria-hidden className="size-4 stroke-[1.75] text-accent-500" />
              {v ? `Vigente desde el ${fecha(v.vigente_desde)} · versión ${v.version}` : "Sin consentimiento vigente"}
            </p>
            <h2 className="mt-1 text-h2 font-semibold">Qué comparte {nombre.split(" ")[0]}</h2>
            <p className="mt-1 max-w-xl text-small text-muted">
              Cada permiso se puede cambiar o retirar cuando quieras. Lo que no se autoriza, Vesta no lo guarda: el dato se descarta al llegar.
            </p>
          </div>
        </div>
        {!v && (
          <ConsentBanner className="mx-5 mt-5">
            Mientras no haya consentimiento, la persona aparece como &quot;Sin monitoreo&quot; y no se guarda ningún dato de su reloj.
          </ConsentBanner>
        )}
        {editable ? (
          <>
            <ol className="flex gap-2 px-5 pt-5" aria-label="Pasos">
              {PASOS.map((t, i) => (
                <li key={t} className="flex flex-1 items-center gap-2" aria-current={paso === i ? "step" : undefined}>
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-full text-caption font-semibold",
                      i < paso ? "bg-accent-500 text-on-accent" : i === paso ? "bg-accent-100 text-accent-700 ring-2 ring-accent-300" : "bg-surface-2 text-muted",
                    )}
                  >
                    {i < paso ? <Check aria-hidden className="size-4" /> : i + 1}
                  </span>
                  <span className={cn("whitespace-nowrap text-small", i === paso ? "font-semibold text-text" : "hidden text-muted @xl:inline")}>{t}</span>
                  {i < PASOS.length - 1 && <span aria-hidden className="h-px flex-1 bg-border" />}
                </li>
              ))}
            </ol>
            <div className="p-5">
              {paso === 0 && (
                <fieldset className="flex flex-col gap-4">
                  <legend className="mb-3 text-body font-semibold">¿Quién da el permiso?</legend>
                  <div className="grid grid-cols-1 gap-3 @md:grid-cols-2">
                    {(
                      [
                        ["persona", `${nombre.split(" ")[0]}, la persona`, "Decide por su cuenta."],
                        ["representante", "Su representante", "Un familiar o tutor con respaldo (poder, curaduría)."],
                      ] as const
                    ).map(([val, t, d]) => (
                      <label
                        key={val}
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-lg border p-4 has-[:focus-visible]:shadow-focus",
                          otorga === val ? "border-accent-300 bg-accent-50" : "border-border hover:bg-surface",
                        )}
                      >
                        <input type="radio" name="otorga" checked={otorga === val} onChange={() => setOtorga(val)} className="mt-1 size-4 accent-[var(--accent-600)]" />
                        <span>
                          <span className="block text-body font-medium">{t}</span>
                          <span className="block text-small text-muted">{d}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  {otorga === "representante" && (
                    <div className="grid grid-cols-1 gap-3 @lg:grid-cols-3">
                      <Campo etiqueta="Nombre del representante">
                        {(p) => <Input {...p} value={rep.nombre} name="representante" onChange={(e) => setRep({ ...rep, nombre: e.target.value })} autoComplete="off" />}
                      </Campo>
                      <Campo etiqueta="Parentesco">
                        {(p) => <Input {...p} value={rep.parentesco} name="parentesco" onChange={(e) => setRep({ ...rep, parentesco: e.target.value })} autoComplete="off" placeholder="hija, hijo, sobrino…" />}
                      </Campo>
                      <Campo etiqueta="Respaldo" ayuda="Opcional en la demo">
                        {(p) => <Input {...p} value={rep.respaldo_doc} name="respaldo" onChange={(e) => setRep({ ...rep, respaldo_doc: e.target.value })} autoComplete="off" placeholder="Poder simple N°…" />}
                      </Campo>
                    </div>
                  )}
                </fieldset>
              )}
              {paso === 1 && (
                <div className="divide-y divide-border">
                  {data.alcances_posibles.map((a) => (
                    <ConsentToggleRow key={a} alcance={a} activo={alcances.has(a)} onChange={(on) => cambiar(a, on)} />
                  ))}
                </div>
              )}
              {paso === 2 && (
                <div className="flex flex-col gap-3">
                  <p className="text-body">
                    Otorga: <strong>{otorga === "persona" ? nombre : `${rep.nombre} (${rep.parentesco})`}</strong>
                  </p>
                  <ul className="grid grid-cols-1 gap-2 @lg:grid-cols-2">
                    {data.alcances_posibles.map((a) => (
                      <li
                        key={a}
                        className={cn(
                          "flex items-start gap-2 rounded-md border px-3 py-2 text-small",
                          alcances.has(a) ? "border-ok-dot/40 bg-ok-bg text-ok" : "border-border bg-surface text-muted",
                        )}
                      >
                        {alcances.has(a) ? <Check aria-hidden className="mt-0.5 size-4 shrink-0" /> : <span aria-hidden className="mt-0.5 size-4 shrink-0 text-center">–</span>}
                        <span>
                          <span className="font-medium">{ALCANCE[a].titulo}</span>
                          {alcances.has(a) ? "" : " · no se comparte"}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-small text-muted">Se guarda como versión nueva. La anterior queda en el historial.</p>
                </div>
              )}
              {error && (
                <p role="alert" className="mt-4 text-small text-crit">
                  {error}
                </p>
              )}
              <div className="mt-6 flex justify-between gap-2">
                <Button variant="ghost" onClick={() => {
                    setError(null);
                    setPaso((p) => Math.max(0, p - 1));
                  }} disabled={paso === 0}>
                  Atrás
                </Button>
                {paso < 2 ? (
                  <Button onClick={siguiente}>Siguiente</Button>
                ) : (
                  <Button onClick={guardar} loading={ocupado}>
                    Guardar consentimiento
                  </Button>
                )}
              </div>
            </div>
            {v && (
              // Lo destructivo va al final y separado: primero se lee qué se comparte, después se decide retirarlo todo.
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4">
                <p className="text-small text-muted">¿Prefieres dejar de compartir todo de una vez?</p>
                <Button variant="danger-soft" size="sm" onClick={() => setRevocar(true)}>
                  Revocar todo
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="divide-y divide-border px-5">
            {data.alcances_posibles.map((a) => (
              <ConsentToggleRow key={a} alcance={a} activo={!!v?.alcances.includes(a)} onChange={() => {}} disabled />
            ))}
            <p className="py-4 text-small text-muted">Solo quien cuida o la dirección pueden cambiar estos permisos.</p>
          </div>
        )}
      </section>

      <aside className="flex flex-col gap-4">
        <section className="vidrio rounded-xl border border-border bg-bg p-4 shadow-1" aria-labelledby="hist-titulo">
          <h3 id="hist-titulo" className="mb-3 flex items-center gap-2 text-body font-semibold">
            <History aria-hidden className="size-4 stroke-[1.75] text-accent-500" /> Historial de versiones
          </h3>
          <ol className="flex flex-col gap-3">
            {data.versiones.map((c) => (
              <li key={c.id} className="text-small">
                <p className="font-medium">
                  Versión {c.version}{" "}
                  <span className={cn("ml-1 text-caption", c.vigente ? "text-ok" : "text-muted")}>
                    {c.vigente ? "vigente" : c.revocado_en ? "revocada" : "reemplazada"}
                  </span>
                </p>
                <p className="text-muted">
                  {fechaHora(c.vigente_desde)} · {c.otorgado_por === "persona" ? "la persona" : `${c.representante?.nombre ?? "representante"}`}
                </p>
                <p className="text-caption text-muted">{c.alcances.map((a) => ALCANCE[a]?.titulo ?? a).join(", ") || "ningún alcance"}</p>
              </li>
            ))}
            {data.versiones.length === 0 && <li className="text-small text-muted">Aún no hay versiones.</li>}
          </ol>
        </section>
        {verAuditoria && auditoria && (
          <section className="vidrio rounded-xl border border-border bg-bg p-4 shadow-1" aria-labelledby="aud-titulo">
            <h3 id="aud-titulo" className="mb-3 text-body font-semibold">
              Auditoría
            </h3>
            <ol className="flex flex-col gap-2.5">
              {auditoria.slice(0, 10).map((a) => (
                <li key={a.id} className="text-small">
                  <p>{ACCION[a.accion] ?? a.accion.replaceAll("_", " ")}</p>
                  <p className="text-caption text-muted">
                    {a.actor_nombre} · {fechaHora(a.ts)}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        )}
      </aside>

      <Dialog open={revocar} onOpenChange={setRevocar}>
        <DialogContent titulo="¿Revocar todo el consentimiento?" descripcion={nombre}>
          <p className="text-body text-muted">
            Vesta dejará de guardar datos del reloj de {nombre.split(" ")[0]} desde ahora y aparecerá como &quot;Sin monitoreo&quot;. Lo ya registrado queda en
            el historial. Puedes volver a otorgarlo cuando quieras.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRevocar(false)}>
              Cancelar
            </Button>
            <Button variant="danger-soft" onClick={revocarTodo} loading={ocupado}>
              Sí, revocar todo
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
    </div>
  );
}
