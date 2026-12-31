"use client";
import { Building2, Check } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { cn } from "@/lib/cn";
import { fechaHora } from "@/lib/formato";
import { conPrevio } from "@/lib/previo";
import type { Org } from "@/lib/tipos";
import { useVivo } from "@/lib/vivo";
import { Button } from "@/components/ui/button";
import { Campo, Textarea } from "@/components/ui/campo";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";

interface Solicitud {
  id: string;
  estado: "pendiente" | "aceptado" | "rechazado" | "retirado";
  persona_id: string;
  persona_nombre: string;
  destino: string;
  nota: string | null;
  creado_en: string;
}

const PASOS = ["Residencia", "Qué pasa con sus datos", "Confirmar"];

export default function Trasladar() {
  const { org } = useParams<{ org: string }>();
  const mapa = useVivo((s) => s.personas);
  const personas = useMemo(() => Object.values(mapa), [mapa]);
  const rol = useVivo((s) => s.rol);
  const { data: destinos = [] } = useQuery({ queryKey: ["orgs", "ELEAM"], queryFn: () => api<Org[]>("orgs?tipo=ELEAM") });
  const cambios = useVivo((s) => s.cambios);
  const { data: solicitudes, refetch } = useQuery({
    ...conPrevio(["traslados", org, cambios]),
    queryFn: () => api<Solicitud[]>(`orgs/${org}/traslados`),
    enabled: rol === "cuidador_principal",
  });
  const [retirar, setRetirar] = useState<Solicitud | null>(null);
  const [paso, setPaso] = useState(0);
  const [persona, setPersona] = useState<string | null>(null);
  const [destino, setDestino] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [listo, setListo] = useState<string | null>(null);
  const p = personas.find((x) => x.id === persona) ?? personas[0];
  const d = destinos.find((o) => o.slug === destino);
  const pendiente = solicitudes?.find((t) => t.estado === "pendiente" && t.persona_id === p?.id);
  if (rol !== "cuidador_principal")
    return <p className="mx-auto max-w-[960px] p-6 text-body text-muted">Solo quien cuida como principal puede iniciar un traslado.</p>;
  if (listo)
    return (
      <div className="mx-auto flex max-w-[640px] flex-col items-center gap-4 p-8 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-ok-bg text-ok">
          <Check aria-hidden className="size-7" />
        </span>
        <h1 className="font-display text-h1 font-bold">Solicitud enviada</h1>
        <p className="text-body text-muted">
          {listo} revisará la solicitud y te avisaremos cuando la acepte. Mientras tanto, todo sigue igual: sigues recibiendo las alertas.
        </p>
        <Button asChild variant="secondary">
          <Link href={`/familia/${org}/hoy`}>Volver a Hoy</Link>
        </Button>
      </div>
    );
  const enviar = async () => {
    if (!p || !d) return;
    setOcupado(true);
    try {
      await api(`personas/${p.id}/traslado`, { method: "POST", json: { org_destino: d.slug, nota: nota || null } });
      avisar("Solicitud de traslado enviada.");
      setListo(d.nombre);
      refetch();
    } catch (e) {
      avisar((e as Error).message, "error");
    } finally {
      setOcupado(false);
    }
  };
  const confirmarRetiro = async () => {
    if (!retirar) return;
    setOcupado(true);
    try {
      await api(`traslados/${retirar.id}/retirar`, { method: "POST" });
      avisar("Retiraste la solicitud. Todo sigue como estaba.", "info");
      setRetirar(null);
      setPaso(0);
    } catch (e) {
      avisar((e as Error).message, "error");
    } finally {
      await refetch();
      setOcupado(false);
    }
  };
  const elegirPersona = personas.length > 1 && (
    <Segmented
      etiqueta="Persona"
      valor={p?.id ?? ""}
      onChange={(id) => {
        setPersona(id);
        setPaso(0);
      }}
      opciones={personas.map((x) => ({ valor: x.id, texto: x.nombres.split(" ")[0] }))}
      className="self-start"
    />
  );
  if (!solicitudes) return <div className="mx-auto h-96 max-w-[760px] p-6" aria-busy="true" />;
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6 p-4 pb-28 sm:p-6 sm:pb-10">
      <header>
        <h1 className="font-display text-h1 font-bold">Trasladar a una residencia</h1>
        <p className="mt-1 text-body text-muted">Si {p?.nombres.split(" ")[0] ?? "tu familiar"} se muda a una residencia que usa Vesta, también llegan su historial y su reloj.</p>
      </header>
      {elegirPersona}
      {pendiente ? (
        <section className="vidrio flex flex-col gap-4 rounded-xl border border-accent-300 bg-bg p-5 shadow-1" aria-labelledby="pend-t">
          <div>
            <p className="text-small font-medium text-accent-700">Esperando respuesta</p>
            <h2 id="pend-t" className="mt-1 text-h3 font-semibold">
              {pendiente.persona_nombre} → {pendiente.destino}
            </h2>
            <p className="mt-1 text-small text-muted">Enviada el {fechaHora(pendiente.creado_en)}</p>
            {pendiente.nota && <p className="mt-2 text-body">“{pendiente.nota}”</p>}
          </div>
          <p className="text-small text-muted">Te avisaremos cuando la residencia responda. Mientras tanto, sigues recibiendo las alertas.</p>
          <Button variant="secondary" className="self-start max-sm:w-full" onClick={() => setRetirar(pendiente)}>
            Retirar la solicitud
          </Button>
        </section>
      ) : (
      <>
      <ol className="flex gap-2" aria-label="Pasos">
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
            <span className={cn("hidden text-small sm:inline", i === paso ? "font-semibold" : "text-muted")}>{t}</span>
            {i < PASOS.length - 1 && <span aria-hidden className="h-px flex-1 bg-border" />}
          </li>
        ))}
      </ol>
      <section className="vidrio rounded-xl border border-border bg-bg p-5 shadow-1">
        {paso === 0 && (
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-3 text-body font-semibold">¿A qué residencia?</legend>
            {destinos.map((o) => (
              <label
                key={o.slug}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-lg border p-4 has-[:focus-visible]:shadow-focus",
                  destino === o.slug ? "border-accent-300 bg-accent-50" : "border-border hover:bg-surface",
                )}
              >
                <input type="radio" name="destino" className="size-4 accent-[var(--accent-600)]" checked={destino === o.slug} onChange={() => setDestino(o.slug)} />
                <Building2 aria-hidden className="size-5 stroke-[1.75] text-accent-500" />
                <span className="flex-1">
                  <span className="block font-medium">{o.nombre}</span>
                  <span className="block text-small text-muted">{o.sitio?.comuna ?? "Residencia con Vesta"}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {paso === 1 && (
          <div className="flex flex-col gap-3 text-body">
            <h2 className="font-semibold">Qué pasa al aceptar el traslado</h2>
            <ul className="flex flex-col gap-2 text-muted">
              <li>· Su historial y su reloj pasan a {d?.nombre}. No se pierde nada.</li>
              <li>· Tú quedas como familiar vinculado: ves cómo está y recibes las alertas urgentes.</li>
              <li>· La residencia ve su ubicación dentro del edificio; tú verás “En la residencia”.</li>
              <li>· El consentimiento se reconfirma con la residencia.</li>
            </ul>
            <Campo etiqueta="Nota para la residencia" ayuda="Opcional: rutinas, medicamentos, lo que ayude a una buena llegada.">
              {(f) => <Textarea {...f} rows={3} maxLength={500} value={nota} onChange={(e) => setNota(e.target.value)} />}
            </Campo>
          </div>
        )}
        {paso === 2 && (
          <div className="flex flex-col gap-2 text-body">
            <p>
              Trasladar a <strong>{p?.nombres}</strong> a <strong>{d?.nombre}</strong>.
            </p>
            {nota && <p className="text-muted">“{nota}”</p>}
            <p className="text-small text-muted">La residencia debe aceptar. Puedes seguir usando Vesta normalmente hasta entonces.</p>
          </div>
        )}
        <div className="mt-6 flex justify-between gap-2">
          <Button variant="ghost" onClick={() => setPaso((x) => Math.max(0, x - 1))} disabled={paso === 0}>
            Atrás
          </Button>
          {paso < 2 ? (
            <Button onClick={() => setPaso((x) => x + 1)} disabled={!destino}>
              Siguiente
            </Button>
          ) : (
            <Button onClick={enviar} loading={ocupado}>
              Enviar solicitud
            </Button>
          )}
        </div>
      </section>
      </>
      )}
      <Dialog open={!!retirar} onOpenChange={(o) => !o && setRetirar(null)}>
        {retirar && (
          <DialogContent titulo="¿Retirar la solicitud?" descripcion={`${retirar.persona_nombre} → ${retirar.destino}`}>
            <p className="text-body text-muted">La residencia deja de ver la solicitud. Puedes enviar otra cuando quieras.</p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRetirar(null)}>
                Volver
              </Button>
              <Button variant="danger-soft" onClick={confirmarRetiro} loading={ocupado}>
                Retirar solicitud
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
