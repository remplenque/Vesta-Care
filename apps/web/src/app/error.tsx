"use client";
import Link from "next/link";
import { useEffect } from "react";
import { EmptyState } from "@/components/vesta/empty-state";
import { Button } from "@/components/ui/button";

export default function ErrorDePagina({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main id="contenido" className="grid min-h-dvh place-items-center p-6">
      <EmptyState
        como="h1"
        titulo="Algo falló en esta pantalla"
        accion={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => retry()}>Reintentar</Button>
            <Button asChild variant="secondary">
              <Link href="/">Volver al inicio</Link>
            </Button>
          </div>
        }
      >
        Las alertas se siguen registrando. Si se repite, avísanos.
      </EmptyState>
    </main>
  );
}
