import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Encabezado({
  titulo,
  descripcion,
  acciones,
  className,
  migas,
}: {
  titulo: ReactNode;
  descripcion?: ReactNode;
  acciones?: ReactNode;
  className?: string;
  migas?: ReactNode;
}) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        {migas && <div className="mb-2 text-small text-muted">{migas}</div>}
        <h1 className="hyphens-auto text-h1 font-bold [overflow-wrap:anywhere]">{titulo}</h1>
        {descripcion && <p className="mt-1 max-w-2xl text-body text-muted">{descripcion}</p>}
      </div>
      {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
    </div>
  );
}

export function Pagina({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-[1200px] p-4 sm:p-6 lg:p-8", className)}>{children}</div>;
}
