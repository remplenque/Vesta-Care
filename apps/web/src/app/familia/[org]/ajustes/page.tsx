"use client";
import { ArrowRightLeft, ChevronRight, CreditCard, LogOut, Monitor, Moon, ShieldCheck, Sun, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { ROL_TEXTO } from "@/lib/formato";
import { useSesion } from "@/lib/sesion";
import { useVivo } from "@/lib/vivo";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { elegirTema, usePreferenciaTema, type PreferenciaTema } from "@/lib/tema";

function Fila({ href, icono: I, titulo, texto }: { href: string; icono: typeof Users; titulo: string; texto: string }) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-4 px-4 py-3.5 hover:bg-surface focus-visible:shadow-focus focus-visible:outline-none">
        <I aria-hidden className="size-5 stroke-[1.75] text-accent-500" />
        <span className="flex-1">
          <span className="block text-body font-medium">{titulo}</span>
          <span className="block text-small text-muted">{texto}</span>
        </span>
        <ChevronRight aria-hidden className="size-4 text-subtle" />
      </Link>
    </li>
  );
}

export default function Ajustes() {
  const { org } = useParams<{ org: string }>();
  const router = useRouter();
  const yo = useSesion((s) => s.yo);
  const salir = useSesion((s) => s.salir);
  const recargar = useSesion((s) => s.recargar);
  const rol = useVivo((s) => s.rol);
  const orgId = useVivo((s) => s.org?.id);
  const vinculado = rol === "familiar_vinculado";
  const [ocupado, setOcupado] = useState<string | null>(null);
  const pref = usePreferenciaTema();
  const cambiar = async (pid: string, campo: "recibe_criticas" | "conexion_familia_activa", valor: boolean) => {
    setOcupado(pid + campo);
    try {
      await api(`personas/${pid}/vinculo`, { method: "PATCH", json: { [campo]: valor } });
      await recargar();
      avisar(campo === "recibe_criticas" ? (valor ? "Recibirás las alertas urgentes." : "Ya no recibirás alertas urgentes.") : valor ? "Conexión Familia activa." : "Conexión Familia pausada.");
    } catch (e) {
      avisar((e as Error).message, "error");
    } finally {
      setOcupado(null);
    }
  };
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6 p-4 pb-28 sm:p-6 sm:pb-10">
      <header>
        <h1 className="font-display text-h1 font-bold">Ajustes</h1>
        {yo && (
          <p className="mt-1 text-body text-muted">
            {yo.nombre} · {ROL_TEXTO[rol ?? ""] ?? rol}
          </p>
        )}
      </header>
      {vinculado ? (
        <section aria-labelledby="vin-t" className="vidrio rounded-xl border border-border bg-bg shadow-1">
          <h2 id="vin-t" className="border-b border-border px-4 py-3 text-h3 font-semibold">
            Conexión Familia
          </h2>
          <ul className="divide-y divide-border">
            {yo?.vinculos.filter((v) => v.org.id === orgId).map((v) => (
              <li key={v.persona_id} className="flex flex-col gap-3 px-4 py-4">
                <p className="text-body font-medium">
                  {v.persona_nombre} · <span className="text-muted">{v.org.nombre}</span>
                </p>
                <label className="flex items-center justify-between gap-4 text-body">
                  <span>
                    Conexión Familia activa
                    <span className="block text-small text-muted">$5.990 al mes. La residencia recibe una parte.</span>
                  </span>
                  <Switch
                    checked={v.conexion_familia_activa}
                    disabled={ocupado === v.persona_id + "conexion_familia_activa"}
                    onCheckedChange={(c) => cambiar(v.persona_id, "conexion_familia_activa", c)}
                  />
                </label>
                <label className="flex items-center justify-between gap-4 text-body">
                  <span>
                    Avisarme de alertas urgentes
                    <span className="block text-small text-muted">SOS y posibles caídas, al instante.</span>
                  </span>
                  <Switch checked={v.recibe_criticas} disabled={ocupado === v.persona_id + "recibe_criticas"} onCheckedChange={(c) => cambiar(v.persona_id, "recibe_criticas", c)} />
                </label>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <ul className="vidrio divide-y divide-border overflow-hidden rounded-xl border border-border bg-bg shadow-1">
          <Fila href={`/familia/${org}/circulo`} icono={Users} titulo="Círculo de cuidado" texto="Quién recibe las alertas" />
          <Fila href={`/familia/${org}/consentimiento`} icono={ShieldCheck} titulo="Consentimiento" texto="Qué se comparte y con quién" />
          <Fila href={`/familia/${org}/planes`} icono={CreditCard} titulo="Plan" texto="Gratis o Familia Plus" />
          {rol === "cuidador_principal" && (
            <Fila href={`/familia/${org}/trasladar`} icono={ArrowRightLeft} titulo="Trasladar a una residencia" texto="Con su historial y su reloj" />
          )}
        </ul>
      )}
      <section aria-labelledby="apariencia-t" className="vidrio flex flex-col gap-3 rounded-xl border border-border bg-bg p-4 shadow-1">
        <div>
          <h2 id="apariencia-t" className="text-h3 font-semibold">
            Apariencia
          </h2>
          <p className="text-small text-muted">El modo oscuro cansa menos la vista de noche.</p>
        </div>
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
      </section>
      <button
        onClick={() => {
          salir();
          router.push("/");
        }}
        className="flex h-12 items-center gap-3 self-start rounded-md px-3 text-body text-muted hover:bg-bg hover:text-text"
      >
        <LogOut aria-hidden className="size-5" /> Cerrar sesión
      </button>
    </div>
  );
}
