"use client";
import { ArrowRight, BookOpen, Building2, HeartHandshake, LoaderCircle, LockKeyhole, Mail, Play } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ErrorApi } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { cn } from "@/lib/cn";
import { ROL_TEXTO, TURNO_TEXTO } from "@/lib/formato";
import { rutaInterna, rutaPropia } from "@/lib/ruta";
import { useSesion } from "@/lib/sesion";
import type { UsuarioDemo, Yo } from "@/lib/tipos";
import { FormularioAcceso } from "@/components/acceso";
import { Logotipo } from "@/components/marca/marca";
import { TemaBoton } from "@/components/shell/tema-boton";
import { Button } from "@/components/ui/button";

type Modo = "ELEAM" | "FAMILIA";

export function Entrada() {
  const router = useRouter();
  const { entrar, yo, vencida, cargar } = useSesion();
  const volver = rutaInterna(useSearchParams().get("volver"));
  const [conCorreo, setConCorreo] = useState(false);
  const [modo, setModo] = useState<Modo>("ELEAM");
  const [entrando, setEntrando] = useState<string | null>(null);
  const { data: usuarios, isError, error, isFetching, refetch } = useQuery({ queryKey: ["demo-usuarios"], queryFn: () => api<UsuarioDemo[]>("demo/usuarios") });
  const demo = !(error instanceof ErrorApi && error.status === 404); // fuera de la demo la API no muestra las cuentas
  useEffect(() => {
    cargar();
  }, [cargar]);

  const lista = (usuarios ?? []).filter((u) =>
    u.roles.some((r) => (modo === "ELEAM" ? r.org_tipo === "ELEAM" && r.rol !== "familiar_vinculado" : r.org_tipo === "FAMILIA" || r.rol === "familiar_vinculado")),
  );

  const seguir = (y: Yo) => {
    const slugs = [...y.membresias, ...y.vinculos].map((m) => m.org.slug);
    router.push(volver && rutaPropia(volver, slugs) ? volver : (y.destino ?? "/"));
  };
  const ingresar = async (u: UsuarioDemo) => {
    setEntrando(u.email);
    try {
      seguir(await entrar(u.email));
    } catch (e) {
      avisar((e as Error).message, "error");
      setEntrando(null);
    }
  };

  return (
    <main id="contenido" className="min-h-dvh">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-12 px-5 pb-16 pt-8 sm:px-8 sm:pt-12">
        <header className="flex items-center justify-between">
          <Logotipo />
          <nav className="flex items-center gap-1 text-small" aria-label="Enlaces de la demo">
            <TemaBoton />
            <Link href="/explica/como-funciona" className="hidden h-10 items-center gap-2 rounded-md px-3 text-muted hover:bg-surface-2 hover:text-text sm:inline-flex">
              <BookOpen aria-hidden className="size-4 stroke-[1.75]" /> Cómo funciona
            </Link>
            {demo && (
              <Link href="/demo/simulador" className="inline-flex h-10 items-center gap-2 rounded-md px-3 text-muted hover:bg-surface-2 hover:text-text">
                <Play aria-hidden className="size-4 stroke-[1.75]" /> Simulador
              </Link>
            )}
            {yo && (
              <Link href={yo.destino} className="inline-flex h-10 items-center gap-2 rounded-md bg-accent-50 px-3 font-medium text-accent-700">
                Seguir como {yo.nombre.split(" ")[0]} <ArrowRight aria-hidden className="size-4" />
              </Link>
            )}
          </nav>
        </header>

        {vencida && !yo && (
          <div role="status" className="vidrio -mb-4 flex animate-aparece items-center gap-3 rounded-lg border border-accent-300 bg-bg px-4 py-3 shadow-1">
            <LockKeyhole aria-hidden className="size-5 shrink-0 stroke-[1.75] text-accent-700" />
            <p className="min-w-0 flex-1 text-small text-text">
              <strong className="font-semibold">Tu sesión terminó.</strong> La cerramos para cuidar los datos de las personas. Entra de nuevo
              {volver ? " y sigues donde estabas." : "."}
            </p>
            <a href="#entrar" className="-my-1 inline-flex h-11 shrink-0 items-center rounded-md px-2 text-small font-semibold text-accent-700 hover:underline focus-visible:shadow-focus focus-visible:outline-none lg:hidden">
              Entrar
            </a>
          </div>
        )}

        <section className="grid grid-cols-1 items-end gap-10 lg:grid-cols-[1.1fr_1fr]">
          <div className="animate-entra">
            {demo && (
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-bg px-3 py-1 text-small text-muted">
                <span aria-hidden className="size-2 animate-respira rounded-full bg-ok-dot" /> Demo con datos simulados
              </p>
            )}
            <h1 className="font-display text-[40px] font-bold leading-[48px] tracking-[-0.02em] text-text sm:text-[52px] sm:leading-[60px]">
              Saber que están bien,
              <br />
              <span className="text-accent-600">con el reloj que ya tienen.</span>
            </h1>
            <p className="mt-5 max-w-xl text-body text-muted sm:text-[18px] sm:leading-7">
              Vesta reúne caídas, botón SOS, pulso, oxígeno y salidas de cualquier reloj inteligente en una sola vista tranquila: para el equipo de
              turno de una residencia y para la familia que cuida desde lejos.
            </p>
          </div>
          {demo ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Entrar como">
            {(
              [
                { m: "ELEAM", t: "Soy una residencia", d: "Gemelo del edificio, cola de alertas y bitácora del turno.", I: Building2 },
                { m: "FAMILIA", t: "Cuido a un familiar", d: "Cómo está hoy, en lenguaje claro, y avisos solo cuando importa.", I: HeartHandshake },
              ] as const
            ).map(({ m, t, d, I }) => (
              <button
                key={m}
                role="radio"
                aria-checked={modo === m}
                onClick={() => setModo(m)}
                className={cn(
                  "vidrio elevable group flex min-h-44 flex-col items-start gap-3 rounded-xl border bg-bg p-5 text-left shadow-1 focus-visible:shadow-focus focus-visible:outline-none",
                  modo === m ? "border-2 border-accent-500 shadow-acento" : "border-border hover:border-border-strong",
                )}
              >
                <span className={cn("grid size-11 place-items-center rounded-lg", modo === m ? "bg-accent-500 text-on-accent" : "bg-accent-50 text-accent-600")}>
                  <I aria-hidden className="size-6 stroke-[1.75]" />
                </span>
                <span className="font-display text-h3 font-semibold text-text">{t}</span>
                <span className="text-small text-muted">{d}</span>
              </button>
            ))}
          </div>
          ) : (
            <div id="entrar" className="vidrio scroll-mt-4 rounded-xl border border-border bg-bg p-5 shadow-1 sm:p-6">
              <h2 className="mb-4 text-h2 font-semibold">Entra a tu cuenta</h2>
              <FormularioAcceso alEntrar={seguir} />
            </div>
          )}
        </section>

        {demo && (
          <section id="entrar" aria-labelledby="usuarios-demo" className="scroll-mt-4">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="usuarios-demo" className="text-h2 font-semibold">
                Entra con un clic
              </h2>
              <p className="text-small text-muted">Contraseña de todos: vesta1234</p>
            </div>
            {isError && (
              <div role="alert" className="vidrio mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-bg p-4">
                <p className="text-small text-text">
                  {(error as Error).message}
                  {process.env.NODE_ENV === "development" && (
                    <span className="block text-muted">
                      ¿Está corriendo <code className="font-mono">make api</code> en el puerto 8000?
                    </span>
                  )}
                </p>
                <Button variant="secondary" size="sm" loading={isFetching} onClick={() => refetch()}>
                  Reintentar
                </Button>
              </div>
            )}
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(usuarios ? lista : isError ? [] : Array.from({ length: 6 }, () => null)).map((u, i) => (
                <li key={u?.id ?? i} className="animate-entra" style={{ animationDelay: `${i * 30}ms` }}>
                  {u ? (
                    <button
                      onClick={() => ingresar(u)}
                      disabled={!!entrando}
                      className="vidrio elevable group flex w-full items-center gap-3 rounded-lg border border-border bg-bg p-4 text-left shadow-1 hover:border-accent-300 focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-60"
                    >
                      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent-100 text-small font-semibold text-accent-700">
                        {u.nombre
                          .split(" ")
                          .map((x) => x[0])
                          .slice(0, 2)
                          .join("")}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-semibold">{u.nombre}</span>
                        {u.roles.map((r) => (
                          <span key={r.org_slug + r.rol + (r.persona ?? "")} className="line-clamp-2 text-small text-muted">
                            {ROL_TEXTO[r.rol] ?? r.rol}
                            {u.turno ? ` · ${TURNO_TEXTO[u.turno] ?? u.turno}` : ""} · {r.persona ? `${r.persona} en ` : ""}
                            {r.org}
                          </span>
                        ))}
                      </span>
                      {entrando === u.email ? (
                        <LoaderCircle aria-label="Entrando" className="size-5 animate-spin text-accent-600" />
                      ) : (
                        <ArrowRight aria-hidden className="size-5 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent-600" />
                      )}
                    </button>
                  ) : (
                    <div className="vidrio h-[78px] rounded-lg border border-border bg-bg" aria-hidden />
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-6">
              <Button variant="ghost" aria-expanded={conCorreo} aria-controls="con-correo" onClick={() => setConCorreo((v) => !v)}>
                <Mail aria-hidden /> Entrar con correo y contraseña
              </Button>
              <div id="con-correo" hidden={!conCorreo} className="vidrio mt-3 max-w-md rounded-xl border border-border bg-bg p-5 shadow-1">
                {conCorreo && <FormularioAcceso alEntrar={seguir} />}
              </div>
            </div>
          </section>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6 text-small text-muted">
          <p>Vesta: la diosa romana del hogar y su fuego.{demo && " Todos los datos de esta demo son ficticios."}</p>
          <div className="flex gap-4">
            <Link href="/explica" className="inline-flex min-h-11 items-center hover:text-text">Explicadores</Link>
            <Link href="/_sistema" className="inline-flex min-h-11 items-center hover:text-text">Sistema de diseño</Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
