"use client";
import { Bell, House, Settings, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useVivo } from "@/lib/vivo";
import { Logotipo } from "@/components/marca/marca";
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
      <header className="vidrio-flotante sin-filo sticky top-0 z-40 border-b border-border">
        <div className="mx-auto flex h-16 max-w-[960px] items-center gap-4 px-4 sm:px-6">
          <Link href={`/familia/${slug}/hoy`} aria-label="Vesta Care, inicio" className="inline-flex min-h-11 items-center">
            <Logotipo tamano="sm" />
          </Link>
          {vinculado && org && (
            <span className="hidden rounded-full border border-accent-200 bg-accent-50 px-3 py-1 text-small font-semibold text-accent-700 sm:inline">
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
                    activa ? "bg-accent-100 text-accent-700 shadow-[inset_0_-2px_0_var(--accent-500)]" : "text-muted hover:bg-surface-2 hover:text-text",
                  )}
                >
                  {t.texto}
                  {t.n ? <span className="tnum rounded-full bg-crit-bg px-1.5 text-caption text-crit">{t.n}</span> : null}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:ml-0">
            <TemaBoton />
            <Notificaciones />
          </div>
        </div>
      </header>
      <main id="contenido" className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-32 pt-6 sm:px-6 sm:pb-12">
        {children}
      </main>
      <nav
        aria-label="Secciones"
        className="vidrio-flotante fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-40 rounded-xl border border-border-strong shadow-2 sm:hidden"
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
                  className={cn("relative flex h-16 flex-col items-center justify-center gap-1 text-caption font-semibold focus-visible:shadow-focus focus-visible:outline-none", activa ? "text-accent-700" : "text-muted")}
                >
                  <span className={cn("grid h-8 w-14 place-items-center rounded-full transition-[background-color,box-shadow] duration-[var(--dur)] ease-resorte", activa && "bg-accent-100 shadow-[inset_0_0_0_1px_var(--accent-200)]")}>
                    <Icono aria-hidden className="size-6 stroke-[1.75]" />
                  </span>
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
