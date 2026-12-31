"use client";
import { BookOpen, ClipboardList, LayoutDashboard, LogOut, Monitor, Moon, Sun, UserRound, Users, Watch } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { hora, ROL_TEXTO, TURNO_TEXTO } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import { useSesion } from "@/lib/sesion";
import { elegirTema, usePreferenciaTema, type PreferenciaTema } from "@/lib/tema";
import { useVivo } from "@/lib/vivo";
import { Logotipo } from "@/components/marca/marca";
import { EnVivo } from "@/components/vesta/sync-indicator";
import { Menu, MenuContenido, MenuDisparador, MenuEtiqueta, MenuGrupoRadio, MenuItem, MenuItemRadio, MenuSeparador } from "@/components/ui/menu";
import { Lente } from "@/components/ui/lente";
import { AvisoConexion } from "./conexion";
import { Notificaciones } from "./notificaciones";
import { TemaBoton } from "./tema-boton";
import { useTituloDocumento } from "./guardia";

/** Las tres vistas del turno. Registros (bitácora, traslados, consentimientos) y el perfil con los planes van en el menú del perfil. */
const NAV = [
  { ruta: "turno", texto: "Turno", icono: LayoutDashboard },
  { ruta: "residentes", texto: "Residentes", icono: Users },
  { ruta: "dispositivos", texto: "Dispositivos", icono: Watch },
] as const;

export const iniciales = (nombre?: string) =>
  (nombre ?? "")
    .split(" ")
    .map((x) => x[0])
    .slice(0, 2)
    .join("");

/** Shell ELEAM: barra superior de vidrio con las tres vistas al centro. En teléfono las vistas bajan a una segunda fila. */
export function ShellEleam({ slug, children }: { slug: string; children: ReactNode }) {
  const path = usePathname();
  const conexion = useVivo((s) => s.conexion);
  const urgentes = useTituloDocumento();
  const abiertas = useVivo((s) => Object.values(s.alertas).filter((a) => a.estado === "abierta").length);
  const ahora = useAhora(1000);

  const pestanas = (movil: boolean) => (
    <nav aria-label="Secciones" className={cn(movil ? "@container px-3 pb-2 lg:hidden" : "hidden lg:block")}>
      <ul className={cn("vidrio-flotante capsula rounded-full border border-border p-1", movil ? "flex" : "flex items-center gap-0.5")}>
        <Lente enLista arrastrable className="bg-accent-500 shadow-acento" />
        {NAV.map(({ ruta, texto, icono: Icono }) => {
          const activa = path?.startsWith(`/eleam/${slug}/${ruta}`);
          return (
            <li key={ruta} className={cn("min-w-0", movil && "flex-auto")}>
              <Link
                href={`/eleam/${slug}/${ruta}`}
                aria-current={activa ? "page" : undefined}
                className={cn(
                  "relative z-[1] flex items-center justify-center gap-2 rounded-full font-semibold transition-colors duration-[var(--dur)] ease-resorte focus-visible:shadow-focus focus-visible:outline-none",
                  movil ? "h-11 px-[6px] text-[min(0.875rem,4.8cqi)]" /* con letra grande crece hasta donde cabe, sin encimarse */ : "h-10 px-5 text-small",
                  activa ? "text-on-accent" : "text-muted hover:text-text",
                )}
              >
                <Icono aria-hidden className={cn("size-4 shrink-0 stroke-[2]", movil && "hidden @min-[22rem]:block")} />
                {texto}
                {ruta === "turno" && abiertas > 0 && (
                  <span
                    className={cn(
                      "tnum grid min-w-5 place-items-center rounded-full px-1.5 text-[12px] font-bold leading-5",
                      activa ? "bg-fondo text-text" : "bg-crit-bg text-crit",
                    )}
                  >
                    {abiertas}
                    <span className="sr-only"> alertas abiertas</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="barra">
        <div className="@container">
        <div className="grid h-14 grid-cols-[1fr_auto] items-center gap-3 px-3 sm:px-5 lg:h-16 lg:grid-cols-[1fr_auto_1fr]">
          <div className="vidrio-flotante capsula flex h-12 min-w-0 items-center gap-4 justify-self-start rounded-full border border-border px-4">
            <Link href={`/eleam/${slug}/turno`} aria-label="Vesta Care, turno" className="inline-flex min-h-11 shrink-0 items-center rounded-full">
              {/* Con una urgencia y poco ancho (o letra grande) queda solo el símbolo: la píldora urgente manda. */}
              <Logotipo tamano="sm" className={urgentes > 0 ? "[&>span]:hidden @min-[23rem]:[&>span]:inline" : "[&>span]:hidden @min-[19rem]:[&>span]:inline"} />
            </Link>
            <div className="hidden items-center gap-3 xl:flex">
              <span aria-hidden className="h-6 w-px bg-border" />
              <EnVivo estado={conexion === "en_vivo" ? "en_vivo" : conexion === "conectando" ? "conectando" : "reconectando"} />
              <span className="tnum text-small text-muted" aria-label="Hora de la residencia">
                {ahora ? hora(new Date(ahora).toISOString()) : ""}
              </span>
            </div>
          </div>
          {pestanas(false)}
          <div className="vidrio-flotante capsula flex h-12 items-center gap-1 justify-self-end rounded-full border border-border px-0.5 sm:gap-1.5">
            {urgentes > 0 ? (
              <Link
                href={`/eleam/${slug}/turno`}
                className="cede ml-1 inline-flex h-9 animate-aparece items-center gap-2 whitespace-nowrap rounded-full bg-crit-bg px-3 text-small font-bold text-crit max-sm:ml-0 max-sm:h-11"
              >
                <span className="relative grid size-2 place-items-center">
                  <span aria-hidden className="pulso-fijo absolute size-2 animate-pulso rounded-full bg-crit-dot" />
                  <span aria-hidden className="size-2 rounded-full bg-crit-dot" />
                </span>
                {urgentes} urgente{urgentes > 1 ? "s" : ""}
              </Link>
            ) : (
              <span className="ml-3 hidden text-small text-muted 2xl:inline">
                {abiertas ? `${abiertas} alerta${abiertas > 1 ? "s" : ""} abierta${abiertas > 1 ? "s" : ""}` : "Sin alertas abiertas"}
              </span>
            )}
            <TemaBoton className="max-sm:hidden" />
            <Notificaciones />
            <MenuPerfil slug={slug} />
          </div>
        </div>
        </div>
        {pestanas(true)}
        <AvisoConexion />
      </header>
      <main id="contenido" className="min-w-0 flex-1">
        {children}
      </main>
    </div>
  );
}

const TEMAS: { valor: PreferenciaTema; texto: string; icono: typeof Sun }[] = [
  { valor: "claro", texto: "Claro", icono: Sun },
  { valor: "oscuro", texto: "Oscuro", icono: Moon },
  { valor: "sistema", texto: "Como el sistema", icono: Monitor },
];

/** Menú del perfil: quién soy, el plan de la residencia, registros, apariencia y salir. */
function MenuPerfil({ slug }: { slug: string }) {
  const router = useRouter();
  const { yo, salir } = useSesion();
  const org = useVivo((s) => s.org);
  const rol = useVivo((s) => s.rol);
  const pref = usePreferenciaTema();
  const pro = org?.plan === "eleam_pro";
  return (
    <Menu>
      {/* Nombre accesible desde el contenido ("Perfil de …"), para que contenga el texto visible (WCAG 2.5.3). */}
      <MenuDisparador className="flex h-11 items-center gap-2 rounded-full p-1 transition-colors hover:bg-surface-2 focus-visible:shadow-focus focus-visible:outline-none data-[state=open]:bg-surface-2 lg:pr-3">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-500 text-caption font-bold text-on-accent shadow-1">
          {iniciales(yo?.nombre)}
        </span>
        <span className="sr-only">Perfil de </span>
        <span className="sr-only lg:hidden">{yo?.nombre ?? "usuario"}</span>
        <span className="hidden min-w-0 text-left lg:block">
          <span className="block max-w-36 truncate text-small font-semibold leading-tight">{yo?.nombre?.split(" ")[0]}</span>
          <span className="block max-w-36 truncate text-caption leading-tight text-muted">{ROL_TEXTO[rol ?? ""] ?? rol}</span>
        </span>
      </MenuDisparador>
      <MenuContenido>
        <div className="flex items-center gap-3 px-3 pb-3 pt-2">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent-500 text-small font-bold text-on-accent">{iniciales(yo?.nombre)}</span>
          <div className="min-w-0">
            <p className="truncate text-small font-semibold">{yo?.nombre}</p>
            <p className="truncate text-caption text-muted">
              {ROL_TEXTO[rol ?? ""] ?? rol}
              {yo?.turno ? ` · ${TURNO_TEXTO[yo.turno] ?? yo.turno}` : ""}
            </p>
          </div>
        </div>
        <div className="mx-1 mb-1.5 flex items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2">
          <span className="min-w-0">
            <span className="block truncate text-caption text-muted">{org?.nombre}</span>
            <span className="block text-small font-semibold">{pro ? "ELEAM Pro · 3D" : "ELEAM Base · 2.5D"}</span>
          </span>
          <span className="shrink-0 rounded-full bg-accent-100 px-2 py-0.5 text-caption font-semibold text-accent-700">Plan</span>
        </div>
        <MenuItem onSelect={() => router.push(`/eleam/${slug}/perfil`)}>
          <UserRound aria-hidden /> Mi perfil y plan
        </MenuItem>
        <MenuItem onSelect={() => router.push(`/eleam/${slug}/registro`)}>
          <ClipboardList aria-hidden />
          <span className="flex min-w-0 flex-col py-1.5">
            Registros
            <span className="text-caption font-normal text-subtle">Bitácora, traslados y consentimientos</span>
          </span>
        </MenuItem>
        <MenuSeparador />
        <MenuEtiqueta>Apariencia</MenuEtiqueta>
        <MenuGrupoRadio value={pref} onValueChange={(v) => elegirTema(v as PreferenciaTema)}>
          {TEMAS.map(({ valor, texto, icono: I }) => (
            <MenuItemRadio key={valor} value={valor} onSelect={(e) => e.preventDefault()}>
              <I aria-hidden /> {texto}
            </MenuItemRadio>
          ))}
        </MenuGrupoRadio>
        <MenuSeparador />
        <MenuItem onSelect={() => router.push("/demo/simulador")}>
          <BookOpen aria-hidden /> Panel del simulador
        </MenuItem>
        <MenuItem
          onSelect={() => {
            salir();
            router.push("/");
          }}
        >
          <LogOut aria-hidden /> Salir
        </MenuItem>
      </MenuContenido>
    </Menu>
  );
}
