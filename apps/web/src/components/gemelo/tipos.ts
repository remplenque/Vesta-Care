import type { Alerta, Persona, Plano, Zona } from "@/lib/tipos";

export type ModoGemelo = "2.5d" | "3d";

export interface PropsGemelo {
  plano: Plano;
  personas: Persona[];
  alertas: Alerta[];
  modo: ModoGemelo;
  /** Zona a la que viaja la cámara (clic en una alerta). También el patio o "fuera". */
  foco?: string | null;
  seleccion?: string | null;
  onSeleccionar?: (personaId: string) => void;
  piso?: string | null; // null = todos
  etiqueta: string;
  className?: string;
}

/** Color de piso de cada tipo de zona. Aquí y no en colores.ts, que arrastra three.js. */
export const ZONA_TOKEN: Record<Zona["tipo"], string> = {
  habitacion: "--zona-habitacion",
  comedor: "--zona-comun",
  estar: "--zona-comun",
  enfermeria: "--zona-enfermeria",
  banos: "--zona-enfermeria",
  pasillo: "--zona-pasillo",
  hall: "--zona-hall",
  patio: "--zona-patio",
};
