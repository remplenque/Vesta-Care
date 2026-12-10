// Cliente HTTP: mismo origen (/api → FastAPI vía rewrites de Next). El token vive en localStorage.
const CLAVE = "vesta.token";

export class ErrorApi extends Error {
  constructor(
    public status: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

export function token(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(CLAVE);
}

export function guardarToken(t: string | null) {
  if (t) window.localStorage.setItem(CLAVE, t);
  else window.localStorage.removeItem(CLAVE);
}

export async function api<T>(ruta: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...resto } = init;
  const tk = token();
  let r: Response;
  try {
    r = await fetch(ruta.startsWith("/") ? ruta : `/api/${ruta}`, {
      ...resto,
      headers: {
        ...(json !== undefined ? { "content-type": "application/json" } : {}),
        ...(tk ? { authorization: `Bearer ${tk}` } : {}),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : resto.body,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    // fetch solo falla así sin red o con la API caída; el mensaje del navegador viene en inglés.
    throw new ErrorApi(0, "No pudimos conectarnos con Vesta. Revisa tu conexión e inténtalo de nuevo.");
  }
  if (!r.ok) throw new ErrorApi(r.status, await mensajeDeError(r));
  if (r.status === 204) return undefined as T;
  return (await r.json()) as T;
}

/**
 * Mensaje para la persona: qué pasó y qué hacer. Los textos de la API ya vienen escritos así; los de validación
 * de FastAPI (lista de `{msg}` en inglés) y los errores sin cuerpo se reemplazan por uno genérico en es-CL.
 */
async function mensajeDeError(r: Response): Promise<string> {
  const generico =
    r.status >= 500
      ? "Algo falló de nuestro lado. Inténtalo de nuevo en un momento."
      : r.status === 422
        ? "Revisa los datos: falta algo o tiene un formato que no reconocemos."
        : "No pudimos completar la acción. Inténtalo de nuevo.";
  try {
    const d = (await r.json()).detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d?.errores)) return d.errores.join(" · ");
  } catch {}
  return generico;
}

/**
 * URL del WebSocket de la API. En dev la web corre en :3000 y la API en :8000 del mismo host; desplegada
 * (Vercel) la API comparte el origen de la web.
 */
export function urlWs(ruta: string): string {
  const { protocol, hostname, host, port } = window.location;
  const esquema = protocol === "https:" ? "wss" : "ws";
  const base = process.env.NEXT_PUBLIC_WS_URL ?? (port === "3000" ? `${esquema}://${hostname}:8000` : `${esquema}://${host}`);
  return `${base}${ruta}`;
}

/** El servidor cierra con 4000 para renovar la conexión antes del límite de la plataforma: se reabre al tiro. */
export const WS_RENOVAR = 4000;

export async function descargar(ruta: string, nombre: string) {
  const r = await fetch(`/api/${ruta}`, { headers: { authorization: `Bearer ${token() ?? ""}` } });
  if (!r.ok) throw new ErrorApi(r.status, "No se pudo descargar");
  const blob = await r.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
