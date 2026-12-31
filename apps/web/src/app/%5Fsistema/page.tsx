"use client";
import { Bell, HeartPulse, Footprints, Droplet, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Alerta, Estado, Persona, PlanCfg, Tendencia } from "@/lib/tipos";
import { IconoApp, Isotipo, Logotipo } from "@/components/marca/marca";
import { TemaBoton } from "@/components/shell/tema-boton";
import { Button } from "@/components/ui/button";
import { Campo, Input, Select, Textarea } from "@/components/ui/campo";
import { Chip, Kbd } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { Tip } from "@/components/ui/tooltip";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { StatusBadge, SeveridadBadge } from "@/components/vesta/status-badge";
import { PersonaAvatar } from "@/components/vesta/persona-avatar";
import { AlertCard } from "@/components/vesta/alertas";
import { MetricTile } from "@/components/vesta/metric-tile";
import { DeviceChip } from "@/components/vesta/device-chip";
import { SyncIndicator, EnVivo } from "@/components/vesta/sync-indicator";
import { ConsentBanner, ConsentToggleRow } from "@/components/vesta/consent";
import { EmptyState } from "@/components/vesta/empty-state";
import { PlanCard } from "@/components/vesta/plan-card";
import { ResidentStrip } from "@/components/vesta/resident-strip";
import { Sparkline } from "@/components/graficos/sparkline";
import { LeyendaUmbrales, TrendChart } from "@/components/graficos/trend-chart";
import { Encabezado } from "@/components/vesta/encabezado";
import { fijarReloj } from "@/lib/reloj";

/* ----------------------------------------------------------------------------- datos de muestra */
const AHORA = Date.parse("2026-12-09T13:00:00Z");
const hace = (min: number) => new Date(AHORA - min * 60_000).toISOString();
const ESTADOS: Estado[] = ["ok", "atencion", "critica", "sin_datos", "sin_monitoreo"];
const NOMBRES = ["Elena Muñoz", "Sergio Lillo", "Rosa González", "Olga Saavedra", "Hilda Sepúlveda"];

function persona(i: number, extra: Partial<Persona> = {}): Persona {
  const [nombres, apellidos] = NOMBRES[i].split(" ");
  return {
    id: `p${i}`,
    organizacion_id: "o",
    org_slug: "demo",
    org_tipo: "ELEAM",
    org_nombre: "Residencia Los Aromos",
    ref: `r0${i}`,
    nombres,
    apellidos,
    nombre_corto: nombres,
    iniciales: `${nombres[0]}${apellidos[0]}`,
    edad: 80 + i,
    habitacion: `H${i + 1}`,
    estado: ESTADOS[i],
    monitoreado: ESTADOS[i] !== "sin_monitoreo",
    alcances: ["vitales", "ubicacion", "alertas", "actividad", "compartir_familia"],
    fc: 72 + i * 6,
    fc_ts: hace(2),
    spo2: 96,
    pasos_hoy: 2140,
    bateria: [82, 64, 41, 12, null][i],
    en_muneca: true,
    ultima_senal: hace(i === 3 ? 95 : 1),
    ultimo_dato: hace(i === 3 ? 95 : 1),
    sin_datos: ESTADOS[i] === "sin_datos",
    latencia_s: 2.1,
    dispositivo: ESTADOS[i] === "sin_monitoreo" ? null : { id: "d", fuente: "gcare_4g", id_externo: "860000000000101", modelo: "G-Care Watch 4G", nombre_fuente: "Reloj SOS 4G", en_lote: false },
    capacidades: {
      fc: { nivel: "si", nota: "Cada 5 min" },
      spo2: { nivel: "parcial", nota: "Puntual, a pedido" },
      sos: { nivel: "si", nota: "Botón lateral" },
      caida: { nivel: "si", nota: "Acelerómetro" },
      gps: { nivel: "si", nota: "GPS + LBS" },
      sueno: { nivel: "no", nota: "No lo mide" },
    },
    ...extra,
  };
}
const PERSONAS = ESTADOS.map((_, i) => persona(i));
const CONSUMO = persona(2, { id: "pc", estado: "ok", dispositivo: { id: "dc", fuente: "health_connect", id_externo: "pixel", modelo: "Pixel Watch 2", nombre_fuente: "Reloj Android", en_lote: true }, datos_hasta: hace(25) });

function alerta(id: string, regla: string, severidad: Alerta["severidad"], extra: Partial<Alerta> = {}): Alerta {
  return {
    id,
    persona_id: "p1",
    organizacion_id: "o",
    persona_nombre: "Sergio Lillo",
    iniciales: "SL",
    habitacion: "H4",
    zona: "H4",
    regla,
    titulo: regla,
    severidad,
    estado: "abierta",
    abierta_en: hace(3),
    actualizada_en: hace(3),
    repeticiones: 1,
    ...extra,
  };
}
const ALERTAS = [
  alerta("a1", "R02_CAIDA", "critica"),
  alerta("a2", "R01_SOS", "critica", { estado: "reconocida", reconocida_por_nombre: "Jessica Morales", reconocida_en: hace(1) }),
  alerta("a3", "R05_FC_ALTA", "atencion", { abierta_en: hace(14), escalada_en: hace(2) }),
  alerta("a4", "R09_BATERIA", "info", { abierta_en: hace(40), persona_nombre: "Olga Saavedra", iniciales: "OS", habitacion: "H3", zona: "H3" }),
];

const serieFc = [70, 72, 74, 71, 69, 73, 78, 84, 96, 108, 112, 104, 92, 84, 78, 74, 72, 70, 71, 73, 75, 74, 72, 71];
const TENDENCIA: Tendencia = {
  metrica: "fc",
  rango: "24h",
  unidad: "bpm",
  puntos: serieFc.map((v, i) => ({ t: new Date(AHORA - (23 - i) * 3600_000).toISOString(), valor: v, min: v - 6, max: v + 7 })),
  resumen: { promedio: 79, min: 63, max: 119, ultimo: 71 },
  umbrales: { alto: 100, bajo: 50 },
  limitado_por_plan: false,
  historial_dias: 30,
  disponible: true,
  autorizado: true,
};
const PASOS: Tendencia = {
  metrica: "pasos",
  rango: "7d",
  unidad: "pasos",
  puntos: [3200, 2800, 4100, 3900, 1200, 3600, 2140].map((v, i) => ({ t: new Date(AHORA - (6 - i) * 86400_000).toISOString(), valor: v })),
  resumen: { promedio: 2991, min: 1200, max: 4100 },
  umbrales: {},
  limitado_por_plan: false,
  historial_dias: 30,
  disponible: true,
  autorizado: true,
};
const PLAN: PlanCfg = { nombre: "ELEAM Base", modo: "ELEAM", precio_clp: 0, precio_texto: "$0", max_residentes: 15, historial_dias: 30 };
const PLAN2: PlanCfg = { nombre: "ELEAM Pro", modo: "ELEAM", precio_clp: 1500, precio_texto: "$1.500 por residente al mes", max_residentes: 60, historial_dias: 365 };

/* ----------------------------------------------------------------------------- tokens */
const COLORES: [string, string[]][] = [
  ["Fondo y aurora", ["fondo-0", "fondo-1", "aurora-1", "aurora-2", "aurora-3", "aurora-alerta"]],
  ["Vidrio", ["bg", "vidrio-flotante", "surface", "surface-2", "campo", "velo", "border", "border-strong"]],
  ["Texto", ["text", "text-muted", "text-subtle"]],
  ["Acento lima", ["accent-50", "accent-100", "accent-200", "accent-300", "accent-500", "accent-600", "accent-700", "on-accent"]],
  ["Estado", ["ok", "ok-bg", "ok-dot", "warn", "warn-bg", "warn-dot", "crit", "crit-bg", "crit-dot", "nodata", "nodata-bg", "info", "info-bg"]],
  ["Gemelo", ["gemelo-fondo", "gemelo-base", "gemelo-muro", "gemelo-filo", "gemelo-capsula", "zona-habitacion", "zona-comun", "zona-enfermeria", "zona-pasillo", "zona-patio", "zona-hall", "gemelo-arbol", "gemelo-crit-piso", "gemelo-warn-piso"]],
  ["Marca", ["marca-cuerpo", "marca-tinta", "marca-mejilla", "marca-boca", "marca-fondo", "marca-halo"]],
];
const TIPOS: [string, string, string][] = [
  ["display", "38/44 · 800 · Atkinson Next", "Saber que están bien"],
  ["h1", "30/36 · 800 · Atkinson Next", "Turno de noche"],
  ["h2", "22/30 · 700 · Atkinson Next", "Alertas recientes"],
  ["h3", "18/26 · 700 · Atkinson Next", "Consentimiento"],
  ["body", "16/24 · 400 · Atkinson Next", "Sergio presionó el botón de ayuda en la Habitación 4."],
  ["small", "14/20 · 400 · Atkinson Next", "Reconocida por Jessica Morales · hace 1 min"],
  ["caption", "13/18 · 500 · Atkinson Next", "Umbrales de ejemplo: ajústalos con el equipo de salud."],
  ["metric", "34/38 · 700 · tabular", "1.358"],
];

function Seccion({ id, titulo, children, nota }: { id: string; titulo: string; children: ReactNode; nota?: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-t`} className="scroll-mt-20 border-t border-border py-10">
      <h2 id={`${id}-t`} className="text-h2 font-semibold">
        {titulo}
      </h2>
      {nota && <p className="mt-1 max-w-2xl text-small text-muted">{nota}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

function Muestra({ nombre }: { nombre: string }) {
  // Lee el valor real del token en el navegador; en el servidor no hay estilos computados.
  const valor = useSyncExternalStore(
    () => () => {},
    () => getComputedStyle(document.documentElement).getPropertyValue(`--${nombre}`).trim(),
    () => "",
  );
  return (
    <div className="flex flex-col gap-1.5">
      <span className="h-14 rounded-md border border-border" style={{ background: `var(--${nombre})` }} />
      <span className="font-mono text-caption">--{nombre}</span>
      <span className="font-mono text-caption text-muted">{valor}</span>
    </div>
  );
}

const SECCIONES = [
  ["marca", "Marca"],
  ["color", "Color"],
  ["tipografia", "Tipografía"],
  ["forma", "Forma y movimiento"],
  ["controles", "Controles"],
  ["estado", "Estado y personas"],
  ["alertas", "Alertas"],
  ["metricas", "Métricas y gráficos"],
  ["dispositivo", "Reloj y sincronización"],
  ["consentimiento", "Consentimiento"],
  ["vacios", "Vacíos y planes"],
] as const;

export default function Sistema() {
  const [seg, setSeg] = useState("24h");
  const [sw, setSw] = useState(true);
  const [dlg, setDlg] = useState(false);
  const [sel, setSel] = useState<string | null>("p1");
  const [tabla, setTabla] = useState(false);
  // Fija el reloj virtual en la hora de muestra para que "hace X min" sea estable en las capturas.
  useEffect(() => fijarReloj(AHORA), []);

  return (
    <div className="min-h-dvh">
      <header className="vidrio-flotante sin-filo sticky top-0 z-30 border-b border-border">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 px-6">
          <Link href="/" aria-label="Vesta Care, inicio" className="inline-flex min-h-11 items-center">
            <Logotipo />
          </Link>
          <span className="rounded-md bg-surface-2 px-2.5 py-1 font-mono text-caption text-muted">/_sistema</span>
          <TemaBoton className="ml-auto" />
        </div>
      </header>
      <div className="mx-auto grid grid-cols-1 max-w-[1200px] gap-10 px-6 lg:grid-cols-[180px_minmax(0,1fr)]">
        <nav aria-label="Secciones" className="sticky top-16 hidden self-start py-10 lg:block">
          <ul className="flex flex-col gap-1 text-small">
            {SECCIONES.map(([id, t]) => (
              <li key={id}>
                <a href={`#${id}`} className="block rounded-md px-2 py-1.5 text-muted hover:bg-surface-2 hover:text-text">
                  {t}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <main id="contenido" className="min-w-0 pb-24">
          <Encabezado
            className="mb-0 pt-10"
            titulo="Sistema de diseño"
            descripcion="Catálogo vivo de Vesta Care: tokens, componentes y todos sus estados. Lo que ves aquí es exactamente lo que usa la app."
          />

          <Seccion id="marca" titulo="Marca" nota="“La casa que conversa”, de la dirección de marca del equipo (rama main): una casa con forma de globo de diálogo y una cara tranquila, el hogar que avisa. Aquí va en lima “brote” sobre bosque, con Atkinson Hyperlegible Next 800 y “Care” en lima.">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
              <div className="vidrio flex flex-wrap items-center gap-8 rounded-xl border border-border bg-bg p-6">
                <Logotipo tamano="lg" />
                <Logotipo />
                <Logotipo tamano="sm" />
                <div className="flex items-end gap-3" aria-label="Símbolo a 64, 32 y 16 px">
                  <Isotipo className="size-16" titulo="Símbolo Vesta" />
                  <Isotipo className="size-8" />
                  <Isotipo className="size-4" />
                </div>
              </div>
              <figure className="vidrio flex items-center gap-4 rounded-xl border border-border bg-bg p-6">
                <IconoApp className="size-24 rounded-[22px] shadow-2" titulo="Ícono de app" />
                <figcaption className="max-w-40 text-small text-muted">Ícono de app: bosque con halo y el símbolo al centro.</figcaption>
              </figure>
            </div>
          </Seccion>

          <Seccion id="color" titulo="Color" nota="Bosque casi negro con una aurora fija, vidrio verde translúcido y detalles en lima brillante. Los estados brillan sobre lo oscuro y nunca van solos: siempre llevan ícono y texto. Los contrastes se prueban en el peor punto de la aurora.">
            <div className="flex flex-col gap-8">
              {COLORES.map(([grupo, nombres]) => (
                <div key={grupo}>
                  <h3 className="mb-3 text-h3 font-semibold">{grupo}</h3>
                  <div className="grid grid-cols-3 gap-4 sm:grid-cols-5 lg:grid-cols-6">
                    {nombres.map((n) => (
                      <Muestra key={n} nombre={n} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Seccion>

          <Seccion id="tipografia" titulo="Tipografía" nota="Atkinson Hyperlegible Next en todo (la tipografía de la dirección de marca, diseñada por el Braille Institute para baja visión): letras que no se confunden (I/l/1, 0/O). Cuerpo mínimo 16 px.">
            <dl className="vidrio flex flex-col divide-y divide-border rounded-xl border border-border bg-bg">
              {TIPOS.map(([k, meta, ej]) => (
                <div key={k} className="grid grid-cols-1 gap-2 px-5 py-4 sm:grid-cols-[160px_minmax(0,1fr)] sm:items-baseline">
                  <dt>
                    <span className="font-mono text-small">text-{k}</span>
                    <span className="block text-caption text-muted">{meta}</span>
                  </dt>
                  <dd className={`text-${k} ${k === "display" || k === "h1" ? "font-display font-extrabold" : k.startsWith("h") ? "font-display font-bold" : ""} ${k === "metric" ? "tnum font-bold" : ""}`}>{ej}</dd>
                </div>
              ))}
            </dl>
          </Seccion>

          <Seccion id="forma" titulo="Forma y movimiento" nota="Radios 10/14/20/28 px, sombras profundas con un filo de luz, dos curvas: --ease para todo y --ease-resorte para lo que aparece (diálogos, menús, botones al presionar). El pulso de 1,6 s solo existe para lo urgente; con movimiento reducido queda un anillo fijo.">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {["sm", "md", "lg", "xl"].map((r) => (
                <div key={r} className={`grid h-24 place-items-center border border-border bg-bg font-mono text-caption rounded-${r}`}>
                  rounded-{r}
                </div>
              ))}
              <div className="grid h-24 place-items-center rounded-lg bg-bg font-mono text-caption shadow-1">shadow-1</div>
              <div className="grid h-24 place-items-center rounded-lg bg-bg font-mono text-caption shadow-2">shadow-2</div>
              <div className="grid h-24 place-items-center rounded-lg bg-bg font-mono text-caption shadow-focus">shadow-focus</div>
              <div className="grid h-24 place-items-center rounded-lg bg-bg">
                <PersonaAvatar iniciales="SL" estado="critica" tamano="lg" />
              </div>
            </div>
          </Seccion>

          <Seccion id="controles" titulo="Controles" nota="Objetivos táctiles ≥ 44 px (52 px en Familia). Foco visible con un anillo del color de acento.">
            <div className="flex flex-col gap-6">
              <div className="flex flex-wrap items-center gap-3">
                <Button>Reconocer</Button>
                <Button variant="secondary">Ver ficha</Button>
                <Button variant="ghost">Cancelar</Button>
                <Button variant="danger-soft">Revocar todo</Button>
                <Button variant="link">Ver historial</Button>
                <Button loading>Guardando</Button>
                <Button disabled>Deshabilitado</Button>
                <Button size="icon" aria-label="Agregar">
                  <Plus aria-hidden />
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm">Pequeño</Button>
                <Button>Mediano</Button>
                <Button size="lg">Grande · Familia</Button>
              </div>
              <div className="grid grid-cols-1 max-w-2xl gap-4 sm:grid-cols-2">
                <Campo etiqueta="Nombre" ayuda="Como aparece en el turno.">
                  {(p) => <Input {...p} defaultValue="Sergio Lillo" />}
                </Campo>
                <Campo etiqueta="Correo" error="Escribe un correo válido.">
                  {(p) => <Input {...p} defaultValue="sergio@" />}
                </Campo>
                <Campo etiqueta="Tipo de reloj">
                  {(p) => (
                    <Select {...p}>
                      <option>Reloj SOS 4G</option>
                      <option>Reloj Android</option>
                    </Select>
                  )}
                </Campo>
                <Campo etiqueta="Nota de resolución">{(p) => <Textarea {...p} rows={2} defaultValue="Se levantó sola al baño." />}</Campo>
              </div>
              <div className="flex flex-wrap items-center gap-6">
                <Segmented etiqueta="Rango" valor={seg} onChange={setSeg} opciones={[{ valor: "24h", texto: "24 h" }, { valor: "7d", texto: "7 días" }, { valor: "30d", texto: "30 días" }]} />
                <label className="flex items-center gap-3 text-body">
                  <Switch checked={sw} onCheckedChange={setSw} /> Avisarme de alertas urgentes
                </label>
                <Tip texto="Tooltip con retraso de 300 ms">
                  <Button variant="secondary" size="icon" aria-label="Notificaciones">
                    <Bell aria-hidden />
                  </Button>
                </Tip>
                <Button variant="secondary" onClick={() => setDlg(true)}>
                  Abrir diálogo
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Chip>Riesgo de caída</Chip>
                <Chip>Riesgo de fuga</Chip>
                <Kbd>Esc</Kbd>
                <Kbd>←↑→↓</Kbd>
              </div>
            </div>
            <Dialog open={dlg} onOpenChange={setDlg}>
              <DialogContent titulo="¿Resolver la alerta?" descripcion="Sergio Lillo · Posible caída">
                <p className="text-body text-muted">Los diálogos atrapan el foco, cierran con Esc y devuelven el foco al botón que los abrió.</p>
                <div className="mt-6 flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setDlg(false)}>
                    Cancelar
                  </Button>
                  <Button onClick={() => setDlg(false)}>Resolver</Button>
                </div>
              </DialogContent>
            </Dialog>
          </Seccion>

          <Seccion id="estado" titulo="Estado y personas" nota="Cinco estados, cada uno con color, ícono y texto. Sin datos usa contorno punteado; sin monitoreo, candado.">
            <div className="flex flex-col gap-6">
              <div className="flex flex-wrap gap-3">
                {ESTADOS.map((e) => (
                  <StatusBadge key={e} estado={e} />
                ))}
              </div>
              <div className="flex flex-wrap gap-3">
                <SeveridadBadge severidad="critica" />
                <SeveridadBadge severidad="atencion" />
                <SeveridadBadge severidad="info" />
              </div>
              <div className="flex flex-wrap items-end gap-6">
                {PERSONAS.map((p) => (
                  <div key={p.id} className="flex flex-col items-center gap-2">
                    <PersonaAvatar iniciales={p.iniciales} estado={p.estado} tamano="lg" />
                    <span className="text-caption text-muted">{p.estado}</span>
                  </div>
                ))}
                {(["sm", "md", "lg", "xl"] as const).map((t) => (
                  <PersonaAvatar key={t} iniciales="RG" estado="ok" tamano={t} />
                ))}
              </div>
              <div className="vidrio rounded-xl border border-border bg-bg p-3">
                <ResidentStrip personas={PERSONAS} seleccionada={sel} onSeleccionar={(p) => setSel(p.id)} />
              </div>
            </div>
          </Seccion>

          <Seccion id="alertas" titulo="Alertas" nota="Barra de severidad de 4 px, persona y lugar primero. Reconocida baja a texto atenuado (no opacidad, para mantener AA).">
            <div className="grid max-w-xl gap-2">
              {ALERTAS.map((a) => (
                <AlertCard key={a.id} alerta={a} puedeGestionar={false} />
              ))}
            </div>
          </Seccion>

          <Seccion id="metricas" titulo="Métricas y gráficos" nota="Una serie por gráfico, línea de 2 px, banda mín–máx al 10 %, rango esperado en gris y puntos fuera de rango en color de estado con anillo. Todo gráfico tiene vista de tabla.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricTile etiqueta="Pulso" icono={HeartPulse} valor={72} unidad="bpm" ts={hace(2)} serie={serieFc} />
              <MetricTile etiqueta="Oxígeno" icono={Droplet} valor="—" noDisponible="No lo mide este reloj" />
              <MetricTile etiqueta="Pasos hoy" icono={Footprints} valor="2.140" serie={[3200, 2800, 4100, 3900, 1200, 3600, 2140]} aviso={<span>Últimos 7 días</span>} />
              <MetricTile etiqueta="Pulso" icono={HeartPulse} valor={112} unidad="bpm" ts={hace(1)} aviso={<span className="font-medium text-warn">Fuera de rango</span>} grande />
            </div>
            <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="vidrio rounded-xl border border-border bg-bg p-5">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-h3 font-semibold">Pulso · 24 h</h3>
                  <Button size="sm" variant="ghost" onClick={() => setTabla((t) => !t)} aria-pressed={tabla}>
                    {tabla ? "Ver gráfico" : "Ver tabla"}
                  </Button>
                </div>
                <TrendChart datos={TENDENCIA} tabla={tabla} />
                <LeyendaUmbrales className="mt-2" />
              </div>
              <div className="vidrio rounded-xl border border-border bg-bg p-5">
                <h3 className="mb-2 text-h3 font-semibold">Pasos · 7 días</h3>
                <TrendChart datos={PASOS} />
              </div>
            </div>
            <div className="mt-6 flex items-center gap-6">
              <Sparkline valores={serieFc} etiqueta="Pulso últimas 24 h" />
              <Sparkline valores={[3200, 2800, 4100, 3900, 1200, 3600, 2140]} etiqueta="Pasos 7 días" />
            </div>
          </Seccion>

          <Seccion id="dispositivo" titulo="Reloj y sincronización" nota="4G muestra “En vivo”; los relojes de consumo muestran cuándo sincronizaron, porque sus datos llegan en lote.">
            <div className="flex flex-wrap items-center gap-6">
              <EnVivo />
              <EnVivo estado="reconectando" />
              <SyncIndicator persona={CONSUMO} />
              <SyncIndicator persona={PERSONAS[3]} />
              <DeviceChip persona={PERSONAS[0]} />
              <DeviceChip persona={PERSONAS[3]} />
            </div>
          </Seccion>

          <Seccion id="consentimiento" titulo="Consentimiento" nota="Cada permiso explica qué es y da un ejemplo concreto. Lo no autorizado no se guarda.">
            <div className="vidrio max-w-2xl divide-y divide-border rounded-xl border border-border bg-bg px-5">
              <ConsentToggleRow alcance="vitales" activo onChange={() => {}} />
              <ConsentToggleRow alcance="ubicacion" activo={false} onChange={() => {}} />
              <ConsentToggleRow alcance="compartir_familia" activo onChange={() => {}} disabled />
            </div>
            <ConsentBanner className="mt-4 max-w-2xl">Ubicación no autorizada por la persona. Vesta descarta esas posiciones al llegar.</ConsentBanner>
          </Seccion>

          <Seccion id="vacios" titulo="Vacíos y planes">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="vidrio rounded-xl border border-border bg-bg">
                <EmptyState titulo="Todo en calma por ahora">12 residentes con señal · 1 sin monitoreo</EmptyState>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <PlanCard plan={PLAN} actual rasgos={["Hasta 15 residentes", "Gemelo 2.5D", "Bitácora CSV"]} destacado="Gratis para siempre." />
                <PlanCard plan={PLAN2} rasgos={["Hasta 60 residentes", "Gemelo 3D", "Beacons por zona"]} />
              </div>
            </div>
          </Seccion>
        </main>
      </div>
    </div>
  );
}
