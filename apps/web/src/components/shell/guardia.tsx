"use client";
// Guardia de sesión + socket de la organización. Todas las rutas /eleam y /familia pasan por aquí.
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useSesion } from "@/lib/sesion";
import { useSocketOrg } from "@/lib/socket";
import { useVivo } from "@/lib/vivo";
import { useSincronizarReloj } from "@/lib/reloj";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/vesta/empty-state";
import { Isotipo } from "@/components/marca/marca";

export function useTituloDocumento() {
  const urgentes = useVivo((s) => Object.values(s.alertas).filter((a) => a.severidad === "critica" && a.estado === "abierta").length);
  useEffect(() => {
    document.title = urgentes ? `(${urgentes}) Vesta Care` : "Vesta Care";
    // Luz ambiente (D-038): con una urgente abierta, la aurora de fondo se entibia. Es un refuerzo, nunca la única señal.
    const html = document.documentElement;
    if (urgentes) html.dataset.ambiente = "alerta";
    else delete html.dataset.ambiente;
    return () => {
      delete html.dataset.ambiente;
    };
  }, [urgentes]);
  return urgentes;
}

export function Guardia({ slug, children }: { slug: string; children: ReactNode }) {
  const router = useRouter();
  const { yo, cargando, cargar } = useSesion();
  const conexion = useVivo((s) => s.conexion);
  const error = useVivo((s) => s.error);
  const org = useVivo((s) => s.org);
  useSincronizarReloj();
  useEffect(() => {
    cargar().then((y) => {
      if (!y) router.replace("/");
    });
  }, [cargar, router]);
  useSocketOrg(yo ? slug : null, yo?.id ?? null);

  if (conexion === "sin_acceso")
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <EmptyState
          titulo={error ?? "No tienes acceso"}
          accion={
            <Button variant="secondary" onClick={() => router.push("/")}>
              Volver al inicio
            </Button>
          }
        />
      </main>
    );
  if (cargando || !yo || !org)
    return (
      <main className="grid min-h-dvh place-items-center" aria-busy="true">
        <div className="flex flex-col items-center gap-3 text-muted">
          <Isotipo className="size-14" vivo />
          <p className="text-small">Cargando…</p>
        </div>
      </main>
    );
  return <>{children}</>;
}
