"use client";
// Guardia de sesión + socket de la organización. Todas las rutas /eleam y /familia pasan por aquí.
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useSesion } from "@/lib/sesion";
import { reconectarYa, useSocketOrg } from "@/lib/socket";
import { useVivo } from "@/lib/vivo";
import { useSincronizarReloj } from "@/lib/reloj";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/vesta/empty-state";
import { Isotipo } from "@/components/marca/marca";
import { useSinConexion } from "./conexion";

/** Nombre de cada sección en la pestaña del navegador: con varias abiertas hay que poder distinguirlas. */
const SECCION: Record<string, string> = {
  turno: "Turno",
  residentes: "Residentes",
  dispositivos: "Dispositivos",
  registro: "Registros",
  perfil: "Mi perfil",
  hoy: "Hoy",
  persona: "Cómo está",
  alertas: "Alertas",
  circulo: "Círculo de cuidado",
  consentimiento: "Consentimiento",
  planes: "Planes",
  trasladar: "Trasladar",
  ajustes: "Ajustes",
};

export function useTituloDocumento() {
  const seccion = SECCION[usePathname()?.split("/")[3] ?? ""];
  const urgentes = useVivo((s) => Object.values(s.alertas).filter((a) => a.severidad === "critica" && a.estado === "abierta").length);
  useEffect(() => {
    const base = seccion ? `${seccion} · Vesta Care` : "Vesta Care";
    document.title = urgentes ? `(${urgentes}) ${base}` : base;
    // Luz ambiente (D-038): con una urgente abierta, la aurora de fondo se entibia. Es un refuerzo, nunca la única señal.
    const html = document.documentElement;
    if (urgentes) html.dataset.ambiente = "alerta";
    else delete html.dataset.ambiente;
    return () => {
      delete html.dataset.ambiente;
    };
  }, [urgentes, seccion]);
  return urgentes;
}

export function Guardia({ slug, children }: { slug: string; children: ReactNode }) {
  const router = useRouter();
  const { yo, cargando, cargar, vencida, error: sinConexion } = useSesion();
  const tarda = useSinConexion() != null;
  const ruta = usePathname();
  const conexion = useVivo((s) => s.conexion);
  const error = useVivo((s) => s.error);
  const org = useVivo((s) => s.org);
  useSincronizarReloj();
  useEffect(() => {
    cargar().then((y) => {
      const s = useSesion.getState();
      if (!y && !s.error && !s.vencida) router.replace(`/?volver=${encodeURIComponent(window.location.pathname)}`);
    });
  }, [cargar, router]);
  useEffect(() => {
    // Al volver a entrar, sigue donde estaba.
    if (vencida) router.replace(`/?volver=${encodeURIComponent(ruta ?? "/")}`);
  }, [vencida, router, ruta]);
  useSocketOrg(yo ? slug : null, yo?.id ?? null);

  if (conexion === "sin_acceso")
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <EmptyState
          como="h1"
          titulo={error ?? "No tienes acceso"}
          accion={
            <Button
              variant="secondary"
              onClick={async () => {
                await useSesion.getState().recargar(); // la entrada tiene que ofrecer lo que de verdad puede ver
                router.push("/");
              }}
            >
              Volver al inicio
            </Button>
          }
        />
      </main>
    );
  if (sinConexion && !cargando && !yo)
    return (
      <main id="contenido" className="grid min-h-dvh place-items-center p-6">
        <EmptyState como="h1" titulo="No pudimos cargar Vesta" accion={<Button onClick={() => cargar()}>Reintentar</Button>}>
          {sinConexion}
        </EmptyState>
      </main>
    );
  if (cargando || !yo || !org)
    return (
      <main className="grid min-h-dvh place-items-center" aria-busy="true">
        <div className="flex flex-col items-center gap-3 text-muted">
          <Isotipo className="size-14" vivo />
          <p className="text-small">Cargando…</p>
          {tarda && (
            <div role="status" className="flex flex-col items-center gap-3 text-center">
              <p className="max-w-xs text-small">Está tardando más de lo normal. Revisa tu conexión; seguimos intentando.</p>
              <Button variant="secondary" onClick={reconectarYa}>
                Reintentar ahora
              </Button>
            </div>
          )}
        </div>
      </main>
    );
  return <>{children}</>;
}
