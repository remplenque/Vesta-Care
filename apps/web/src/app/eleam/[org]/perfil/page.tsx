"use client";
import { BookOpen, Building2, ClipboardList, LogOut, Mail, Monitor, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ROL_TEXTO, TURNO_TEXTO } from "@/lib/formato";
import { useSesion } from "@/lib/sesion";
import { elegirTema, usePreferenciaTema, type PreferenciaTema } from "@/lib/tema";
import { useVivo } from "@/lib/vivo";
import { Encabezado, Pagina } from "@/components/vesta/encabezado";
import { PlanesVista } from "@/components/vesta/planes-vista";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { iniciales } from "@/components/shell/eleam";

/** Perfil: quién soy, la residencia, la apariencia y, dentro, los planes (antes era una sección del menú). */
export default function Perfil() {
  const { org: slug } = useParams<{ org: string }>();
  const router = useRouter();
  const { yo, salir } = useSesion();
  const org = useVivo((s) => s.org);
  const rol = useVivo((s) => s.rol);
  const pref = usePreferenciaTema();
  const pro = org?.plan === "eleam_pro";

  return (
    <Pagina>
      <Encabezado titulo="Mi perfil" descripcion="Tu cuenta, la residencia y el plan con que trabaja." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
          <span className="grid size-20 shrink-0 place-items-center rounded-full bg-accent-500 text-h2 font-extrabold text-on-accent shadow-acento">
            {iniciales(yo?.nombre)}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-h2 font-bold">{yo?.nombre}</h2>
            <p className="text-body text-muted">
              {ROL_TEXTO[rol ?? ""] ?? rol}
              {yo?.turno ? ` · ${TURNO_TEXTO[yo.turno] ?? yo.turno}` : ""}
            </p>
            <p className="mt-2 flex items-center gap-2 text-small text-muted">
              <Mail aria-hidden className="size-4 stroke-[1.75]" /> {yo?.email}
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              salir();
              router.push("/");
            }}
          >
            <LogOut aria-hidden /> Salir
          </Button>
        </Card>
        <Card className="flex flex-col gap-4 p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent-100 text-accent-700">
              <Building2 aria-hidden className="size-5 stroke-[1.75]" />
            </span>
            <div className="min-w-0">
              <p className="text-caption text-muted">Residencia</p>
              <p className="truncate text-h3 font-semibold">{org?.nombre}</p>
              <p className="text-small text-muted">{pro ? "ELEAM Pro · gemelo 3D con pisos" : "ELEAM Base · gemelo 2.5D"}</p>
            </div>
          </div>
          <div>
            <p className="mb-2 text-small font-medium">Apariencia</p>
            <Segmented<PreferenciaTema>
              etiqueta="Apariencia"
              valor={pref}
              onChange={elegirTema}
              opciones={[
                { valor: "claro", texto: <span className="inline-flex items-center gap-1.5"><Sun aria-hidden className="size-4" /> Claro</span> },
                { valor: "oscuro", texto: <span className="inline-flex items-center gap-1.5"><Moon aria-hidden className="size-4" /> Oscuro</span> },
                { valor: "sistema", texto: <span className="inline-flex items-center gap-1.5"><Monitor aria-hidden className="size-4" /> Sistema</span> },
              ]}
            />
          </div>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Link
          href={`/eleam/${slug}/registro`}
          className="vidrio elevable flex min-h-16 items-center gap-3 rounded-lg border border-border bg-bg px-4 py-3 shadow-1 focus-visible:shadow-focus focus-visible:outline-none"
        >
          <ClipboardList aria-hidden className="size-5 shrink-0 stroke-[1.75] text-accent-700" />
          <span>
            <span className="block text-small font-semibold">Registros</span>
            <span className="block text-caption text-muted">Bitácora, traslados y consentimientos</span>
          </span>
        </Link>
        <Link
          href="/demo/simulador"
          className="vidrio elevable flex min-h-16 items-center gap-3 rounded-lg border border-border bg-bg px-4 py-3 shadow-1 focus-visible:shadow-focus focus-visible:outline-none"
        >
          <BookOpen aria-hidden className="size-5 shrink-0 stroke-[1.75] text-accent-700" />
          <span>
            <span className="block text-small font-semibold">Panel del simulador</span>
            <span className="block text-caption text-muted">Escenarios de la demo</span>
          </span>
        </Link>
      </div>

      <section id="planes" aria-labelledby="planes-t" className="mt-10 scroll-mt-24">
        <h2 id="planes-t" className="text-h2 font-bold">
          Plan de la residencia
        </h2>
        <p className="mb-5 mt-1 max-w-2xl text-body text-muted">Empezar no cuesta nada. Crecer, cuando lo necesites.</p>
        <PlanesVista slug={slug} modoInicial="ELEAM" />
      </section>
    </Pagina>
  );
}
