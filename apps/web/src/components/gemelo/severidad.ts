import type { Alerta, Severidad } from "@/lib/tipos";

/** Severidad más alta abierta por zona (las informativas no pintan el plano). */
export function severidadPorZona(alertas: Alerta[]) {
  const m = new Map<string, Severidad>();
  for (const a of alertas) {
    const z = a.zona ?? a.habitacion;
    if (a.estado === "resuelta" || a.severidad === "info" || !z) continue;
    if (m.get(z) !== "critica") m.set(z, a.severidad);
  }
  return m;
}
