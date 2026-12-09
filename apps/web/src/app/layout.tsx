import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { Providers } from "./providers";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], weight: ["500", "600", "700"], display: "swap" });

export const metadata: Metadata = {
  title: "Vesta Care",
  description: "Monitoreo tranquilo para personas mayores, con el reloj que ya tienen. Para residencias (ELEAM) y familias.",
  metadataBase: new URL("http://localhost:3000"),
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
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Vesta Care: gemelo de una residencia en estilo maqueta de arcilla" }],
    locale: "es_CL",
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#FAFAF8", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CL" className={`${inter.variable} ${jakarta.variable} h-full antialiased`}>
      <body className="min-h-full bg-surface text-text">
        <a
          href="#contenido"
          className="sr-only z-[80] rounded-md bg-bg px-4 py-3 text-small font-medium text-accent-700 shadow-2 focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Saltar al contenido
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
