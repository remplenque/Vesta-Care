// El gemelo lee los colores de los tokens CSS (no hay hex en el código del 3D).
import { Color } from "three";
import type { Estado, Zona } from "@/lib/tipos";

const cache = new Map<string, string>();

export function token(nombre: string): string {
  if (typeof window === "undefined") return "#ffffff";
  let v = cache.get(nombre);
  if (!v) {
    v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() || "#ffffff";
    cache.set(nombre, v);
  }
  return v;
}

export const color = (nombre: string) => new Color(token(nombre));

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

export const ESTADO_TOKEN: Record<Estado, string> = {
  ok: "--ok-dot",
  atencion: "--warn-dot",
  critica: "--crit-dot",
  sin_datos: "--border-strong",
  sin_monitoreo: "--nodata",
};
