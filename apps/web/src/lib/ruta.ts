/** ¿Esta persona puede ver esa ruta? Quien entra después de otro en el mismo computador va a lo suyo, no a lo ajeno. */
export function rutaPropia(ruta: string | null, slugs: string[]): boolean {
  const org = ruta?.match(/^\/(?:eleam|familia)\/([^/?#]+)/)?.[1]?.replace(/^org-/, "");
  return !!org && slugs.some((s) => s.replace(/^org-/, "") === org);
}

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
