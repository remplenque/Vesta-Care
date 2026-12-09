"use client";
import { Bell, House, Settings, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useVivo } from "@/lib/vivo";
import { Logotipo } from "@/components/marca/marca";
import { Notificaciones } from "./notificaciones";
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
    <div className="flex min-h-dvh flex-col bg-surface">
      <header className="sticky top-0 z-40 border-b border-border bg-bg/90 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[960px] items-center gap-4 px-4 sm:px-6">
          <Link href={`/familia/${slug}/hoy`} aria-label="Vesta Care, inicio" className="inline-flex min-h-11 items-center">
            <Logotipo tamano="sm" />
          </Link>
          {vinculado && org && (
            <span className="hidden rounded-full bg-accent-50 px-3 py-1 text-small font-medium text-accent-700 sm:inline">
              En {org.nombre}
            </span>
          )}
          <nav aria-label="Secciones" className="ml-auto hidden items-center gap-1 sm:flex">
            {tabs.map((t) => {
              const activa = path?.startsWith(`/familia/${slug}/${t.ruta}`);
              return (
                <Link
                  key={t.ruta}
                  href={`/familia/${slug}/${t.ruta}`}
                  aria-current={activa ? "page" : undefined}
                  className={cn(
                    "inline-flex h-11 items-center gap-2 rounded-md px-3 text-small font-medium focus-visible:shadow-focus focus-visible:outline-none",
                    activa ? "bg-accent-50 text-accent-700" : "text-muted hover:bg-surface-2 hover:text-text",
                  )}
                >
                  {t.texto}
                  {t.n ? <span className="tnum rounded-full bg-crit-bg px-1.5 text-caption text-crit">{t.n}</span> : null}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto sm:ml-0">
            <Notificaciones />
          </div>
        </div>
      </header>
      <main id="contenido" className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-28 pt-6 sm:px-6 sm:pb-12">
        {children}
      </main>
      <nav
        aria-label="Secciones"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm sm:hidden"
      >
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
          {tabs.map((t) => {
            const activa = path?.startsWith(`/familia/${slug}/${t.ruta}`);
            const Icono = t.icono;
            return (
              <li key={t.ruta}>
                <Link
                  href={`/familia/${slug}/${t.ruta}`}
                  aria-current={activa ? "page" : undefined}
                  className={cn("relative flex h-16 flex-col items-center justify-center gap-1 text-caption font-medium", activa ? "text-accent-700" : "text-muted")}
                >
                  <Icono aria-hidden className="size-6 stroke-[1.75]" />
                  {t.texto}
                  {t.n ? <span className="tnum absolute right-[calc(50%-22px)] top-2 rounded-full bg-crit-dot px-1.5 text-[11px] font-semibold text-white">{t.n}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
