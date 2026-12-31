// Next 16: el antiguo middleware. Pone la política de contenido con un número distinto en cada visita.
import { NextResponse, type NextRequest } from "next/server";
import { csp } from "@/lib/csp";

export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const politica = csp({
    nonce,
    host: request.headers.get("host") ?? request.nextUrl.host,
    https: (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol).startsWith("https"),
    dev: process.env.NODE_ENV === "development",
    ws: process.env.NEXT_PUBLIC_WS_URL,
  });
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", politica); // de aquí lo saca Next para sus propios scripts
  const r = NextResponse.next({ request: { headers } });
  r.headers.set("content-security-policy", politica);
  return r;
}

export const config = {
  matcher: [
    {
      // Páginas. Quedan fuera la API, los archivos estáticos y los explicadores (next.config.ts les pone la suya).
      source: "/((?!api/|ingest/|_next/|explicadores/|.*\\.(?:png|svg|ico)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
