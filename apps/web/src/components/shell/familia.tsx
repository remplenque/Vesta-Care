"use client";
import { Bell, House, Settings, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useVivo } from "@/lib/vivo";
import { Logotipo } from "@/components/marca/marca";
import { Lente } from "@/components/ui/lente";
import { AvisoConexion } from "./conexion";
import { Notificaciones } from "./notificaciones";
import { TemaBoton } from "./tema-boton";
import { useTituloDocumento } from "./guardia";

/** Shell Familia: topbar simple; en móvil, tab bar inferior (Hoy · Alertas · Círculo · Ajustes). Máx. 960 px. */
export function ShellFamilia({ slug, children }: { slug: string; children: ReactNode }) {
  const path = usePathname();
  const org = useVivo((s) => s.org);
  const rol = useVivo((s) => s.rol);
  const alertas = useVivo((s) => Object.values(s.alertas).filter((a) => a.estado === "abierta").length);
  useTituloDocumento();
  const vinculado = rol === "familiar_vinculado";
  const tabs = [
    { ruta: "hoy", texto: "Hoy", icono: House },
    { ruta: "alertas", texto: "Alertas", icono: Bell, n: alertas },
    ...(vinculado ? [] : [{ ruta: "circulo", texto: "Círculo", icono: Users }]),
    { ruta: "ajustes", texto: "Ajustes", icono: Settings },
  ];
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="barra">
        <div className="@container mx-auto flex h-16 max-w-[960px] items-center gap-3 px-3 sm:px-6">
          <Link href={`/familia/${slug}/hoy`} aria-label="Vesta Care, inicio" className="vidrio-flotante capsula inline-flex shrink-0 h-12 items-center rounded-full border border-border px-4">
            {/* Con letra grande y poco ancho queda solo el símbolo. */}
            <Logotipo tamano="sm" className="[&>span]:hidden @min-[17rem]:[&>span]:inline" />
          </Link>
          {vinculado && org && (
            <span className="hidden rounded-full border border-accent-200 bg-accent-50 px-3 py-1 text-small font-semibold text-accent-700 sm:inline">
              En {org.nombre}
            </span>
          )}
          <nav aria-label="Secciones" className="vidrio-flotante capsula ml-auto hidden h-12 items-center rounded-full border border-border px-0.5 sm:flex">
            <Lente arrastrable className="bg-accent-100 shadow-[inset_0_0_0_1px_var(--accent-200)]" />
            {tabs.map((t) => {
              const activa = path?.startsWith(`/familia/${slug}/${t.ruta}`);
              return (
                <Link
                  key={t.ruta}
                  href={`/familia/${slug}/${t.ruta}`}
                  aria-current={activa ? "page" : undefined}
                  className={cn(
                    "relative z-[1] inline-flex h-11 items-center gap-2 rounded-full px-4 text-small font-semibold transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                    activa ? "text-accent-700" : "text-muted hover:text-text",
                  )}
                >
                  {t.texto}
                  {t.n ? <span className="tnum rounded-full bg-crit-bg px-1.5 text-caption text-crit">{t.n}</span> : null}
                </Link>
              );
            })}
          </nav>
          <div className="vidrio-flotante capsula ml-auto flex h-12 items-center rounded-full border border-border px-0.5 sm:ml-0">
            <TemaBoton />
            <Notificaciones />
          </div>
        </div>
        <AvisoConexion />
      </header>
      <main id="contenido" className="mx-auto w-full max-w-[1100px] flex-1">
        {children}
      </main>
      <nav
        aria-label="Secciones"
        className="vidrio-flotante capsula flota @container fixed inset-x-4 bottom-[calc(12px+env(safe-area-inset-bottom))] z-40 rounded-full border border-border p-1 sm:hidden"
      >
        <ul className="relative grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
          <Lente enLista arrastrable className="bg-accent-100 shadow-[inset_0_0_0_1px_var(--accent-200)]" />
          {tabs.map((t) => {
            const activa = path?.startsWith(`/familia/${slug}/${t.ruta}`);
            const Icono = t.icono;
            return (
              <li key={t.ruta}>
                <Link
                  href={`/familia/${slug}/${t.ruta}`}
                  aria-current={activa ? "page" : undefined}
                  className={cn("relative z-[1] flex min-h-[60px] flex-col py-1.5 items-center justify-center gap-0.5 rounded-full text-[min(0.8125rem,4.9cqi)] font-semibold transition-colors focus-visible:shadow-focus focus-visible:outline-none", activa ? "text-accent-700" : "text-muted")}
                >
                  <Icono aria-hidden className="size-6 stroke-[1.75]" />
                  {t.texto}
                  {t.n ? <span className="tnum absolute right-[calc(50%-22px)] top-2 rounded-full bg-crit-dot px-1.5 text-[11px] font-bold text-fondo">{t.n}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
