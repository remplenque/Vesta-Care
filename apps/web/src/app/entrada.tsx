"use client";
import { ArrowRight, BookOpen, Building2, HeartHandshake, LoaderCircle, Play } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { cn } from "@/lib/cn";
import { ROL_TEXTO, TURNO_TEXTO } from "@/lib/formato";
import { useSesion } from "@/lib/sesion";
import type { UsuarioDemo } from "@/lib/tipos";
import { Logotipo } from "@/components/marca/marca";
import { TemaBoton } from "@/components/shell/tema-boton";

type Modo = "ELEAM" | "FAMILIA";

export function Entrada() {
  const router = useRouter();
  const { entrar, yo, cargar } = useSesion();
  const [modo, setModo] = useState<Modo>("ELEAM");
  const [entrando, setEntrando] = useState<string | null>(null);
  const { data: usuarios, isError } = useQuery({ queryKey: ["demo-usuarios"], queryFn: () => api<UsuarioDemo[]>("demo/usuarios") });
  useEffect(() => {
    cargar();
  }, [cargar]);

  const lista = (usuarios ?? []).filter((u) =>
    u.roles.some((r) => (modo === "ELEAM" ? r.org_tipo === "ELEAM" && r.rol !== "familiar_vinculado" : r.org_tipo === "FAMILIA" || r.rol === "familiar_vinculado")),
  );

  const ingresar = async (u: UsuarioDemo) => {
    setEntrando(u.email);
    try {
      const y = await entrar(u.email);
      router.push(y.destino);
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
            <Link href="/demo/simulador" className="inline-flex h-10 items-center gap-2 rounded-md px-3 text-muted hover:bg-surface-2 hover:text-text">
              <Play aria-hidden className="size-4 stroke-[1.75]" /> Simulador
            </Link>
            {yo && (
              <Link href={yo.destino} className="inline-flex h-10 items-center gap-2 rounded-md bg-accent-50 px-3 font-medium text-accent-700">
                Seguir como {yo.nombre.split(" ")[0]} <ArrowRight aria-hidden className="size-4" />
              </Link>
            )}
          </nav>
        </header>

        <section className="grid grid-cols-1 items-end gap-10 lg:grid-cols-[1.1fr_1fr]">
          <div className="animate-entra">
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-bg px-3 py-1 text-small text-muted">
              <span aria-hidden className="size-2 animate-respira rounded-full bg-ok-dot" /> Demo con datos simulados
            </p>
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
        </section>

        <section aria-labelledby="usuarios-demo">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="usuarios-demo" className="text-h2 font-semibold">
              Entra con un clic
            </h2>
            <p className="text-small text-muted">Contraseña de todos: vesta1234</p>
          </div>
          {isError && (
            <p className="vidrio rounded-lg border border-border bg-bg p-4 text-small text-muted">
              No pudimos hablar con la API. ¿Está corriendo <code className="font-mono">make api</code> en el puerto 8000?
            </p>
          )}
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(usuarios ? lista : Array.from({ length: 6 }, () => null)).map((u, i) => (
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
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6 text-small text-muted">
          <p>Vesta: la diosa romana del hogar y su fuego. Todos los datos de esta demo son ficticios.</p>
          <div className="flex gap-4">
            <Link href="/explica" className="inline-flex min-h-11 items-center hover:text-text">Explicadores</Link>
            <Link href="/_sistema" className="inline-flex min-h-11 items-center hover:text-text">Sistema de diseño</Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
