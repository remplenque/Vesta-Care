"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { rutaInterna } from "@/lib/ruta";
import { useSesion } from "@/lib/sesion";
import { useVivo } from "@/lib/vivo";

/** Atajo de la demo: /entrar?como=<correo>&ir=<ruta>. Entra con el usuario demo y abre la ruta. */
function Entrar() {
  const sp = useSearchParams();
  const router = useRouter();
  const entrar = useSesion((s) => s.entrar);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const como = sp.get("como");
    const ir = sp.get("ir");
    if (!como) {
      router.replace("/");
      return;
    }
    useVivo.setState({ slug: null, usuarioId: null });
    entrar(como)
      .then((yo) => router.replace(rutaInterna(ir) ?? yo?.destino ?? "/"))
      .catch((e: Error) => setError(e.message));
  }, [sp, entrar, router]);
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      {error ? (
        <p role="alert" className="text-body text-crit">
          No pudimos entrar: {error}
        </p>
      ) : (
        <p className="text-body text-muted" aria-busy="true">
          Entrando a la demo…
        </p>
      )}
    </main>
  );
}

export default function Pagina() {
  return (
    <Suspense>
      <Entrar />
    </Suspense>
  );
}
