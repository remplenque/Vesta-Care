import type { NextConfig } from "next";

// La web habla con la API por el mismo origen (/api → FastAPI :8000). El WebSocket va directo a la API.
const API_URL = process.env.API_URL ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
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
        source: "/explicadores/:path*",
        headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
    ];
  },
};

export default nextConfig;
