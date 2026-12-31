"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Avisos } from "@/components/vesta/avisos";
import { ErrorApi } from "@/lib/api";
import { useBrillo } from "@/lib/brillo";
import { alCambiarSesion, escucharOtrasPestanas } from "@/lib/sesion";

export function Providers({ children }: { children: ReactNode }) {
  useBrillo();
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
            // Un 401, 403 o 404 no cambia por preguntar de nuevo: solo se reintenta un corte o una falla del servidor.
            retry: (n, e) => n < 1 && !(e instanceof ErrorApi && e.status >= 400 && e.status < 500),
          },
        },
      }),
  );
  useEffect(() => alCambiarSesion(() => qc.clear()), [qc]);
  useEffect(escucharOtrasPestanas, []);
  return (
    <QueryClientProvider client={qc}>
      <TooltipProvider delayDuration={200}>
        {children}
        <Avisos />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
