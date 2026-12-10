"use client";
import { Bed, Box, LayoutTemplate, Plus, Redo2, Save, Trash2, Undo2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { api } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { cn } from "@/lib/cn";
import type { Plano, Zona } from "@/lib/tipos";
import { Button } from "@/components/ui/button";
import { Campo, Input, Select } from "@/components/ui/campo";
import { Segmented } from "@/components/ui/segmented";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/card";
import { Menu, MenuContenido, MenuDisparador, MenuItem } from "@/components/ui/menu";
import { useAncho } from "@/components/graficos/usar-ancho";

const Gemelo = dynamic(() => import("@/components/gemelo/gemelo"), { ssr: false });

export const TIPOS: { tipo: Zona["tipo"]; nombre: string; token: string; w: number; h: number }[] = [
  { tipo: "habitacion", nombre: "Habitación", token: "--zona-habitacion", w: 4, h: 5 },
  { tipo: "pasillo", nombre: "Pasillo", token: "--zona-pasillo", w: 12, h: 2 },
  { tipo: "comedor", nombre: "Comedor", token: "--zona-comun", w: 8, h: 6 },
  { tipo: "estar", nombre: "Sala de estar", token: "--zona-comun", w: 6, h: 6 },
  { tipo: "enfermeria", nombre: "Enfermería", token: "--zona-enfermeria", w: 4, h: 5 },
  { tipo: "banos", nombre: "Baños", token: "--zona-enfermeria", w: 3, h: 4 },
  { tipo: "hall", nombre: "Hall", token: "--zona-hall", w: 5, h: 5 },
  { tipo: "patio", nombre: "Patio", token: "--zona-patio", w: 8, h: 6 },
];
const META = Object.fromEntries(TIPOS.map((t) => [t.tipo, t]));

type Arrastre = { id: string; modo: "mover" | "redim"; x0: number; y0: number; z0: Zona } | null;

/** Plantilla (spec 10.3): pasillo central con N habitaciones a cada lado + hall y áreas comunes. */
export function plantilla(n: number, piso = "P1"): Plano {
  const ancho = 4;
  const largo = Math.max(n * ancho, 12);
  const zonas: Zona[] = [{ id: "PAS", nombre: "Pasillo", tipo: "pasillo", piso, x: 0, y: 6, w: largo, h: 2 }];
  for (let i = 0; i < n; i++) {
    zonas.push({ id: `H${i + 1}`, nombre: `Habitación ${i + 1}`, tipo: "habitacion", piso, x: i * ancho, y: 8, w: ancho, h: 5, camas: ["A", "B"] });
  }
  const sur: [string, string, Zona["tipo"], number][] = [
    ["HALL", "Hall de entrada", "hall", 4],
    ["COM", "Comedor", "comedor", 6],
    ["EST", "Sala de estar", "estar", 5],
    ["ENF", "Enfermería", "enfermeria", 3],
    ["BAN", "Baños", "banos", 3],
  ];
  let x = 0;
  for (const [id, nombre, tipo, w] of sur) {
    if (x + w > largo) break;
    zonas.push({ id, nombre, tipo, piso, x, y: 0, w, h: 6 });
    x += w;
  }
  for (let i = 0; x + ancho <= largo; i++, x += ancho) {
    zonas.push({ id: `H${n + i + 1}`, nombre: `Habitación ${n + i + 1}`, tipo: "habitacion", piso, x, y: 0, w: ancho, h: 6, camas: ["A"] });
  }
  return { version: 1, pisos: [{ id: piso, nombre: "Piso 1", altura_m: 2.6 }], zonas, beacons: [], exterior: [] };
}

/**
 * Editor del plano sobre una grilla de 1 m. `compacto` lo acomoda al panel derecho del turno: sin maqueta propia (el
 * gemelo de al lado es la vista previa, vía `onCambio`) y en una sola columna. `activo` apaga los atajos de teclado
 * cuando el panel está oculto.
 */
export function EditorPlano({
  inicial,
  sitioId,
  pro,
  onGuardado,
  onCambio,
  onSeleccion,
  compacto = false,
  activo = true,
}: {
  inicial: Plano;
  sitioId: string;
  pro: boolean;
  onGuardado?: () => void;
  onCambio?: (p: Plano) => void;
  /** Zona elegida en la grilla (el turno lleva la cámara del gemelo hasta ella). */
  onSeleccion?: (id: string | null) => void;
  compacto?: boolean;
  activo?: boolean;
}) {
  const [plano, setPlano] = useState<Plano>(inicial);
  const [hist, setHist] = useState<{ atras: Plano[]; adelante: Plano[] }>({ atras: [], adelante: [] });
  const [sel, setSel] = useState<string | null>(null);
  const [piso, setPiso] = useState(inicial.pisos[0]?.id ?? "P1");
  const [vista, setVista] = useState<"cenital" | "maqueta">("cenital");
  const [arr, setArr] = useState<Arrastre>(null);
  const [errores, setErrores] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [plant, setPlant] = useState(false);
  const [nHab, setNHab] = useState(6);
  const svg = useRef<SVGSVGElement>(null);
  const [lienzo, anchoLienzo] = useAncho<HTMLDivElement>(800);
  const sucio = JSON.stringify(plano) !== JSON.stringify(inicial);
  useEffect(() => {
    onCambio?.(plano);
  }, [plano, onCambio]);
  useEffect(() => {
    onSeleccion?.(sel);
  }, [sel, onSeleccion]);

  const cambiar = useCallback((f: (p: Plano) => Plano, registrar = true) => {
    setPlano((p) => {
      const n = f(p);
      if (registrar) setHist((h) => ({ atras: [...h.atras.slice(-40), p], adelante: [] }));
      return n;
    });
  }, []);
  const deshacer = useCallback(() => {
    setHist((h) => {
      if (!h.atras.length) return h;
      const prev = h.atras[h.atras.length - 1];
      setPlano((act) => {
        h.adelante.push(act);
        return prev;
      });
      return { atras: h.atras.slice(0, -1), adelante: h.adelante };
    });
  }, []);
  const rehacer = useCallback(() => {
    setHist((h) => {
      if (!h.adelante.length) return h;
      const sig = h.adelante[h.adelante.length - 1];
      setPlano((act) => {
        h.atras.push(act);
        return sig;
      });
      return { atras: h.atras, adelante: h.adelante.slice(0, -1) };
    });
  }, []);

  const zonas = plano.zonas.filter((z) => z.piso === piso);
  const zSel = plano.zonas.find((z) => z.id === sel) ?? null;
  const caja = useMemo(() => {
    const xs = plano.zonas.flatMap((z) => [z.x, z.x + z.w]);
    const ys = plano.zonas.flatMap((z) => [z.y, z.y + z.h]);
    return { minX: Math.min(0, ...xs) - 2, minY: Math.min(0, ...ys) - 2, maxX: Math.max(20, ...xs) + 4, maxY: Math.max(14, ...ys) + 4 };
  }, [plano.zonas]);
  const W = caja.maxX - caja.minX;
  const H = caja.maxY - caja.minY;
  // px por metro: llena el ancho disponible; con planos grandes, mínimo legible y scroll horizontal.
  const PX = Math.max(compacto ? 9 : 18, Math.min(44, Math.floor(anchoLienzo / W)));
  // y del plano crece hacia arriba (norte); en SVG hacia abajo.
  const sx = (x: number) => (x - caja.minX) * PX;
  const sy = (y: number) => (caja.maxY - y) * PX;

  const actualizar = (id: string, cambios: Partial<Zona>, registrar = true) =>
    cambiar((p) => ({ ...p, zonas: p.zonas.map((z) => (z.id === id ? { ...z, ...cambios } : z)) }), registrar);

  const nuevaId = (tipo: Zona["tipo"]) => {
    const pref = tipo === "habitacion" ? "H" : tipo.slice(0, 3).toUpperCase();
    let i = 1;
    while (plano.zonas.some((z) => z.id === `${pref}${i}`)) i++;
    return `${pref}${i}`;
  };
  const agregar = (tipo: Zona["tipo"]) => {
    const m = META[tipo];
    const id = nuevaId(tipo);
    const n = tipo === "habitacion" ? `Habitación ${id.slice(1)}` : m.nombre;
    cambiar((p) => ({
      ...p,
      zonas: [...p.zonas, { id, nombre: n, tipo, piso, x: Math.round(caja.minX + 3), y: Math.round(caja.maxY - m.h - 3), w: m.w, h: m.h, ...(tipo === "habitacion" ? { camas: ["A"] } : {}) }],
    }));
    setSel(id);
  };
  const borrar = () => {
    if (!sel) return;
    cambiar((p) => ({ ...p, zonas: p.zonas.filter((z) => z.id !== sel), beacons: (p.beacons ?? []).filter((b) => b.zona !== sel) }));
    setSel(null);
  };

  const metros = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    const k = (W * PX) / r.width;
    return { x: ((e.clientX - r.left) * k) / PX, y: ((e.clientY - r.top) * k) / PX };
  };
  const bajar = (e: RPE, z: Zona, modo: "mover" | "redim") => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    const m = metros(e);
    setSel(z.id);
    setArr({ id: z.id, modo, x0: m.x, y0: m.y, z0: z });
    setHist((h) => ({ atras: [...h.atras.slice(-40), plano], adelante: [] }));
  };
  const mover = (e: RPE) => {
    if (!arr) return;
    const m = metros(e);
    const dx = Math.round(m.x - arr.x0);
    const dy = -Math.round(m.y - arr.y0);
    if (arr.modo === "mover") actualizar(arr.id, { x: arr.z0.x + dx, y: arr.z0.y + dy }, false);
    else {
      // handle en la esquina inferior derecha: ancho crece a la derecha, alto crece hacia el sur
      const w = Math.max(1, arr.z0.w + dx);
      const h = Math.max(1, arr.z0.h - dy);
      actualizar(arr.id, { w, h, y: arr.z0.y + arr.z0.h - h }, false);
    }
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!activo) return;
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) rehacer();
        else deshacer();
        return;
      }
      if (!zSel) return;
      const d: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
      if (d[e.key]) {
        e.preventDefault();
        const [dx, dy] = d[e.key];
        if (e.shiftKey) actualizar(zSel.id, { w: Math.max(1, zSel.w + dx), h: Math.max(1, zSel.h + dy) });
        else actualizar(zSel.id, { x: zSel.x + dx, y: zSel.y + dy });
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        borrar();
      } else if (e.key === "Escape") setSel(null);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const guardar = async () => {
    setGuardando(true);
    setErrores(null);
    const final: Plano = {
      ...plano,
      version: (inicial.version ?? 1) + 0,
      beacons: pro ? plano.zonas.filter((z) => z.tipo !== "patio").map((z) => ({ id: `BCN-${z.id}`, zona: z.id })) : plano.beacons ?? [],
    };
    try {
      await api(`sitios/${sitioId}/plano`, { method: "PUT", json: { plano: final } });
      avisar("Plano guardado. El gemelo ya muestra la versión nueva.");
      onGuardado?.();
    } catch (e) {
      setErrores((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className={cn("flex flex-col", compacto ? "gap-3" : "gap-4")}>
      <div className="flex flex-wrap items-center gap-2">
        {!compacto && (
          <Segmented
            etiqueta="Vista"
            valor={vista}
            onChange={setVista}
            opciones={[
              { valor: "cenital", texto: "Cenital" },
              { valor: "maqueta", texto: "Maqueta" },
            ]}
          />
        )}
        {plano.pisos.length > 1 && (
          <Segmented etiqueta="Piso" valor={piso} onChange={setPiso} opciones={plano.pisos.map((p) => ({ valor: p.id, texto: p.nombre }))} />
        )}
        <div className={cn("flex flex-wrap items-center gap-1.5", !compacto && "ml-auto gap-2")}>
          <Button variant="ghost" size={compacto ? "icon-sm" : "icon"} aria-label="Deshacer" onClick={deshacer} disabled={!hist.atras.length}>
            <Undo2 aria-hidden />
          </Button>
          <Button variant="ghost" size={compacto ? "icon-sm" : "icon"} aria-label="Rehacer" onClick={rehacer} disabled={!hist.adelante.length}>
            <Redo2 aria-hidden />
          </Button>
          <Button variant="secondary" size={compacto ? "sm" : "md"} onClick={() => setPlant(true)}>
            <LayoutTemplate aria-hidden /> {compacto ? "Plantilla" : "Usar plantilla"}
          </Button>
          <Button size={compacto ? "sm" : "md"} onClick={guardar} loading={guardando} disabled={!sucio}>
            <Save aria-hidden /> Guardar{compacto ? "" : " plano"}
          </Button>
        </div>
      </div>
      {errores && (
        <p role="alert" className="rounded-md border border-crit/20 bg-crit-bg px-4 py-3 text-small text-crit">
          No pudimos guardar: {errores}
        </p>
      )}
      {compacto ? (
        <Menu>
          <MenuDisparador asChild>
            <Button variant="secondary" size="sm" className="self-start">
              <Plus aria-hidden /> Agregar zona
            </Button>
          </MenuDisparador>
          <MenuContenido align="start" className="w-56">
            {TIPOS.map((t) => (
              <MenuItem key={t.tipo} onSelect={() => agregar(t.tipo)}>
                <span aria-hidden className="size-4 shrink-0 rounded-full border border-border-strong" style={{ background: `var(${t.token})` }} />
                {t.nombre}
              </MenuItem>
            ))}
          </MenuContenido>
        </Menu>
      ) : (
      <section aria-label="Agregar zona" className="flex flex-wrap items-center gap-2">
        <p className="mr-1 text-small font-medium text-muted">Agregar</p>
        {TIPOS.map((t) => (
          <button
            key={t.tipo}
            onClick={() => agregar(t.tipo)}
            className="flex h-10 items-center gap-2 rounded-full border border-border bg-bg pl-2 pr-3 text-small font-medium hover:border-border-strong focus-visible:shadow-focus focus-visible:outline-none"
          >
            <span aria-hidden className="size-5 rounded-full border border-border-strong" style={{ background: `var(${t.token})` }} />
            {t.nombre}
            <Plus aria-hidden className="size-3.5 text-muted" />
          </button>
        ))}
      </section>
      )}
      <div className={cn("grid grid-cols-1 gap-4", !compacto && "xl:grid-cols-[minmax(0,1fr)_280px]")}>
        <div
          ref={lienzo}
          className={cn("relative overflow-auto rounded-xl border border-border", compacto ? "min-h-[220px] bg-campo" : "vidrio min-h-[480px] bg-bg shadow-1")}
        >
          {vista === "maqueta" ? (
            <Gemelo plano={plano} personas={[]} alertas={[]} modo="2.5d" etiqueta="Vista previa del plano en maqueta" className="absolute inset-0" />
          ) : (
            <svg
              ref={svg}
              viewBox={`0 0 ${W * PX} ${H * PX}`}
              width={W * PX}
              height={H * PX}
              className="block touch-none select-none"
              onPointerMove={mover}
              onPointerUp={() => setArr(null)}
              onPointerDown={() => setSel(null)}
              role="application"
              aria-label="Lienzo del plano. Selecciona una zona y muévela con las flechas; Shift + flechas cambia su tamaño; Suprimir la borra."
            >
              <defs>
                <pattern id="grilla" width={PX} height={PX} patternUnits="userSpaceOnUse" x={(-caja.minX % 1) * PX} y={0}>
                  <path d={`M ${PX} 0 L 0 0 0 ${PX}`} fill="none" stroke="var(--border)" strokeWidth={1} />
                </pattern>
              </defs>
              <rect width={W * PX} height={H * PX} fill="url(#grilla)" />
              {zonas.map((z) => {
                const s = sel === z.id;
                return (
                  <g key={z.id}>
                    <clipPath id={`c-${z.id}`}>
                      <rect x={sx(z.x) + 2} y={sy(z.y + z.h) + 2} width={Math.max(0, z.w * PX - 4)} height={Math.max(0, z.h * PX - 4)} />
                    </clipPath>
                    <rect
                      x={sx(z.x)}
                      y={sy(z.y + z.h)}
                      width={z.w * PX}
                      height={z.h * PX}
                      rx={4}
                      fill={`var(${META[z.tipo]?.token ?? "--surface"})`}
                      stroke={s ? "var(--accent-600)" : "var(--border-strong)"}
                      strokeWidth={s ? 2.5 : 1.25}
                      className="cursor-move"
                      onPointerDown={(e) => bajar(e, z, "mover")}
                      tabIndex={0}
                      role="button"
                      aria-label={`${z.nombre}, ${z.w} por ${z.h} metros`}
                      aria-pressed={s}
                      onFocus={() => setSel(z.id)}
                    />
                    <text x={sx(z.x) + 8} y={sy(z.y + z.h) + 18} className="pointer-events-none fill-[var(--text)] text-[12px] font-medium" clipPath={`url(#c-${z.id})`}>
                      {z.nombre}
                    </text>
                    <text x={sx(z.x) + 8} y={sy(z.y + z.h) + 33} className="tnum pointer-events-none fill-[var(--text-muted)] text-[11px]" clipPath={`url(#c-${z.id})`}>
                      {z.w} × {z.h} m{z.camas?.length ? ` · ${z.camas.length} cama${z.camas.length > 1 ? "s" : ""}` : ""}
                    </text>
                    {s && (
                      <rect
                        x={sx(z.x + z.w) - 7}
                        y={sy(z.y) - 7}
                        width={14}
                        height={14}
                        rx={3}
                        fill="var(--bg)"
                        stroke="var(--accent-600)"
                        strokeWidth={2}
                        className="cursor-nwse-resize"
                        onPointerDown={(e) => bajar(e, z, "redim")}
                        aria-hidden
                      />
                    )}
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        <aside className={cn("rounded-xl border border-border p-4", compacto ? "bg-surface" : "vidrio bg-bg shadow-1")} aria-label="Propiedades">
          {zSel ? (
            <div className="flex flex-col gap-3">
              <p className="text-caption font-medium text-muted">Zona seleccionada · {zSel.id}</p>
              <Campo etiqueta="Nombre">{(p) => <Input {...p} value={zSel.nombre} onChange={(e) => actualizar(zSel.id, { nombre: e.target.value })} />}</Campo>
              <Campo etiqueta="Tipo">
                {(p) => (
                  <Select {...p} value={zSel.tipo} onChange={(e) => actualizar(zSel.id, { tipo: e.target.value as Zona["tipo"] })}>
                    {TIPOS.map((t) => (
                      <option key={t.tipo} value={t.tipo}>
                        {t.nombre}
                      </option>
                    ))}
                  </Select>
                )}
              </Campo>
              <div className="grid grid-cols-2 gap-2">
                <Campo etiqueta="Ancho (m)">
                  {(p) => <Input {...p} type="number" min={1} value={zSel.w} onChange={(e) => actualizar(zSel.id, { w: Math.max(1, +e.target.value || 1) })} />}
                </Campo>
                <Campo etiqueta="Largo (m)">
                  {(p) => <Input {...p} type="number" min={1} value={zSel.h} onChange={(e) => actualizar(zSel.id, { h: Math.max(1, +e.target.value || 1) })} />}
                </Campo>
              </div>
              {zSel.tipo === "habitacion" && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 text-small font-medium">
                    <Bed aria-hidden className="size-4 text-accent-500" /> Camas
                  </p>
                  <Segmented
                    etiqueta="Número de camas"
                    tamano="sm"
                    valor={String(zSel.camas?.length ?? 1)}
                    onChange={(v) => actualizar(zSel.id, { camas: ["A", "B", "C", "D"].slice(0, +v) })}
                    opciones={["1", "2", "3", "4"].map((n) => ({ valor: n, texto: n }))}
                  />
                </div>
              )}
              <Button variant="danger-soft" onClick={borrar} className="mt-2">
                <Trash2 aria-hidden /> Quitar zona
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3 text-small text-muted">
              <Box aria-hidden className="size-6 text-accent-300" />
              <p>Selecciona una zona para cambiar su nombre, tamaño y camas, o agrega una desde la paleta.</p>
              <ul className="flex flex-col gap-1.5">
                <li>
                  <Kbd>←↑→↓</Kbd> mover 1 m
                </li>
                <li>
                  <Kbd>Shift</Kbd> + flechas: tamaño
                </li>
                <li>
                  <Kbd>Supr</Kbd> quitar · <Kbd>Ctrl Z</Kbd> deshacer
                </li>
              </ul>
              <p className="tnum">
                {plano.zonas.filter((z) => z.tipo === "habitacion").length} habitaciones ·{" "}
                {plano.zonas.reduce((n, z) => n + (z.camas?.length ?? 0), 0)} camas
              </p>
            </div>
          )}
        </aside>
      </div>
      <Dialog open={plant} onOpenChange={setPlant}>
        <DialogContent titulo="Usar plantilla" descripcion="Un pasillo central con habitaciones a un lado y las áreas comunes al otro. Después ajustas lo que quieras.">
          <div className="flex flex-col gap-4">
            <Campo etiqueta="Habitaciones a lo largo del pasillo">
              {(p) => <Input {...p} type="number" min={2} max={16} value={nHab} onChange={(e) => setNHab(Math.max(2, Math.min(16, +e.target.value || 2)))} />}
            </Campo>
            <p className="text-small text-muted">Reemplaza el plano actual del borrador. No se guarda hasta que presiones “Guardar plano”.</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setPlant(false)}>
                Cancelar
              </Button>
              <Button
                onClick={() => {
                  cambiar(() => plantilla(nHab));
                  setPiso("P1");
                  setSel(null);
                  setPlant(false);
                }}
              >
                Generar plano
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <p className={cn("text-caption", sucio ? "text-warn" : "text-muted")}>{sucio ? "Hay cambios sin guardar." : "Sin cambios."}</p>
    </div>
  );
}
