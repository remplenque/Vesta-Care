// El gemelo lee los colores de los tokens CSS (no hay hex en el código del 3D). Cambian con el tema: la caché va por tema.
import { Color } from "three";
import type { Estado, Zona } from "@/lib/tipos";

const cache = new Map<string, string>();

export function token(nombre: string): string {
  if (typeof window === "undefined") return "#ffffff";
  const clave = `${document.documentElement.dataset.tema ?? "oscuro"}:${nombre}`;
  let v = cache.get(clave);
  if (!v) {
    v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() || "#ffffff";
    cache.set(clave, v);
  }
  return v;
}

export const color = (nombre: string) => new Color(token(nombre));

/** Tokens numéricos (intensidades de luz, opacidad de los muros). */
export const numero = (nombre: string, porDefecto = 1) => {
  const n = parseFloat(token(nombre));
  return Number.isFinite(n) ? n : porDefecto;
};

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
  sin_datos: "--gemelo-sin-datos",
  sin_monitoreo: "--nodata",
};
