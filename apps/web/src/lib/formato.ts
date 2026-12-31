// Formato es-CL. La hora que se muestra es siempre la del reloj virtual de la API (no la del navegador).
import type { Alcance, Estado, Fuente, Persona, Plano, Severidad, Zona } from "./tipos";

const TZ = "America/Santiago";

const fmtHora = new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
const fmtFecha = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", timeZone: TZ });
const fmtFechaHora = new Intl.DateTimeFormat("es-CL", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: TZ,
});
const fmtDia = new Intl.DateTimeFormat("es-CL", { weekday: "short", day: "numeric", timeZone: TZ });
const fmtNum = new Intl.NumberFormat("es-CL");

export const hora = (iso?: string | null) => (iso ? fmtHora.format(new Date(iso)) : "—");
export const fecha = (iso?: string | null) => (iso ? fmtFecha.format(new Date(iso)) : "—");
export const fechaHora = (iso?: string | null) => (iso ? fmtFechaHora.format(new Date(iso)) : "—");
export const dia = (iso?: string | null) => (iso ? fmtDia.format(new Date(iso)) : "—");
export const num = (n?: number | null, dec = 0) =>
  n == null ? "—" : dec ? n.toLocaleString("es-CL", { maximumFractionDigits: dec }) : fmtNum.format(Math.round(n));
export const clp = (n: number) => `$${fmtNum.format(n)}`;

/** "hace 2 min", "hace 3 h", "ahora". `ahora` es el instante del reloj virtual. */
export function hace(iso: string | null | undefined, ahora: number): string {
  if (!iso) return "sin datos";
  if (!ahora) return "";
  const s = Math.max(0, (ahora - new Date(iso).getTime()) / 1000);
  if (s < 45) return "ahora";
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h${m % 60 >= 10 && h < 6 ? ` ${m % 60} min` : ""}`;
  const d = Math.floor(h / 24);
  return d === 1 ? "ayer" : `hace ${d} días`;
}

/** Cuándo habló por última vez su reloj, también cuando no tiene o recién se lo pusieron. */
export function textoSenal(p: Pick<Persona, "dispositivo" | "ultima_senal">, ahora: number): string {
  if (!p.dispositivo) return "Sin reloj";
  return p.ultima_senal ? hace(p.ultima_senal, ahora) : "Esperando la primera señal";
}

export const minutosDesde = (iso: string | null | undefined, ahora: number) =>
  iso ? Math.max(0, Math.round((ahora - new Date(iso).getTime()) / 60000)) : null;

export function duracionSueno(min?: number | null) {
  if (min == null) return "—";
  const total = Math.round(min); // antes de separar: 479,6 min son 8 h, no "7 h 60 min"
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export const SEVERIDAD: Record<Severidad, { etiqueta: string; orden: number }> = {
  critica: { etiqueta: "Urgente", orden: 0 },
  atencion: { etiqueta: "Atención", orden: 1 },
  info: { etiqueta: "Aviso", orden: 2 },
};

/** Texto humano por regla: primero el hecho; la acción la ponen los botones. */
export const REGLA: Record<string, { corto: string; familia: string }> = {
  R01_SOS: { corto: "Pidió ayuda (SOS)", familia: "Presionó el botón de ayuda" },
  R02_CAIDA: { corto: "Posible caída", familia: "El reloj detectó una posible caída" },
  R03_FUGA: { corto: "Salió de la residencia", familia: "Salió de la residencia" },
  R04_SALIDA: { corto: "Salió de casa", familia: "Salió de casa" },
  R05_FC_ALTA: { corto: "Pulso alto sostenido", familia: "Su pulso estuvo alto por más de 10 min" },
  R06_FC_BAJA: { corto: "Pulso bajo sostenido", familia: "Su pulso estuvo bajo por más de 10 min" },
  R07_SPO2_BAJA: { corto: "Oxígeno bajo", familia: "Su oxígeno en sangre está más bajo de lo habitual" },
  R08_SIN_DATOS: { corto: "Sin señal del reloj", familia: "No recibimos datos del reloj" },
  R09_BATERIA: { corto: "Batería baja", familia: "Al reloj le queda poca batería" },
  R10_FUERA_MUNECA_NOCHE: { corto: "Reloj fuera de la muñeca", familia: "No lleva puesto el reloj esta noche" },
  R11_INACTIVIDAD: { corto: "Sin movimiento en la mañana", familia: "No registró pasos esta mañana" },
};

export const ALCANCE: Record<Alcance, { titulo: string; explica: string; ejemplo: string }> = {
  vitales: {
    titulo: "Signos vitales",
    explica: "Pulso, oxígeno en sangre y sueño que mide el reloj.",
    ejemplo: "La enfermera ve que el pulso subió a 125 durante la siesta.",
  },
  ubicacion: {
    titulo: "Ubicación",
    explica: "En qué zona está, o si salió de la residencia o de la casa.",
    ejemplo: "La cuidadora de turno ve que está en el comedor. La familia solo ve “En la residencia”.",
  },
  alertas: {
    titulo: "Alertas de emergencia",
    explica: "Botón SOS y detección de caídas.",
    ejemplo: "Si el reloj detecta una caída, avisa al equipo de turno al instante.",
  },
  actividad: {
    titulo: "Actividad",
    explica: "Pasos del día y si lleva puesto el reloj.",
    ejemplo: "La familia ve que hoy caminó 3.200 pasos.",
  },
  compartir_familia: {
    titulo: "Compartir con la familia",
    explica: "Que los familiares vinculados vean su estado y las alertas urgentes.",
    ejemplo: "Su hija recibe un aviso si hay una caída, pero no ve el plano ni la ubicación exacta.",
  },
};

export const FUENTE: Record<Fuente, { nombre: string; tipo: "4g" | "consumo" }> = {
  gcare_4g: { nombre: "Reloj SOS 4G", tipo: "4g" },
  generic_4g: { nombre: "Reloj 4G genérico", tipo: "4g" },
  health_connect: { nombre: "Reloj Android", tipo: "consumo" },
  healthkit: { nombre: "Apple Watch", tipo: "consumo" },
};

export const ESTADO_TEXTO: Record<Estado, string> = {
  ok: "Bien",
  atencion: "Atención",
  critica: "Urgente",
  sin_datos: "Sin datos",
  sin_monitoreo: "Sin monitoreo",
};

export const ROL_TEXTO: Record<string, string> = {
  director: "Dirección",
  enfermero: "Enfermería",
  cuidador: "Cuidador/a",
  cuidador_principal: "Cuidador/a principal",
  cuidador_secundario: "Cuidador/a",
  familiar_vinculado: "Familiar vinculado",
};

export const TURNO_TEXTO: Record<string, string> = { dia: "Turno día", noche: "Turno noche", tarde: "Turno tarde" };

/** Lugares con nombre de un plano: las zonas y lo de afuera (el patio), donde un beacon también puede ver a alguien. */
export const lugares = (plano?: Plano | null) => plano && [...plano.zonas, ...(plano.exterior ?? [])];

export type Lugar = Pick<Zona, "id" | "nombre">;

export function nombreZona(zonas: Lugar[] | null | undefined, id?: string | null) {
  if (!id) return null;
  if (id === "fuera") return "Fuera de la residencia";
  if (id === "casa") return "En casa";
  return zonas?.find((z) => z.id === id)?.nombre ?? id;
}

/** "En Habitación 4", "En casa", "Fuera de la residencia": dónde está, como frase completa. */
export function enZona(zonas: Lugar[] | null | undefined, id?: string | null) {
  if (!id) return null;
  if (id === "fuera" || id === "casa") return nombreZona(zonas, id);
  return `En ${nombreZona(zonas, id)}`;
}

export const saludo = (horaLocal: number) =>
  horaLocal < 12 && horaLocal >= 5 ? "Buenos días" : horaLocal < 20 && horaLocal >= 12 ? "Buenas tardes" : "Buenas noches";

export function horaLocalNum(isoUtc: string) {
  return Number(new Intl.DateTimeFormat("es-CL", { hour: "numeric", hour12: false, timeZone: TZ }).format(new Date(isoUtc)));
}

const FLAG: Record<string, string> = { riesgo_caida: "riesgo de caída", riesgo_fuga: "riesgo de fuga" };
/** Marca de cuidado en palabras: "riesgo de caída". `mayuscula` para cuando va sola (una etiqueta). */
export function marcaCuidado(f: string, mayuscula = false) {
  const t = FLAG[f] ?? f.replaceAll("_", " ");
  return mayuscula ? t[0].toUpperCase() + t.slice(1) : t;
}

export const primerNombre = (n: string) => n.split(" ")[0];
