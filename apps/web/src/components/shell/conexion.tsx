"use client";
import { CloudOff } from "lucide-react";
import { useEffect, useState } from "react";
import { reconectarYa } from "@/lib/socket";
import { useVivo } from "@/lib/vivo";
import { Button } from "@/components/ui/button";

const GRACIA_MS = 3000; // un corte de un segundo no es noticia

/** Segundos sin conexión, o null si está al día (o el corte recién empieza). */
export function useSinConexion(): number | null {
  const desde = useVivo((s) => s.sinConexionDesde);
  const [ahora, setAhora] = useState(0);
  useEffect(() => {
    if (desde == null) return;
    const id = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [desde]);
  if (desde == null || ahora - desde < GRACIA_MS) return null;
  return Math.floor((ahora - desde) / 1000);
}

const cuanto = (s: number) => (s < 60 ? "hace unos segundos" : s < 3600 ? `hace ${Math.floor(s / 60)} min` : `hace más de ${Math.floor(s / 3600)} h`);

/**
 * Franja que aparece cuando se corta la conexión, en todas las pantallas y tamaños. Una vista de cuidado que se queda
 * quieta sin decirlo es peor que una caída: la gente cree que todo está bien (D-068).
 */
export function AvisoConexion() {
  const s = useSinConexion();
  return (
    <div role="status" className="px-3 sm:px-5">
      {s != null && (
        <div className="mx-auto mb-2 flex max-w-[960px] animate-aparece items-center gap-3 rounded-lg border border-warn/40 bg-warn-bg px-4 py-2 shadow-1">
          <CloudOff aria-hidden className="size-5 shrink-0 stroke-[1.75] text-warn" />
          <p className="min-w-0 flex-1 text-small text-text">
            <strong className="font-semibold">Sin conexión.</strong> Lo que ves es de {cuanto(s)}<span className="max-sm:hidden"> y puede haber cambiado. Seguimos intentando</span>.
          </p>
          <Button size="sm" variant="secondary" onClick={reconectarYa}>
            Reintentar<span className="max-sm:hidden"> ahora</span>
          </Button>
        </div>
      )}
    </div>
  );
}
