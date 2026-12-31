import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Atkinson_Hyperlegible_Mono, Atkinson_Hyperlegible_Next } from "next/font/google";
import { SCRIPT_TEMA } from "@/lib/tema-script";
import { Providers } from "./providers";
import "./globals.css";

// Atkinson Hyperlegible Next (Braille Institute): la tipografía de la dirección de marca, pensada para baja visión.
const atkinson = Atkinson_Hyperlegible_Next({ variable: "--font-atkinson", subsets: ["latin", "latin-ext"], display: "swap" });
const atkinsonMono = Atkinson_Hyperlegible_Mono({ variable: "--font-atkinson-mono", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Vesta Care",
  description: "Monitoreo tranquilo para personas mayores, con el reloj que ya tienen. Para residencias (ELEAM) y familias.",
  // Sin `metadataBase`: en Vercel, Next usa el dominio del despliegue, y así la imagen al compartir no apunta a localhost.
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "Vesta Care",
    description: "Monitoreo tranquilo para personas mayores, con el reloj que ya tienen.",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Vesta Care: gemelo de una residencia en vidrio verde sobre fondo de bosque" }],
    locale: "es_CL",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#03100B" },
    { media: "(prefers-color-scheme: light)", color: "#F6FAF7" },
  ],
  colorScheme: "dark light",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="es-CL" data-tema="oscuro" suppressHydrationWarning className={`${atkinson.variable} ${atkinsonMono.variable} h-full antialiased`}>
      <head>
        {/* Tema guardado o el del sistema, antes del primer cuadro (ver lib/tema.ts). */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body className="min-h-full text-text">
        <a
          href="#contenido"
          className="vidrio-flotante sr-only z-[80] rounded-md px-4 py-3 text-small font-semibold text-accent-700 shadow-2 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Saltar al contenido
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
