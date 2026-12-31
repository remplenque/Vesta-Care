import Link from "next/link";
import { Logotipo } from "@/components/marca/marca";
import { EmptyState } from "@/components/vesta/empty-state";
import { Button } from "@/components/ui/button";

export const metadata = { title: "No encontramos esta página · Vesta Care" };

export default function NoEncontrada() {
  return (
    <main id="contenido" className="grid min-h-dvh grid-rows-[auto_1fr] p-6">
      <Link href="/" aria-label="Vesta Care, inicio" className="inline-flex min-h-11 items-center justify-self-start rounded-full focus-visible:shadow-focus focus-visible:outline-none">
        <Logotipo />
      </Link>
      <EmptyState
        como="h1"
        titulo="No encontramos esta página"
        accion={
          <Button asChild>
            <Link href="/">Volver al inicio</Link>
          </Button>
        }
      >
        Puede que el enlace haya cambiado o esté incompleto.
      </EmptyState>
    </main>
  );
}
