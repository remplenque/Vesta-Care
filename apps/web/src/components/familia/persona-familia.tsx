"use client";
import { BatteryMedium, ChevronRight, Droplet, Footprints, HeartPulse, House, MapPin, Moon, Phone, Lock, Watch } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { cn } from "@/lib/cn";
import { REGLA, duracionSueno, hace, hora, num, primerNombre } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import { useTendencia } from "@/lib/consultas";
import type { Alerta, Persona } from "@/lib/tipos";
import { PersonaAvatar } from "@/components/vesta/persona-avatar";
import { SyncIndicator } from "@/components/vesta/sync-indicator";
import { IconoBateria } from "@/components/vesta/device-chip";
import { MetricTile } from "@/components/vesta/metric-tile";
import { Button } from "@/components/ui/button";

/** Frase grande de estado para la familia: dónde está y si necesita algo. */
export function fraseEstado(p: Persona, vinculado: boolean): { texto: string; icono: typeof House; tono: "ok" | "warn" | "crit" | "muted" } {
  if (p.estado === "critica") return { texto: "Necesita ayuda", icono: Phone, tono: "crit" };
  if (p.estado === "sin_monitoreo") return { texto: "Sin monitoreo", icono: Lock, tono: "muted" };
  if (p.sin_datos) return { texto: p.dispositivo && !p.ultima_senal ? "Esperando su reloj" : "Sin datos recientes", icono: Watch, tono: "muted" };
  if (vinculado || p.ubicacion_resumen === "en_residencia") return { texto: "En la residencia", icono: House, tono: "ok" };
  if (p.ubicacion_resumen === "afuera" || p.ubicacion_resumen === "fuera")
    return { texto: p.afuera_desde ? `Afuera desde las ${hora(p.afuera_desde)}` : "Afuera", icono: MapPin, tono: p.estado === "atencion" ? "warn" : "ok" };
  if (p.ubicacion_resumen === "en_casa") return { texto: "En casa", icono: House, tono: "ok" };
  return { texto: p.estado === "atencion" ? "Revisa su estado" : "Todo bien", icono: House, tono: p.estado === "atencion" ? "warn" : "ok" };
}

/** Tarjeta urgente (S09): fondo crítico, acciones grandes. La familia no ve plano ni ubicación exacta si es vinculada. */
export function AlertaUrgente({ alerta, persona, slug, vinculado, puedeGestionar }: { alerta: Alerta; persona: Persona; slug: string; vinculado: boolean; puedeGestionar: boolean }) {
  const ahora = useAhora(5000);
  const [ocupado, setOcupado] = useState(false);
  const nombre = primerNombre(persona.nombres);
  const reconocida = alerta.estado === "reconocida";
  const contactar = async () => {
    setOcupado(true);
    try {
      await api(`alertas/${alerta.id}/reconocer`, { method: "POST" });
      avisar(`Listo. Avisamos al resto del círculo que ya contactaste a ${nombre}.`);
    } catch (e) {
      avisar((e as Error).message, "error");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <section
      role="alert"
      aria-labelledby={`urg-${alerta.id}`}
      className={cn("vidrio animate-entra rounded-xl border p-5 shadow-2 sm:p-6", reconocida ? "border-border bg-bg" : "border-crit/40 bg-crit-bg shadow-crit")}
    >
      <p className={cn("text-small font-semibold", reconocida ? "text-muted" : "text-crit")}>
        {reconocida ? `Atendida por ${alerta.reconocida_por_nombre ?? "alguien del círculo"}` : "Urgente"} · {hace(alerta.pide_atencion_desde ?? alerta.abierta_en, ahora)}
      </p>
      <h2 id={`urg-${alerta.id}`} className="mt-1 font-display text-h2 font-semibold text-text">
        {nombre}: {REGLA[alerta.regla]?.familia ?? alerta.titulo}
      </h2>
      <p className="mt-1 text-body text-muted">
        {vinculado
          ? reconocida
            ? `El equipo de ${persona.org_nombre} está atendiendo la alerta.`
            : alerta.escalada_en
              ? `Avisamos al equipo de ${persona.org_nombre} y también a la dirección. Todavía nadie confirma que la está atendiendo.`
              : `Avisamos al equipo de ${persona.org_nombre}. Todavía no confirma que la está atendiendo.`
          : alerta.regla === "R04_SALIDA"
            ? "Salió de la zona segura de su casa."
            : "Llama ahora. Si no contesta, pide ayuda a alguien que esté cerca."}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="lg" variant={reconocida ? "secondary" : "primary"} onClick={() => avisar(`Demo: aquí se abriría la llamada a ${nombre}.`, "info")}>
          <Phone aria-hidden /> {vinculado ? "Llamar a la residencia" : `Llamar a ${nombre}`}
        </Button>
        {!vinculado && (
          <Button size="lg" variant="secondary" asChild>
            <Link href={`/familia/${slug}/persona/${persona.id}#ubicacion`}>
              <MapPin aria-hidden /> Ver ubicación
            </Link>
          </Button>
        )}
        {puedeGestionar && !reconocida && (
          <Button size="lg" variant="ghost" onClick={contactar} loading={ocupado}>
            Ya hablé con {nombre}
          </Button>
        )}
      </div>
    </section>
  );
}

/** Héroe por persona en "Hoy": frase grande + reloj + 3 métricas. */
export function HeroPersona({ p, slug, vinculado }: { p: Persona; slug: string; vinculado: boolean }) {
  const ahora = useAhora(15000);
  const f = fraseEstado(p, vinculado);
  const I = f.icono;
  const cap = p.capacidades ?? {};
  const fc = useTendencia(p.id, "fc", "24h", p.monitoreado && p.alcances.includes("vitales"));
  const pasos = useTendencia(p.id, "pasos", "7d", p.monitoreado && p.alcances.includes("actividad"));
  const serie = (d?: { puntos: { valor: number }[] }) => d?.puntos.map((x) => x.valor);
  return (
    <section className="flex flex-col gap-4" aria-labelledby={`hero-${p.id}`}>
      <Link
        href={`/familia/${slug}/persona/${p.id}`}
        className="vidrio elevable group flex flex-wrap items-center gap-4 rounded-xl border border-border bg-bg p-5 shadow-1 focus-visible:shadow-focus focus-visible:outline-none sm:p-6"
      >
        <PersonaAvatar iniciales={p.iniciales} estado={p.estado} tamano="xl" />
        <div className="min-w-0 flex-[1_1_8rem]">
          <h2 id={`hero-${p.id}`} className="text-body text-muted">
            {p.nombres} {p.apellidos.split(" ")[0]}
          </h2>
          <p
            className={cn(
              "flex items-center gap-2 font-display text-h1 font-semibold leading-tight sm:text-display",
              f.tono === "crit" ? "text-crit" : f.tono === "warn" ? "text-warn" : f.tono === "muted" ? "text-muted" : "text-text",
            )}
          >
            <I aria-hidden className="size-7 shrink-0 stroke-[1.75] max-sm:hidden" />
            {f.texto}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-muted">
            <SyncIndicator persona={p} />
            {p.bateria != null && (
              <span className="tnum inline-flex items-center gap-1.5">
                <IconoBateria nivel={p.bateria} /> {p.bateria} %
              </span>
            )}
            {p.dispositivo && <span>{p.dispositivo.nombre_fuente}</span>}
            {p.en_muneca === false && <span className="text-warn">Se sacó el reloj</span>}
          </div>
        </div>
        <ChevronRight aria-hidden className="max-[359px]:hidden size-5 text-subtle transition-transform group-hover:translate-x-0.5" />
      </Link>
      {p.monitoreado && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <MetricTile
            grande
            etiqueta="Pulso"
            icono={HeartPulse}
            valor={num(p.fc)}
            unidad="bpm"
            ts={p.fc_ts}
            serie={serie(fc.data)}
            noAutorizado={!p.alcances.includes("vitales")}
            noDisponible={cap.fc?.nivel === "no" ? cap.fc.nota : null}
          />
          <MetricTile
            grande
            etiqueta="Pasos hoy"
            icono={Footprints}
            valor={num(p.pasos_hoy)}
            serie={serie(pasos.data)}
            noAutorizado={!p.alcances.includes("actividad")}
            aviso={<span>Últimos 7 días</span>}
          />
          {cap.sueno?.nivel !== "no" ? (
            <MetricTile
              grande
              etiqueta="Sueño anoche"
              icono={Moon}
              valor={duracionSueno(p.sueno_min)}
              ts={p.sueno_ts}
              noAutorizado={!p.alcances.includes("vitales")}
            />
          ) : (
            <MetricTile grande etiqueta="Oxígeno" icono={Droplet} valor={num(p.spo2)} unidad="%" ts={p.spo2_ts} noAutorizado={!p.alcances.includes("vitales")} noDisponible={cap.spo2?.nivel === "no" ? cap.spo2.nota : null} />
          )}
        </div>
      )}
      {!p.monitoreado && (
        <p className="vidrio rounded-lg border border-border bg-bg p-4 text-small text-muted">
          Vesta no está recibiendo datos de {primerNombre(p.nombres)} porque no hay un consentimiento vigente.{" "}
          {!vinculado && (
            <Link href={`/familia/${slug}/consentimiento`} className="font-medium text-accent-700 underline">
              Revisar consentimiento
            </Link>
          )}
        </p>
      )}
      {p.bateria != null && p.bateria < 20 && (
        <p className="flex items-center gap-2 text-small text-warn">
          <BatteryMedium aria-hidden className="size-4" /> Recuérdale cargar el reloj. Última señal {hace(p.ultima_senal, ahora)}.
        </p>
      )}
    </section>
  );
}

/** Vinculado sin Conexión Familia activa, o sin permiso de la persona. */
export function PersonaBloqueada({ p, slug, onActivar }: { p: Persona; slug: string; onActivar: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const nombre = primerNombre(p.nombres);
  if (p.bloqueo === "sin_permiso")
    return (
      <section className="vidrio rounded-xl border border-border bg-bg p-6 shadow-1">
        <div className="flex items-center gap-4">
          <PersonaAvatar iniciales={p.iniciales} estado="sin_monitoreo" tamano="lg" />
          <div>
            <h2 className="text-h3 font-semibold">{p.nombres} {p.apellidos.split(" ")[0]}</h2>
            <p className="text-small text-muted">En {p.org_nombre}</p>
          </div>
        </div>
        <p className="mt-4 text-body text-muted">
          {p.es_representante
            ? `Ahora no hay un permiso vigente para ver los datos de ${nombre}. Como su representante, puedes volver a otorgarlo cuando quieras.`
            : `No hay autorización para compartir los datos de ${nombre} con la familia. Es una decisión suya o de su representante, y la respetamos. Si crees que cambió, conversa con la residencia.`}
        </p>
        {p.es_representante && (
          <Button asChild size="lg" className="mt-5 max-sm:w-full">
            <Link href={`/familia/${slug}/consentimiento`}>Revisar el permiso</Link>
          </Button>
        )}
      </section>
    );
  return (
    <section className="vidrio overflow-hidden rounded-xl border border-accent-100 bg-bg shadow-2">
      <div className="flex items-center gap-4 bg-accent-50 p-6">
        <PersonaAvatar iniciales={p.iniciales} estado="ok" tamano="lg" />
        <div>
          <p className="text-small text-accent-700">{p.org_nombre} te invitó</p>
          <h2 className="font-display text-h2 font-semibold">Acompaña a {nombre} desde donde estés</h2>
        </div>
      </div>
      <div className="flex flex-col gap-4 p-6">
        <ul className="grid grid-cols-1 gap-2 text-body sm:grid-cols-3">
          <li className="rounded-md bg-surface p-3">Cómo está hoy: pulso, pasos y sueño.</li>
          <li className="rounded-md bg-surface p-3">Aviso inmediato si algo urgente pasa.</li>
          <li className="rounded-md bg-surface p-3">Sin plano ni ubicación exacta: su privacidad primero.</li>
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="lg"
            loading={ocupado}
            onClick={async () => {
              setOcupado(true);
              try {
                await api(`personas/${p.id}/vinculo`, { method: "PATCH", json: { conexion_familia_activa: true } });
                avisar(`Conexión Familia activa. Ya puedes ver cómo está ${nombre}.`);
                onActivar();
              } catch (e) {
                avisar((e as Error).message, "error");
              } finally {
                setOcupado(false);
              }
            }}
          >
            Activar Conexión Familia
          </Button>
          <p className="text-small text-muted">$5.990 al mes · en la demo no se cobra · cancelas cuando quieras</p>
        </div>
      </div>
    </section>
  );
}
