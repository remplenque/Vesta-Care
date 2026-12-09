"use client";
import {
  ArrowRightLeft,

  BookOpen,
  FileText,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  ShieldCheck,
  SquareDashed,
  Users,
  Watch,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { hora, ROL_TEXTO, TURNO_TEXTO } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import { useSesion } from "@/lib/sesion";
import { useVivo } from "@/lib/vivo";
import { Logotipo, Isotipo } from "@/components/marca/marca";
import { EnVivo } from "@/components/vesta/sync-indicator";
import { Button } from "@/components/ui/button";
import { Notificaciones } from "./notificaciones";
import { useTituloDocumento } from "./guardia";

const NAV = [
  { ruta: "turno", texto: "Turno", icono: LayoutDashboard },
  { ruta: "residentes", texto: "Residentes", icono: Users },
  { ruta: "plano", texto: "Plano", icono: SquareDashed },
  { ruta: "dispositivos", texto: "Dispositivos", icono: Watch },
  { ruta: "consentimientos", texto: "Consentimientos", icono: ShieldCheck },
  { ruta: "bitacora", texto: "Bitácora", icono: FileText },
  { ruta: "traslados", texto: "Traslados", icono: ArrowRightLeft },
  { ruta: "planes", texto: "Planes", icono: Gauge },
] as const;

export function ShellEleam({ slug, children }: { slug: string; children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [colapsado, setColapsado] = useState(false);
  const { yo, salir } = useSesion();
  const org = useVivo((s) => s.org);
  const rol = useVivo((s) => s.rol);
  const conexion = useVivo((s) => s.conexion);
  const urgentes = useTituloDocumento();
  const abiertas = useVivo((s) => Object.values(s.alertas).filter((a) => a.estado === "abierta").length);
  const ahora = useAhora(1000);

  const nav = (
    <nav aria-label="Secciones" className="flex flex-col gap-0.5">
      {NAV.map(({ ruta, texto, icono: Icono }) => {
        const activa = path?.startsWith(`/eleam/${slug}/${ruta}`);
        return (
          <Link
            key={ruta}
            href={`/eleam/${slug}/${ruta}`}
            onClick={() => setAbierto(false)}
            aria-current={activa ? "page" : undefined}
            title={colapsado ? texto : undefined}
            className={cn(
              "flex h-11 items-center gap-3 rounded-md px-3 text-small font-medium transition-colors duration-[var(--dur-fast)] focus-visible:shadow-focus focus-visible:outline-none",
              activa ? "bg-accent-50 text-accent-700" : "text-muted hover:bg-surface-2 hover:text-text",
              colapsado && "justify-center px-0",
            )}
          >
            <Icono aria-hidden className="size-5 shrink-0 stroke-[1.75]" />
            {!colapsado && texto}
            {ruta === "turno" && abiertas > 0 && !colapsado && (
              <span className="tnum ml-auto rounded-full bg-crit-bg px-2 text-caption text-crit">{abiertas}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  const lateral = (
    <div className="flex h-full flex-col gap-6 p-3">
      <div className={cn("flex items-center justify-between px-2 pt-2", colapsado && "justify-center px-0")}>
        {colapsado ? <Isotipo /> : <Logotipo />}
      </div>
      {!colapsado && (
        <div className="rounded-lg border border-border bg-surface px-3 py-2.5">
          <p className="text-caption text-muted">Residencia</p>
          <p className="truncate text-small font-semibold">{org?.nombre}</p>
          <p className="text-caption text-muted">{org?.plan === "eleam_pro" ? "ELEAM Pro · 3D" : "ELEAM Base · 2.5D"}</p>
        </div>
      )}
      {nav}
      <div className="mt-auto flex flex-col gap-2">
        {!colapsado && (
          <Link
            href="/demo/simulador"
            className="flex h-10 items-center gap-2 rounded-md px-3 text-small text-muted hover:bg-surface-2 hover:text-text"
          >
            <BookOpen aria-hidden className="size-4 stroke-[1.75]" /> Panel del simulador
          </Link>
        )}
        <div className={cn("flex items-center gap-3 rounded-lg px-2 py-2", colapsado && "justify-center")}>
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-100 text-caption font-semibold text-accent-700">
            {yo?.nombre
              .split(" ")
              .map((x) => x[0])
              .slice(0, 2)
              .join("")}
          </span>
          {!colapsado && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-small font-medium">{yo?.nombre}</p>
              <p className="truncate text-caption text-muted">
                {ROL_TEXTO[rol ?? ""] ?? rol}
                {yo?.turno ? ` · ${TURNO_TEXTO[yo.turno] ?? yo.turno}` : ""}
              </p>
            </div>
          )}
          {!colapsado && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Salir"
              onClick={() => {
                salir();
                router.push("/");
              }}
            >
              <LogOut aria-hidden />
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh">
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 border-r border-border bg-bg transition-[width] duration-[var(--dur-slow)] ease-vesta lg:block",
          colapsado ? "w-[72px]" : "w-60",
        )}
      >
        {lateral}
      </aside>
      {abierto && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menú">
          <button className="absolute inset-0 bg-text/20" aria-label="Cerrar menú" onClick={() => setAbierto(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 animate-entra border-r border-border bg-bg">
            <Button variant="ghost" size="icon" className="absolute right-2 top-2" aria-label="Cerrar menú" onClick={() => setAbierto(false)}>
              <X aria-hidden />
            </Button>
            {lateral}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-border bg-bg/90 px-3 backdrop-blur-sm sm:px-5">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Abrir menú" onClick={() => setAbierto(true)}>
            <Menu aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden lg:inline-flex"
            aria-label={colapsado ? "Expandir barra lateral" : "Contraer barra lateral"}
            onClick={() => setColapsado((c) => !c)}
          >
            <PanelLeftClose aria-hidden className={cn("transition-transform", colapsado && "rotate-180")} />
          </Button>
          <EnVivo estado={conexion === "en_vivo" ? "en_vivo" : conexion === "conectando" ? "conectando" : "reconectando"} />
          <span className="tnum hidden text-small text-muted sm:inline" aria-label="Hora de la residencia">
            {ahora ? hora(new Date(ahora).toISOString()) : ""}
          </span>
          <div className="ml-auto flex items-center gap-2">
            {urgentes > 0 ? (
              <Link
                href={`/eleam/${slug}/turno`}
                className="inline-flex h-9 animate-entra items-center gap-2 rounded-full bg-crit-bg px-3 text-small font-semibold text-crit max-sm:h-11"
              >
                <span className="relative grid size-2 place-items-center">
                  <span aria-hidden className="pulso-fijo absolute size-2 animate-pulso rounded-full bg-crit-dot" />
                  <span aria-hidden className="size-2 rounded-full bg-crit-dot" />
                </span>
                {urgentes} urgente{urgentes > 1 ? "s" : ""}
              </Link>
            ) : (
              <span className="hidden text-small text-muted sm:inline">{abiertas ? `${abiertas} alerta${abiertas > 1 ? "s" : ""} abierta${abiertas > 1 ? "s" : ""}` : "Sin alertas abiertas"}</span>
            )}
            <Notificaciones />
          </div>
        </header>
        <main id="contenido" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}

