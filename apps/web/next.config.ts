import type { NextConfig } from "next";

// La web habla con la API por el mismo origen (/api → FastAPI :8000). El WebSocket va directo a la API.
const API_URL = process.env.API_URL ?? "http://127.0.0.1:8000";

// Los explicadores son HTML autocontenido, con sus scripts y estilos en línea: su política los deja correr, pero sin salir a
// otros sitios y solo dentro de Vesta. Las páginas de la app llevan una más estricta, con nonce (src/proxy.ts).
const CSP_EXPLICADORES = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' blob:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // radix-ui (paquete unificado) no está en la lista por defecto: importar solo los primitivos usados.
  experimental: { optimizePackageImports: ["radix-ui"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${API_URL}/api/:path*` },
      { source: "/ingest/:path*", destination: `${API_URL}/ingest/:path*` },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          // Las direcciones llevan el id de la persona: ningún otro sitio debe recibirlas.
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
      {
        source: "/explicadores/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: CSP_EXPLICADORES },
        ],
      },
    ];
  },
};

export default nextConfig;
