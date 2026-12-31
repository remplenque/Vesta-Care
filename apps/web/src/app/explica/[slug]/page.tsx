import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Maximize2 } from "lucide-react";
import { Marco } from "./marco";
import { EXPLICADORES, explicador } from "@/lib/explicadores";

export function generateStaticParams() {
  return EXPLICADORES.map((e) => ({ slug: e.slug }));
}

export async function generateMetadata({ params }: PageProps<"/explica/[slug]">): Promise<Metadata> {
  const e = explicador((await params).slug);
  return e ? { title: `${e.titulo} · Vesta Care`, description: e.resumen } : {};
}

export default async function Pieza({ params }: PageProps<"/explica/[slug]">) {
  const e = explicador((await params).slug);
  if (!e) notFound();
  const src = `/explicadores/${e.slug}.html`;
  return (
    <div className="flex h-dvh flex-col bg-surface">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-bg px-4">
        <Link href="/explica" className="inline-flex h-10 max-sm:h-11 items-center gap-1.5 rounded-md px-2 text-small text-muted hover:bg-surface-2 hover:text-text">
          <ArrowLeft aria-hidden className="size-4" /> Explicadores
        </Link>
        <h1 className="min-w-0 flex-1 truncate font-display text-body font-semibold">{e.titulo}</h1>
        <a href={src} target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-1.5 rounded-md px-2 text-small text-muted max-sm:h-11 max-sm:min-w-11 max-sm:justify-center hover:bg-surface-2 hover:text-text">
          <Maximize2 aria-hidden className="size-4" /> <span className="max-sm:sr-only">Pantalla completa</span>
        </a>
      </header>
      <Marco src={src} titulo={e.titulo} webgl={e.webgl} />
    </div>
  );
}
