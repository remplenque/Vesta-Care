/**
 * Política de contenido de las páginas (D-067). Solo corren los scripts que lleva la página con el número de un solo uso
 * que se crea en cada visita: uno inyectado en un nombre o una nota no se ejecuta, y tampoco podría mandar datos afuera.
 */
export function csp({ nonce, host, https, dev = false, ws }: { nonce: string; host: string; https: boolean; dev?: boolean; ws?: string }): string {
  const [nombre, puerto] = host.split(":");
  // Mismo cálculo que `urlWs`: en desarrollo la API está en otro puerto. Safari no cuenta wss:// como 'self'.
  const socket = ws ? new URL(ws).origin : puerto === "3000" ? `ws://${nombre}:8000` : `${https ? "wss" : "ws"}://${host}`;
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'", // React y Radix ponen estilos en línea (posiciones, anchos)
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' ${socket}${dev ? ` ws://${host}` : ""}`,
    "worker-src 'self' blob:",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
