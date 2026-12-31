/**
 * Ruta de esta misma web a la que se puede redirigir. "//otro.sitio" y "/\\otro.sitio" también empiezan con "/", pero el
 * navegador los abre como otro sitio: un enlace de la demo no puede sacar a nadie de Vesta.
 */
export function rutaInterna(ruta: string | null | undefined): string | null {
  if (!ruta) return null;
  try {
    const base = "http://vesta.invalid";
    const u = new URL(ruta, base);
    return ruta.startsWith("/") && u.origin === base ? u.pathname + u.search + u.hash : null;
  } catch {
    return null;
  }
}
