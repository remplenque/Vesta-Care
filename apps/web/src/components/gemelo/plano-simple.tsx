"use client";
// El plano sin WebGL: las mismas zonas, personas y alertas en HTML plano. Es lo que ve un equipo sin tarjeta gráfica o
// con la aceleración apagada, donde el gemelo no puede dibujarse y antes se caía el turno completo.
import { cn } from "@/lib/cn";
import type { Zona } from "@/lib/tipos";
import { PersonaAvatar } from "@/components/vesta/persona-avatar";
import { franjaFuera, limites, posicionesMarcadores } from "./geometria";
import { severidadPorZona } from "./severidad";
import { ZONA_TOKEN, type PropsGemelo } from "./tipos";

type Rect = { x: number; y: number; w: number; h: number };

export function PlanoSimple({ plano, personas, alertas, modo, seleccion, onSeleccionar, piso, etiqueta, className }: PropsGemelo) {
  const L = limites(plano);
  const pos = posicionesMarcadores(personas, plano, L, modo === "3d");
  const sev = severidadPorZona(alertas);
  const pisos = plano.pisos.filter((p) => piso == null || p.id === piso || !plano.pisos.some((q) => q.id === piso));
  const fuera = franjaFuera(plano);
  const hayFuera = [...pos.values()].some((p) => p.zona === "fuera");
  return (
    <div role="group" aria-roledescription="plano" aria-label={etiqueta} data-gemelo="simple" className={cn("flex flex-col gap-3 p-4", className)}>
      {/* Con dos pisos no caben a la vez: se desplaza, también con el teclado. */}
      <div className="min-h-0 grow overflow-auto rounded-lg [container-type:size] focus-visible:shadow-focus focus-visible:outline-none" {...(pisos.length > 1 ? { tabIndex: 0, role: "region", "aria-label": "Pisos del plano" } : {})}>
        <div className="flex min-h-full flex-col items-center justify-center gap-5" aria-hidden>
        {pisos.map((p, i) => {
          const zonas = plano.zonas.filter((z) => z.piso === p.id);
          const exterior = p.id === plano.pisos[0]?.id ? (plano.exterior ?? []) : [];
          const rects: Rect[] = [...zonas, ...exterior, ...(hayFuera && fuera && p.id === plano.pisos[0]?.id ? [fuera] : [])];
          if (!rects.length) return null;
          const x0 = Math.min(...rects.map((r) => r.x));
          const x1 = Math.max(...rects.map((r) => r.x + r.w));
          const y0 = Math.min(...rects.map((r) => r.y));
          const y1 = Math.max(...rects.map((r) => r.y + r.h));
          const px = (x: number) => `${((x - x0) / (x1 - x0)) * 100}%`;
          const py = (y: number) => `${((y1 - y) / (y1 - y0)) * 100}%`;
          const caja = (r: Rect) => ({ left: px(r.x), top: py(r.y + r.h), width: `${(r.w / (x1 - x0)) * 100}%`, height: `${(r.h / (y1 - y0)) * 100}%` });
          return (
            // Entra completo en el alto disponible; con dos pisos, uno por pantalla y se desplaza.
            <div key={p.id} className="flex w-full shrink-0 flex-col justify-center" style={{ maxWidth: `min(900px, calc((100cqh - 28px) * ${(x1 - x0) / (y1 - y0)}))`, minWidth: 260 }}>
              {plano.pisos.length > 1 && <p className="mb-1 text-caption font-semibold text-muted">{p.nombre}</p>}
              <div className="relative" style={{ aspectRatio: `${x1 - x0} / ${y1 - y0}` }} data-piso={i}>
                {exterior.map((e) => (
                  <Cuadro key={e.id} nombre={e.nombre} estilo={{ ...caja(e), background: "var(--zona-patio)" }} />
                ))}
                {zonas.map((z: Zona) => (
                  <Cuadro key={z.id} nombre={z.tipo === "pasillo" ? "" : z.nombre} sev={sev.get(z.id)} estilo={{ ...caja(z), background: `var(${ZONA_TOKEN[z.tipo]})` }} />
                ))}
                {personas.map((per) => {
                  const m = pos.get(per.id);
                  if (!m || m.piso !== p.id) return null;
                  return (
                    <button
                      key={per.id}
                      type="button"
                      tabIndex={-1}
                      onClick={() => onSeleccionar?.(per.id)}
                      className={cn("absolute z-[2] grid -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-fondo p-0.5 shadow-1", seleccion === per.id && "z-[3] shadow-focus")}
                      style={{ left: px(m.x + L.cx), top: py(L.cy - m.z) }}
                    >
                      <PersonaAvatar iniciales={per.iniciales} estado={per.estado} tamano="sm" />
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        </div>
      </div>
      <p className="shrink-0 text-caption text-muted">Este equipo no puede mostrar el plano en 3D. Las personas y las alertas son las mismas.</p>
    </div>
  );
}

function Cuadro({ nombre, sev, estilo }: { nombre: string; sev?: "critica" | "atencion" | "info"; estilo: React.CSSProperties }) {
  return (
    <div
      className={cn("@container absolute overflow-hidden rounded-sm border", sev === "critica" ? "z-[1] border-2 border-crit-dot" : sev === "atencion" ? "z-[1] border-2 border-warn-dot" : "border-border-strong")}
      style={estilo}
    >
      <span className={cn("block truncate px-1.5 py-0.5 text-caption font-medium", sev === "critica" ? "text-crit" : sev === "atencion" ? "text-warn" : "text-text")}>
        <span className="@max-[84px]:hidden">{nombre}</span>
        <span className="hidden @max-[84px]:inline">{nombre.replace(/^(\p{L}{3})\p{L}+(?=\s\S{1,4}$)/u, "$1.")}</span>
      </span>
    </div>
  );
}
