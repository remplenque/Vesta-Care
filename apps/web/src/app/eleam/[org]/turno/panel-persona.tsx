"use client";
import { ArrowRight, Droplet, HeartPulse, MapPin, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { hace, nombreZona, num, REGLA, textoSenal, type Lugar } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import type { Persona } from "@/lib/tipos";
import { alertaPrincipal, useVivo } from "@/lib/vivo";
import { Button } from "@/components/ui/button";
import { PersonaAvatar } from "@/components/vesta/persona-avatar";
import { StatusBadge } from "@/components/vesta/status-badge";
import { DeviceChip } from "@/components/vesta/device-chip";
import { reconocerAlerta, ResolveDialog } from "@/components/vesta/alertas";
import { ConsentBanner } from "@/components/vesta/consent";
import type { Alerta } from "@/lib/tipos";

/** Panel lateral (no modal) sobre el gemelo: persona, alerta y acciones. */
export function PanelPersona({
  persona: p,
  alertaId,
  slug,
  zonas,
  onCerrar,
  puedeGestionar,
}: {
  persona: Persona;
  alertaId: string | null;
  slug: string;
  zonas?: Lugar[];
  onCerrar: () => void;
  puedeGestionar: boolean;
}) {
  const ahora = useAhora(15000);
  const alerta = useVivo((s) => (alertaId ? s.alertas[alertaId] : null) ?? alertaPrincipal(s.alertas, p.id));
  const [resolver, setResolver] = useState<Alerta | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [p.id]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && onCerrar() /* un diálogo o menú abierto encima ya usó la tecla */;
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onCerrar]);
  const zona = nombreZona(zonas, p.zona ?? p.habitacion);
  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label={`${p.nombres} ${p.apellidos}`}
      className="absolute inset-y-3 right-3 z-10 flex w-[min(360px,calc(100%-24px))] animate-[entra-lateral_var(--dur-slow)_var(--ease)] vidrio flex-col overflow-y-auto rounded-xl border border-border-strong bg-[var(--vidrio-grueso)] shadow-2 focus:outline-none"
    >
      <div className="flex items-start gap-3 border-b border-border p-4">
        <PersonaAvatar iniciales={p.iniciales} estado={p.estado} tamano="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-h3 font-semibold">
            {p.nombres} {p.apellidos.split(" ")[0]}
          </h2>
          <p className="text-small text-muted">
            {p.edad} años · {p.habitacion ? `${nombreZona(zonas, p.habitacion)}${p.cama ? `, cama ${p.cama}` : ""}` : "Sin habitación"}
          </p>
          <StatusBadge estado={p.estado} tamano="sm" className="mt-1.5" />
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onCerrar} aria-label="Cerrar panel">
          <X aria-hidden />
        </Button>
      </div>
      {alerta && (
        <div className={cn("border-b border-border p-4", alerta.severidad === "critica" && alerta.estado === "abierta" && "bg-crit-bg/50")}>
          <p className="text-caption font-medium text-muted">{alerta.estado === "reconocida" ? `Reconocida por ${alerta.reconocida_por_nombre}` : "Alerta abierta"}</p>
          <p className="mt-0.5 text-body font-semibold">{REGLA[alerta.regla]?.corto ?? alerta.titulo}</p>
          <p className="text-small text-muted">
            {nombreZona(zonas, alerta.zona ?? alerta.habitacion)} · {hace(alerta.pide_atencion_desde ?? alerta.abierta_en, ahora)}
          </p>
          {puedeGestionar && (
            <div className="mt-3 flex gap-2">
              {alerta.estado === "abierta" && (
                <Button
                  size="sm"
                  loading={ocupado}
                  onClick={async () => {
                    setOcupado(true);
                    await reconocerAlerta(alerta);
                    setOcupado(false);
                  }}
                >
                  Reconocer
                </Button>
              )}
              <Button size="sm" variant={alerta.estado === "abierta" ? "secondary" : "primary"} onClick={() => setResolver(alerta)}>
                Resolver
              </Button>
            </div>
          )}
        </div>
      )}
      <div className="flex flex-col gap-3 p-4">
        {p.ubicacion_autorizada === false ? (
          <ConsentBanner>Ubicación no autorizada por la persona.</ConsentBanner>
        ) : (
          <p className="flex items-center gap-2 text-small">
            <MapPin aria-hidden className="size-4 stroke-[1.75] text-accent-500" />
            {p.ubicacion_resumen === "fuera" ? "Fuera de la residencia" : zona ?? "En la residencia"}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-md bg-surface p-3">
            <dt className="flex items-center gap-1.5 text-caption text-muted">
              <HeartPulse aria-hidden className="size-3.5" /> Pulso
            </dt>
            <dd className="text-h3 font-semibold">
              {num(p.fc)} {p.fc != null && <span className="text-small font-normal text-muted">bpm</span>}
            </dd>
          </div>
          <div className="rounded-md bg-surface p-3">
            <dt className="flex items-center gap-1.5 text-caption text-muted">
              <Droplet aria-hidden className="size-3.5" /> Oxígeno
            </dt>
            <dd className="text-h3 font-semibold">
              {num(p.spo2)} {p.spo2 != null && <span className="text-small font-normal text-muted">%</span>}
            </dd>
          </div>
        </dl>
        <DeviceChip persona={p} />
        {p.dispositivo && <p className="text-caption text-muted">{p.ultima_senal ? `Última señal ${textoSenal(p, ahora)}` : "Esperando la primera señal del reloj"}</p>}
        <Button asChild variant="secondary" className="mt-1">
          <Link href={`/eleam/${slug}/residentes/${p.id}`}>
            Ver ficha completa <ArrowRight aria-hidden />
          </Link>
        </Button>
      </div>
      <ResolveDialog alerta={resolver} onClose={() => setResolver(null)} />
    </aside>
  );
}
