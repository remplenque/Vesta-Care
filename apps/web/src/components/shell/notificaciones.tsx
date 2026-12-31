"use client";
import { Bell } from "lucide-react";
import { Popover } from "radix-ui";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { conPrevio } from "@/lib/previo";
import { cn } from "@/lib/cn";
import { hace } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import type { Notificacion } from "@/lib/tipos";
import { useVivo } from "@/lib/vivo";

export function Notificaciones() {
  const pulso = useVivo((s) => s.notificaciones.length);
  const ahora = useAhora(30000);
  const { data = [], refetch } = useQuery({
    ...conPrevio(["notificaciones", pulso], 1),
    queryFn: () => api<Notificacion[]>("notificaciones"),
    refetchInterval: 60_000,
  });
  const sinLeer = data.filter((n) => !n.leida).length;
  return (
    <Popover.Root
      onOpenChange={async (o) => {
        if (!o && sinLeer) {
          await api("notificaciones/leer", { method: "POST" }).catch(() => {});
          refetch();
        }
      }}
    >
      <Popover.Trigger
        className="cede relative grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text focus-visible:shadow-focus focus-visible:outline-none"
        aria-label={sinLeer ? `Notificaciones, ${sinLeer} sin leer` : "Notificaciones"}
      >
        <Bell aria-hidden className="size-5 stroke-[1.75]" />
        {sinLeer > 0 && (
          <span className="tnum absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-accent-500 px-1 text-[11px] font-semibold leading-4 text-on-accent">
            {sinLeer}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="vidrio-flotante vidrio-grueso flota z-50 origin-[var(--radix-popover-content-transform-origin)] w-[min(360px,calc(100vw-24px))] animate-aparece rounded-lg border border-border-strong data-[state=closed]:animate-se-va focus:outline-none"
        >
          <p className="border-b border-border px-4 py-3 text-small font-semibold">Notificaciones</p>
          <ul className="max-h-96 overflow-y-auto">
            {data.length === 0 && <li className="px-4 py-6 text-center text-small text-muted">Nada nuevo por ahora.</li>}
            {data.map((n) => (
              <li key={n.id} className={cn("border-b border-border px-4 py-3 last:border-0", !n.leida && "bg-accent-50")}>
                <p className="text-small font-medium text-text">{n.titulo}</p>
                <p className="text-small text-muted">{n.cuerpo}</p>
                <p className="mt-1 text-caption text-muted">{hace(n.creada_en, ahora)}</p>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
