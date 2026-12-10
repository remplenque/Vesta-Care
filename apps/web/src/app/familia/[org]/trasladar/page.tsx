"use client";
import { Building2, Check } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { cn } from "@/lib/cn";
import type { Org } from "@/lib/tipos";
import { useVivo } from "@/lib/vivo";
import { Button } from "@/components/ui/button";
import { Campo, Textarea } from "@/components/ui/campo";

const PASOS = ["Residencia", "Qué pasa con sus datos", "Confirmar"];

export default function Trasladar() {
  const { org } = useParams<{ org: string }>();
  const mapa = useVivo((s) => s.personas);
  const personas = useMemo(() => Object.values(mapa), [mapa]);
  const rol = useVivo((s) => s.rol);
  const { data: destinos = [] } = useQuery({ queryKey: ["orgs", "ELEAM"], queryFn: () => api<Org[]>("orgs?tipo=ELEAM") });
  const [paso, setPaso] = useState(0);
  const [persona, setPersona] = useState<string | null>(null);
  const [destino, setDestino] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [listo, setListo] = useState<string | null>(null);
  const p = personas.find((x) => x.id === persona) ?? personas[0];
  const d = destinos.find((o) => o.slug === destino);
  if (rol !== "cuidador_principal")
    return <p className="mx-auto max-w-[960px] p-6 text-body text-muted">Solo el cuidador principal puede iniciar un traslado.</p>;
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
    } catch (e) {
      avisar((e as Error).message, "error");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6 p-4 pb-28 sm:p-6 sm:pb-10">
      <header>
        <h1 className="font-display text-h1 font-bold">Trasladar a una residencia</h1>
        <p className="mt-1 text-body text-muted">Si {p?.nombres.split(" ")[0] ?? "tu familiar"} se muda a una residencia que usa Vesta, su historial y su reloj llegan con ella.</p>
      </header>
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
            {personas.length > 1 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {personas.map((x) => (
                  <Button key={x.id} size="sm" variant={x.id === p?.id ? "primary" : "secondary"} onClick={() => setPersona(x.id)}>
                    {x.nombres.split(" ")[0]}
                  </Button>
                ))}
              </div>
            )}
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
            <Campo etiqueta="Nota para la residencia" ayuda="Opcional: rutinas, medicamentos, lo que ayude a recibirla bien.">
              {(f) => <Textarea {...f} rows={3} value={nota} onChange={(e) => setNota(e.target.value)} />}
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
    </div>
  );
}
