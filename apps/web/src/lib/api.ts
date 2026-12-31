// Cliente HTTP: mismo origen (/api → FastAPI vía rewrites de Next). La sesión es una cookie HttpOnly que pone la API: este
// código nunca la ve (D-067). Aquí solo queda una marca de que hay sesión, para no preguntar en vano y para que las demás
// pestañas se enteren cuando alguien entra o sale.
export const CLAVE_SESION = "vesta.sesion";

export class ErrorApi extends Error {
  constructor(
    public status: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

export function haySesion(): boolean {
  try {
    return window.localStorage.getItem(CLAVE_SESION) !== null;
  } catch {
    return true; // sin almacenamiento no se sabe: que responda la API
  }
}

export function marcarSesion(abierta: boolean) {
  try {
    window.localStorage.removeItem("vesta.token"); // versiones anteriores guardaban aquí el token
    // El valor cambia en cada entrada: así las otras pestañas notan también que entró otra persona.
    if (abierta) window.localStorage.setItem(CLAVE_SESION, String(Date.now()));
    else window.localStorage.removeItem(CLAVE_SESION);
  } catch {}
}

let alVencer = () => {};
/** La tienda de sesión registra aquí qué hacer cuando la API dice que la sesión ya no sirve. */
export const cuandoVenza = (f: () => void) => {
  alVencer = f;
};

export async function api<T>(ruta: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...resto } = init;
  let r: Response;
  try {
    r = await fetch(ruta.startsWith("/") ? ruta : `/api/${ruta}`, {
      ...resto,
      headers: {
        ...(json !== undefined ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : resto.body,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    // fetch solo falla así sin red o con la API caída; el mensaje del navegador viene en inglés.
    throw new ErrorApi(0, "No pudimos conectarnos con Vesta. Revisa tu conexión e inténtalo de nuevo.");
  }
  if (!r.ok) {
    if (r.status === 401 && !ruta.startsWith("auth/")) alVencer();
    throw new ErrorApi(r.status, await mensajeDeError(r));
  }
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
  let r: Response;
  try {
    r = await fetch(`/api/${ruta}`);
  } catch {
    throw new ErrorApi(0, "No pudimos descargar el archivo. Revisa tu conexión e inténtalo de nuevo.");
  }
  if (!r.ok) {
    if (r.status === 401) alVencer();
    throw new ErrorApi(r.status, await mensajeDeError(r));
  }
  const blob = await r.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
