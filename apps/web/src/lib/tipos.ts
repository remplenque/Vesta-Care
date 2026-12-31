// Tipos de la API de Vesta (espejo de apps/api/vesta/live/estado.py y routers/*).

export type Estado = "ok" | "atencion" | "critica" | "sin_datos" | "sin_monitoreo";
export type Severidad = "info" | "atencion" | "critica";
export type EstadoAlerta = "abierta" | "reconocida" | "resuelta";
export type TipoOrg = "ELEAM" | "FAMILIA";
export type Fuente = "gcare_4g" | "generic_4g" | "health_connect" | "healthkit";
export type Alcance = "vitales" | "ubicacion" | "alertas" | "actividad" | "compartir_familia";
export type Rol =
  | "director"
  | "enfermero"
  | "cuidador"
  | "cuidador_principal"
  | "cuidador_secundario"
  | "familiar_vinculado";

export interface Sitio {
  id: string;
  nombre: string;
  comuna?: string;
  lat: number;
  lon: number;
  geocerca: { tipo: string; radio_m: number };
}

export interface Org {
  id: string;
  slug: string;
  tipo: TipoOrg;
  nombre: string;
  plan: string;
  sitio?: Sitio | null;
}

export interface Permisos {
  ver_gemelo: boolean;
  ver_ubicacion_exacta: boolean;
  gestionar_alertas: boolean;
  editar_plano: boolean;
  gestionar_dispositivos: boolean;
  gestionar_consentimiento: boolean;
  invitar: boolean;
  trasladar: boolean;
  ver_auditoria: boolean;
  exportar: boolean;
}

export interface Membresia {
  org: Org;
  rol: Rol;
  puede: Permisos;
}

export interface Vinculo {
  org: Org;
  persona_id: string;
  persona_nombre: string;
  iniciales?: string;
  visibilidad?: string;
  parentesco?: string;
  conexion_familia_activa: boolean;
  recibe_criticas: boolean;
  puede?: Permisos;
}

export interface Yo {
  id: string;
  nombre: string;
  email: string;
  turno: string | null;
  membresias: Membresia[];
  vinculos: Vinculo[];
  destino: string;
}

export interface UsuarioDemo {
  id: string;
  nombre: string;
  email: string;
  turno: string | null;
  roles: {
    rol: Rol;
    org: string;
    org_slug: string;
    org_tipo: TipoOrg;
    persona?: string;
    conexion_familia_activa?: boolean;
  }[];
}

export interface Capacidad {
  nivel: "si" | "no" | "parcial";
  nota: string;
}

export interface DispositivoResumen {
  id: string;
  fuente: Fuente;
  id_externo: string;
  modelo: string;
  nombre_fuente: string;
  en_lote: boolean;
}

export interface Persona {
  id: string;
  organizacion_id: string;
  org_slug: string;
  org_tipo: TipoOrg;
  org_nombre: string;
  ref: string;
  nombres: string;
  apellidos: string;
  nombre_corto: string;
  iniciales: string;
  edad: number;
  movilidad?: string;
  flags?: string[];
  habitacion?: string | null;
  cama?: string | null;
  estado: Estado;
  monitoreado: boolean;
  alcances: Alcance[];
  ubicacion_autorizada?: boolean;
  ubicacion_resumen?: "en_residencia" | "fuera" | "en_casa" | "afuera" | null;
  afuera_desde?: string | null;
  zona?: string | null;
  lat?: number | null;
  lon?: number | null;
  fc?: number | null;
  fc_ts?: string | null;
  spo2?: number | null;
  spo2_ts?: string | null;
  pasos_hoy?: number | null;
  sueno_min?: number | null;
  sueno_ts?: string | null;
  bateria?: number | null;
  en_muneca?: boolean | null;
  ultima_senal?: string | null;
  ultimo_dato?: string | null;
  latencia_s?: number | null;
  sin_datos?: boolean;
  datos_hasta?: string | null;
  dispositivo?: DispositivoResumen | null;
  alertas_activas?: string[];
  /** Título de la alerta más grave. La alerta completa está en el estado en vivo: `alertaPrincipal()`. */
  alerta_principal?: string | null;
  capacidades?: Record<string, Capacidad>;
  bloqueo?: "conexion_inactiva" | "sin_permiso";
  /** Solo con `bloqueo`: quien mira es su representante y puede volver a otorgar el permiso. */
  es_representante?: boolean;
}

export interface Alerta {
  id: string;
  persona_id: string;
  organizacion_id: string;
  persona_nombre: string;
  iniciales: string;
  habitacion?: string | null;
  regla: string;
  titulo: string;
  severidad: Severidad;
  estado: EstadoAlerta;
  abierta_en: string;
  /** Desde cuándo espera respuesta: cambia si empeora o se repite después de reconocida. */
  pide_atencion_desde?: string;
  actualizada_en: string;
  reconocida_por?: string | null;
  reconocida_por_nombre?: string | null;
  reconocida_en?: string | null;
  resuelta_por_nombre?: string | null;
  resuelta_en?: string | null;
  tipo_resolucion?: "falsa_alarma" | "atendida" | "derivada" | "automatica" | null;
  nota_resolucion?: string | null;
  zona?: string | null;
  escalada_en?: string | null;
  repeticiones: number;
  detalle?: Record<string, unknown>;
}

export interface Zona {
  id: string;
  nombre: string;
  tipo: "habitacion" | "comedor" | "estar" | "enfermeria" | "banos" | "pasillo" | "hall" | "patio";
  piso: string;
  x: number;
  y: number;
  w: number;
  h: number;
  camas?: string[];
}

export interface Plano {
  version: number;
  pisos: { id: string; nombre: string; altura_m: number }[];
  zonas: Zona[];
  beacons?: { id: string; zona: string }[];
  exterior?: { id: string; nombre: string; x: number; y: number; w: number; h: number }[];
}

export interface Umbrales {
  fc_alta_bpm: number;
  fc_baja_bpm: number;
  spo2_atencion_pct: number;
  spo2_critica_pct: number;
  sin_datos_min_4g: number;
  sin_datos_min_consumo: number;
  bateria_info_pct: number;
  bateria_atencion_pct: number;
}

export interface Snapshot {
  t: "snapshot";
  org: Org;
  rol: Rol;
  ahora: string;
  plano: Plano | null;
  personas: Persona[];
  alertas_abiertas: Alerta[];
  umbrales: Umbrales;
}

export interface Consentimiento {
  id: string;
  version: number;
  otorgado_por: "persona" | "representante";
  representante?: { nombre: string; parentesco?: string; respaldo_doc?: string } | null;
  alcances: Alcance[];
  vigente_desde: string;
  revocado_en?: string | null;
  reemplazado_en?: string | null;
  version_texto?: string;
  creado_por?: string;
  motivo?: string | null;
  vigente: boolean;
}

export interface FichaPersona extends Persona {
  rol: Rol;
  puede: Permisos;
  historial_organizaciones: { org: string; desde: string; hasta?: string | null }[];
  consentimiento: Consentimiento | null;
  vinculos: {
    usuario_id: string;
    nombre: string;
    parentesco?: string;
    conexion_familia_activa: boolean;
    recibe_criticas: boolean;
  }[];
  alertas_recientes: Alerta[];
  fuente_info?: { nombre: string; representa: string; transporte: string; latencia: string; modelo?: string };
  sitio?: Sitio | null;
  umbrales: Umbrales;
  plan: string;
}

export interface PuntoTendencia {
  t: string;
  valor: number;
  min?: number;
  max?: number;
  n?: number;
}

export interface Tendencia {
  metrica: "fc" | "spo2" | "pasos" | "sueno";
  rango: "24h" | "7d" | "30d";
  unidad: string;
  puntos: PuntoTendencia[];
  resumen: { promedio?: number | null; min?: number | null; max?: number | null; ultimo?: number | null };
  umbrales: { alto?: number | null; bajo?: number | null; atencion?: number | null; critica?: number | null; referencia?: number | null };
  limitado_por_plan: boolean;
  historial_dias: number;
  disponible: boolean;
  autorizado: boolean;
}

export interface Insight {
  tipo: string;
  texto: string;
  tono?: "info" | "ok" | "positivo" | "atencion";
  sugerencia?: string;
}

export interface EventoApi {
  id: string;
  tipo: string;
  subtipo: string;
  valor: number | null;
  unidad: string | null;
  zona: string | null;
  lat: number | null;
  lon: number | null;
  ts: string;
  recibido_en: string;
  latencia_s: number | null;
  fuente: Fuente;
}

export interface EstadoSim {
  ahora: string;
  ahora_local: string;
  velocidad: number;
  pausado: boolean;
  version: number;
  demo: boolean;
  escenario_activo: {
    id: string;
    nombre: string;
    inicio: string;
    fin: string;
    modo: string;
    paso: number;
    restante_s: number;
  } | null;
  silenciados: string[];
  latencias: Record<string, { n: number; p50_s: number; p95_s: number; max_s: number }>;
  historial: { id: string; inicio: string }[];
  simulador?: Record<string, unknown> | null;
}

export interface Escenario {
  id: string;
  nombre: string;
  modo: string;
  org: string;
  descripcion: string;
  criterio: string;
  velocidad: number;
  duracion_s: number;
  hora_virtual_inicio?: string | null;
  interactivo: boolean;
  instrucciones: string[];
  n_pasos: number;
}

export interface Crudo {
  fuente: string;
  recibido_en: string;
  payload: unknown;
  resultado: { aceptados?: number; duplicados?: number; rechazados?: number; alertas?: unknown[] };
}

export interface Notificacion {
  id: string;
  tipo: string;
  titulo: string;
  cuerpo: string;
  leida: boolean;
  alerta_id?: string | null;
  creada_en: string;
}

export interface PlanCfg {
  nombre: string;
  modo: string;
  precio_clp: number;
  precio_texto: string;
  max_personas?: number;
  max_residentes?: number;
  historial_dias?: number;
  alertas_tiempo_real?: boolean;
  max_cuidadores?: number;
  gemelo?: string;
  beacons?: boolean;
  exportar?: string;
  multi_sede?: boolean;
  ve?: string[];
  no_ve?: string[];
  reparto_eleam_pct?: number;
  requiere?: string;
}

// Mensajes del WebSocket /ws/orgs/{org} (sección 13.3 de la spec)
export type MensajeWs =
  | Snapshot
  | { t: "persona_estado"; persona_id: string; estado: Estado; zona?: string | null; persona: Persona }
  | { t: "alerta"; accion: "abierta" | "actualizada" | "reconocida" | "resuelta"; alerta: Alerta }
  | { t: "evento"; persona_id: string; evento: Record<string, unknown> }
  | { t: "notificacion"; usuario_id: string; notificacion: Notificacion }
  | { t: "plano"; plano: Plano }
  | { t: "recargar"; motivo: string }
  | { t: "reset" }
  | { t: "pong" }
  | { t: "traslado"; accion: string; traslado_id: string }
  | { t: "escenario"; accion: string; escenario: string };
