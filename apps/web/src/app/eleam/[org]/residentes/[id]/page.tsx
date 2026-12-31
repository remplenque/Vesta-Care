"use client";
import { ArrowLeft, BatteryMedium, Droplet, Footprints, HeartPulse, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useFicha, useTendencia } from "@/lib/consultas";
import { ALCANCE, fecha, marcaCuidado, lugares, nombreZona, num, textoSenal } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import { useVivo } from "@/lib/vivo";
import { Pagina } from "@/components/vesta/encabezado";
import { PersonaAvatar } from "@/components/vesta/persona-avatar";
import { StatusBadge } from "@/components/vesta/status-badge";
import { DeviceChip } from "@/components/vesta/device-chip";
import { MetricTile } from "@/components/vesta/metric-tile";
import { TrendPanel } from "@/components/vesta/trend-panel";
import { Timeline } from "@/components/vesta/timeline";
import { AlertCard } from "@/components/vesta/alertas";
import { ConsentBanner } from "@/components/vesta/consent";
import { SyncIndicator } from "@/components/vesta/sync-indicator";
import { EmptyState } from "@/components/vesta/empty-state";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/card";

export default function Ficha() {
  const { org, id } = useParams<{ org: string; id: string }>();
  const ahora = useAhora(15000);
  const vivo = useVivo((s) => s.personas[id]);
  const plano = useVivo((s) => s.plano);
  const { data: ficha, error } = useFicha(id);
  const fc = useTendencia(id, "fc", "24h", !!vivo?.monitoreado);
  const spo2 = useTendencia(id, "spo2", "24h", !!vivo?.monitoreado);
  const pasos = useTendencia(id, "pasos", "24h", !!vivo?.monitoreado);
  const p = vivo ?? ficha;
  if (!p && error)
    return (
      <Pagina>
        <EmptyState
          como="h1"
          titulo="No pudimos abrir esta ficha"
          accion={
            <Button asChild variant="secondary">
              <Link href={`/eleam/${org}/residentes`}>Ver residentes</Link>
            </Button>
          }
        >
          {error.message}
        </EmptyState>
      </Pagina>
    );
  if (!p) return <Pagina><div className="h-96 rounded-xl bg-bg" aria-busy="true" /></Pagina>;
  const cap = p.capacidades ?? {};
  const serie = (d?: { puntos: { valor: number }[] }) => d?.puntos.map((x) => x.valor);
  const sinVitales = p.monitoreado && !p.alcances.includes("vitales");
  const fueraFc = p.fc != null && ficha && (p.fc > ficha.umbrales.fc_alta_bpm || p.fc < ficha.umbrales.fc_baja_bpm);
  return (
    <Pagina>
      <Link href={`/eleam/${org}/residentes`} className="mb-4 inline-flex h-9 max-sm:h-11 items-center gap-1.5 rounded-md text-small text-muted hover:text-text">
        <ArrowLeft aria-hidden className="size-4" /> Residentes
      </Link>
      <header className="mb-6 flex flex-wrap items-center gap-4">
        <PersonaAvatar iniciales={p.iniciales} estado={p.estado} tamano="xl" />
        <div className="min-w-0 flex-[1_1_10rem]">
          <h1 className="text-h1 font-bold">
            {p.nombres} {p.apellidos}
          </h1>
          <p className="mt-0.5 text-body text-muted">
            {p.edad} años · {p.habitacion ? `${nombreZona(lugares(plano), p.habitacion)}${p.cama ? `, cama ${p.cama}` : ""}` : "Sin habitación"} {p.movilidad && `· ${p.movilidad}`}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge estado={p.estado} />
            {p.flags?.map((f) => (
              <Chip key={f}>{marcaCuidado(f, true)}</Chip>
            ))}
            <SyncIndicator persona={p} />
          </div>
        </div>
        <DeviceChip persona={p} />
      </header>

      {!p.monitoreado && (
        <ConsentBanner className="mb-6">
          Sin consentimiento vigente: Vesta no guarda datos de su reloj. Puedes registrarlo en{" "}
          <Link className="font-medium text-accent-700 underline" href={`/eleam/${org}/registro?ver=consentimientos&persona=${p.id}`}>
            Consentimientos
          </Link>
          .
        </ConsentBanner>
      )}
      {p.monitoreado && !p.alcances.includes("vitales") && <ConsentBanner className="mb-6">Signos vitales no autorizados por la persona.</ConsentBanner>}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile
          etiqueta="Pulso"
          icono={HeartPulse}
          valor={num(p.fc)}
          unidad="bpm"
          ts={p.fc_ts}
          serie={serie(fc.data)}
          noAutorizado={sinVitales}
          noDisponible={cap.fc?.nivel === "no" ? cap.fc.nota : null}
          aviso={fueraFc ? <span className="font-medium text-warn">Fuera de rango</span> : undefined}
        />
        <MetricTile
          etiqueta="Oxígeno"
          icono={Droplet}
          valor={num(p.spo2)}
          unidad="%"
          ts={p.spo2_ts}
          serie={serie(spo2.data)}
          noAutorizado={sinVitales}
          noDisponible={cap.spo2?.nivel === "no" ? cap.spo2.nota : null}
        />
        <MetricTile etiqueta="Pasos hoy" icono={Footprints} valor={num(p.pasos_hoy)} serie={serie(pasos.data)} noAutorizado={p.monitoreado && !p.alcances.includes("actividad")} noDisponible={cap.pasos?.nivel === "no" ? cap.pasos.nota : null} />
        <MetricTile
          etiqueta="Batería"
          icono={BatteryMedium}
          valor={p.bateria != null ? p.bateria : "—"}
          unidad="%"
          ts={p.ultima_senal}
          aviso={
            !p.dispositivo ? (
              <span>Sin reloj</span>
            ) : p.en_muneca === false ? (
              <span className="text-warn">Fuera de la muñeca</span>
            ) : p.en_muneca ? (
              <span>En la muñeca</span>
            ) : undefined
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          {p.monitoreado && <TrendPanel personaId={id} capacidades={p.capacidades} rangos={["24h", "7d", "30d"]} />}
          {ficha?.alertas_recientes?.length ? (
            <section aria-labelledby="alertas-rec">
              <h2 id="alertas-rec" className="mb-3 text-h3 font-semibold">
                Alertas recientes
              </h2>
              <ul className="flex flex-col gap-2">
                {ficha.alertas_recientes.slice(0, 5).map((a) => (
                  <li key={a.id}>
                    <AlertCard alerta={a} zonas={lugares(plano) ?? undefined} compacta />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
        <aside className="flex flex-col gap-4">
          <section className="vidrio rounded-xl border border-border bg-bg p-4 shadow-1" aria-labelledby="ev-titulo">
            <h2 id="ev-titulo" className="mb-3 text-h3 font-semibold">
              Eventos
            </h2>
            <Timeline personaId={id} zonas={lugares(plano) ?? undefined} limite={8} />
          </section>
          <section className="vidrio rounded-xl border border-border bg-bg p-4 shadow-1" aria-labelledby="co-titulo">
            <h2 id="co-titulo" className="mb-2 flex items-center gap-2 text-h3 font-semibold">
              <ShieldCheck aria-hidden className="size-5 stroke-[1.75] text-accent-500" /> Consentimiento
            </h2>
            {ficha?.consentimiento ? (
              <>
                <p className="text-small text-muted">
                  Otorgó{" "}
                  {ficha.consentimiento.otorgado_por === "persona"
                    ? "la persona"
                    : `${ficha.consentimiento.representante?.nombre} (${ficha.consentimiento.representante?.parentesco})`}{" "}
                  · desde el {fecha(ficha.consentimiento.vigente_desde)}
                </p>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {ficha.consentimiento.alcances.map((a) => (
                    <li key={a}>
                      <Chip>{ALCANCE[a]?.titulo ?? a}</Chip>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-small text-muted">Sin consentimiento vigente.</p>
            )}
            <Link href={`/eleam/${org}/registro?ver=consentimientos&persona=${id}`} className="mt-2 inline-flex min-h-11 items-center text-small font-medium text-accent-700 hover:underline">
              Ver historial y editar
            </Link>
          </section>
          <section className="vidrio rounded-xl border border-border bg-bg p-4 shadow-1" aria-labelledby="fa-titulo">
            <h2 id="fa-titulo" className="mb-3 text-h3 font-semibold">
              Familiares vinculados
            </h2>
            {ficha?.vinculos?.length ? (
              <ul className="flex flex-col gap-3">
                {ficha.vinculos.map((v) => (
                  <li key={v.usuario_id} className="flex items-center gap-3">
                    <span className="grid size-9 place-items-center rounded-full bg-accent-100 text-accent-700">
                      <UserRound aria-hidden className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-small font-medium">{v.nombre}</span>
                      <span className="block text-caption text-muted">{v.parentesco}</span>
                    </span>
                    <span className={v.conexion_familia_activa ? "text-caption font-medium text-ok" : "text-caption text-muted"}>
                      {v.conexion_familia_activa ? "Conexión Familia activa" : "Sin Conexión Familia"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-small text-muted">Nadie de la familia está vinculado todavía.</p>
            )}
          </section>
          {p.dispositivo && <p className="text-caption text-muted">{p.ultima_senal ? `Última señal ${textoSenal(p, ahora)}` : "Esperando la primera señal del reloj"}</p>}
        </aside>
      </div>
    </Pagina>
  );
}
