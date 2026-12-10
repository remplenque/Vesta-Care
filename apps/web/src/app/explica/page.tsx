import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { EXPLICADORES } from "@/lib/explicadores";
import { Logotipo } from "@/components/marca/marca";
import { TemaBoton } from "@/components/shell/tema-boton";

export const metadata: Metadata = { title: "Explicadores · Vesta Care", description: "Cómo funciona Vesta, el reloj y las alertas, en piezas interactivas." };

const PUBLICO = { todos: "Para todos", equipo: "Para el equipo", familia: "Para familias" } as const;

export default function Explica() {
  return (
    <div className="min-h-dvh bg-surface">
      <header className="border-b border-border bg-bg">
        <div className="mx-auto flex h-16 max-w-[1100px] items-center px-6">
          <Link href="/" aria-label="Vesta Care, inicio" className="inline-flex min-h-11 items-center">
            <Logotipo />
          </Link>
          <TemaBoton className="ml-auto" />
        </div>
      </header>
      <main id="contenido" className="mx-auto max-w-[1100px] px-6 py-12">
        <h1 className="font-display text-display font-semibold">Cómo funciona</h1>
        <p className="mt-2 max-w-2xl text-body text-muted">Piezas interactivas para entender Vesta por dentro: tócalas, desármalas, ponlas a prueba.</p>
        <ul className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2">
          {EXPLICADORES.map((e) => (
            <li key={e.slug}>
              <Link
                href={`/explica/${e.slug}`}
                className="vidrio elevable group flex h-full flex-col gap-2 rounded-xl border border-border bg-bg p-6 shadow-1 focus-visible:shadow-focus focus-visible:outline-none"
              >
                <span className="text-caption font-medium text-accent-700">{PUBLICO[e.publico]}</span>
                <span className="font-display text-h3 font-semibold">{e.titulo}</span>
                <span className="text-small text-muted">{e.resumen}</span>
                <span className="mt-auto inline-flex items-center gap-1.5 pt-3 text-small font-medium text-accent-700">
                  Abrir <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
