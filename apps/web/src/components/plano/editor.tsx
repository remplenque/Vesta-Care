"use client";
import { Bed, Box, LayoutTemplate, Plus, Redo2, Save, Trash2, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { api } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { cn } from "@/lib/cn";
import type { Plano, Zona } from "@/lib/tipos";
import { Button } from "@/components/ui/button";
import { Campo, Input, Select } from "@/components/ui/campo";
import { InputNumero } from "@/components/ui/numero";
import { Segmented } from "@/components/ui/segmented";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/card";
import { Menu, MenuContenido, MenuDisparador, MenuItem } from "@/components/ui/menu";
import { useAncho } from "@/components/graficos/usar-ancho";
import { encimadas, hueco, META, mismoPlano, nombreQueCabe, plantilla, TIPOS } from "./plano";

type Marco = { minX: number; minY: number; maxX: number; maxY: number };
/** `marco`: el lienzo queda quieto mientras se arrastra; si creciera con la zona, la zona se escaparía del puntero. */
type Arrastre = { id: string; modo: "mover" | "redim"; x0: number; y0: number; z0: Zona; movio: boolean; marco: Marco } | null;

/** Lo que se edita aquí. La versión y los beacons los pone el sistema: no cuentan como cambios sin guardar. */
const editable = (p: Plano): Plano => ({ version: 0, pisos: p.pisos, zonas: p.zonas, exterior: p.exterior ?? [] });
const igualPlano = (a: Plano, b: Plano) => a === b || mismoPlano(editable(a), editable(b));


/**
 * Editor del plano sobre una grilla de 1 m, en el panel derecho del turno. El gemelo de al lado es la vista previa (vía
 * `onCambio`). `activo` apaga los atajos de teclado cuando el panel está oculto.
 */
export function EditorPlano({
  inicial,
  sitioId,
  pro,
  onCambio,
  onSeleccion,
  puedeGuardar = true,
  activo = true,
}: {
  inicial: Plano;
  sitioId: string;
  pro: boolean;
  onCambio?: (p: Plano) => void;
  /** Zona elegida en la grilla y su piso (el turno lleva la cámara del gemelo hasta ella). */
  onSeleccion?: (id: string | null, piso: string) => void;
  puedeGuardar?: boolean;
  activo?: boolean;
}) {
  const [plano, setPlano] = useState<Plano>(inicial);
  /** Versión guardada de la que parte el borrador. */
  const [base, setBase] = useState<Plano>(inicial);
  const [visto, setVisto] = useState<Plano>(inicial);
  /** Lo que guardó otra persona mientras aquí había cambios sin guardar. */
  const [ajeno, setAjeno] = useState<Plano | null>(null);
  const [hist, setHist] = useState<{ atras: Plano[]; adelante: Plano[]; clave?: string }>({ atras: [], adelante: [] });
  const [sel, setSel] = useState<string | null>(null);
  const [pisoElegido, setPiso] = useState(inicial.pisos[0]?.id ?? "P1");
  const [arr, setArr] = useState<Arrastre>(null);
  const [errores, setErrores] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [plant, setPlant] = useState(false);
  const [nHab, setNHab] = useState(6);
  const svg = useRef<SVGSVGElement>(null);
  const [lienzo, anchoLienzo] = useAncho<HTMLDivElement>(400);

  // Llegó otra versión guardada. Sin cambios propios se adopta; con cambios, se avisa: no se pierde el trabajo de nadie.
  if (inicial !== visto) {
    setVisto(inicial);
    if (igualPlano(plano, base) || igualPlano(plano, inicial)) {
      setBase(inicial);
      setPlano(inicial);
      setAjeno(null);
    } else if (igualPlano(inicial, base)) setBase(inicial);
    else setAjeno(inicial);
  }

  const sucio = !igualPlano(plano, base);
  // Deshacer una plantilla puede dejar elegido un piso que ya no está.
  const piso = plano.pisos.some((p) => p.id === pisoElegido) ? pisoElegido : (plano.pisos[0]?.id ?? "P1");
  const zSel = plano.zonas.find((z) => z.id === sel) ?? null;
  const selVigente = zSel?.id ?? null;
  useEffect(() => {
    onCambio?.(plano);
  }, [plano, onCambio]);
  useEffect(() => {
    onSeleccion?.(selVigente, piso);
  }, [selVigente, piso, onSeleccion]);
  useEffect(() => {
    if (!sucio) return;
    const salir = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", salir);
    return () => window.removeEventListener("beforeunload", salir);
  }, [sucio]);

  /** `clave`: cambios seguidos sobre lo mismo (escribir un nombre letra a letra) se deshacen de una vez. */
  const recordar = (clave?: string) => setHist((h) => (clave && h.clave === clave ? h : { atras: [...h.atras.slice(-40), plano], adelante: [], clave }));
  const cambiar = (f: (p: Plano) => Plano, registrar: boolean | string = true) => {
    if (registrar) recordar(typeof registrar === "string" ? registrar : undefined);
    setPlano(f);
  };
  const deshacer = () => {
    const prev = hist.atras.at(-1);
    if (!prev) return;
    setHist({ atras: hist.atras.slice(0, -1), adelante: [...hist.adelante, plano] });
    setPlano(prev);
  };
  const rehacer = () => {
    const sig = hist.adelante.at(-1);
    if (!sig) return;
    setHist({ atras: [...hist.atras, plano], adelante: hist.adelante.slice(0, -1) });
    setPlano(sig);
  };

  const zonas = plano.zonas.filter((z) => z.piso === piso);
  const choques = useMemo(() => encimadas(plano.zonas), [plano.zonas]);
  const cajaLibre = useMemo((): Marco => {
    const todo = [...plano.zonas, ...(plano.exterior ?? [])];
    const xs = todo.flatMap((z) => [z.x, z.x + z.w]);
    const ys = todo.flatMap((z) => [z.y, z.y + z.h]);
    return { minX: Math.min(0, ...xs) - 2, minY: Math.min(0, ...ys) - 2, maxX: Math.max(20, ...xs) + 4, maxY: Math.max(14, ...ys) + 4 };
  }, [plano.zonas, plano.exterior]);
  const caja = arr?.marco ?? cajaLibre;
  const W = caja.maxX - caja.minX;
  const H = caja.maxY - caja.minY;
  // px por metro: llena el ancho disponible; con planos grandes, mínimo legible y scroll horizontal.
  const PX = Math.max(9, Math.min(44, Math.floor(anchoLienzo / W)));
  // y del plano crece hacia arriba (norte); en SVG hacia abajo.
  const sx = (x: number) => (x - caja.minX) * PX;
  const sy = (y: number) => (caja.maxY - y) * PX;

  const actualizar = (id: string, cambios: Partial<Zona>, registrar: boolean | string = true) =>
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
      zonas: [...p.zonas, { id, nombre: n, tipo, piso, ...hueco(p, piso, m.w, m.h), w: m.w, h: m.h, ...(tipo === "habitacion" ? { camas: ["A"] } : {}) }],
    }));
    setSel(id);
  };
  const borrar = () => {
    if (!sel) return;
    cambiar((p) => ({ ...p, zonas: p.zonas.filter((z) => z.id !== sel), beacons: (p.beacons ?? []).filter((b) => b.zona !== sel) }));
    setSel(null);
    // La zona con foco ya no está: el foco queda en el lienzo y no se pierde al principio de la página.
    if (svg.current?.contains(document.activeElement)) svg.current.focus();
  };

  const metros = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    const k = (W * PX) / r.width;
    return { x: ((e.clientX - r.left) * k) / PX, y: ((e.clientY - r.top) * k) / PX };
  };
  const bajar = (e: RPE, z: Zona, modo: "mover" | "redim") => {
    if (e.button !== 0) return;
    setSel(z.id);
    // Con el dedo, el primer toque elige y el segundo arrastra: así el lienzo se puede desplazar desde cualquier parte.
    if (e.pointerType === "touch" && sel !== z.id) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    const m = metros(e);
    setArr({ id: z.id, modo, x0: m.x, y0: m.y, z0: z, movio: false, marco: cajaLibre });
  };
  const mover = (e: RPE) => {
    if (!arr) return;
    const m = metros(e);
    const dx = Math.round(m.x - arr.x0);
    const dy = -Math.round(m.y - arr.y0);
    if (!arr.movio) {
      if (!dx && !dy) return; // un clic para seleccionar no es un cambio que deshacer
      recordar();
      setArr({ ...arr, movio: true });
    }
    const { z0, marco: k } = arr;
    const entre = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
    if (arr.modo === "mover") actualizar(arr.id, { x: entre(z0.x + dx, k.minX, k.maxX - z0.w), y: entre(z0.y + dy, k.minY, k.maxY - z0.h) }, false);
    else {
      // handle en la esquina inferior derecha: ancho crece a la derecha, alto crece hacia el sur
      const w = entre(z0.w + dx, 1, k.maxX - z0.x);
      const h = entre(z0.h - dy, 1, z0.y + z0.h - k.minY);
      actualizar(arr.id, { w, h, y: z0.y + z0.h - h }, false);
    }
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!activo || e.defaultPrevented) return; // el control con foco ya usó la tecla (menús, segmentados)
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.closest('[role="dialog"], [role="menu"]')) return;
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
        // Mantener la flecha apretada es un solo cambio.
        const clave = e.repeat ? hist.clave : undefined;
        if (e.shiftKey) actualizar(zSel.id, { w: Math.max(1, zSel.w + dx), h: Math.max(1, zSel.h + dy) }, clave ?? `tamano:${zSel.id}:${hist.atras.length}`);
        else actualizar(zSel.id, { x: zSel.x + dx, y: zSel.y + dy }, clave ?? `mover:${zSel.id}:${hist.atras.length}`);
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
      version: base.version ?? 1,
      beacons: pro ? plano.zonas.filter((z) => z.tipo !== "patio").map((z) => ({ id: `BCN-${z.id}`, zona: z.id })) : plano.beacons ?? [],
    };
    try {
      const r = await api<{ version: number }>(`sitios/${sitioId}/plano`, { method: "PUT", json: { plano: final, base: final.version } });
      setBase({ ...final, version: r.version });
      setAjeno(null);
      avisar("Plano guardado. El gemelo ya muestra la versión nueva.");
    } catch (e) {
      setErrores((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button variant="ghost" size="icon-sm" aria-label="Deshacer" onClick={deshacer} disabled={!hist.atras.length}>
          <Undo2 aria-hidden />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Rehacer" onClick={rehacer} disabled={!hist.adelante.length}>
          <Redo2 aria-hidden />
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setPlant(true)}>
          <LayoutTemplate aria-hidden /> Plantilla
        </Button>
        <Button size="sm" onClick={guardar} loading={guardando} disabled={!sucio || !puedeGuardar}>
          <Save aria-hidden /> Guardar
        </Button>
      </div>
      {errores && (
        <p role="alert" className="rounded-md border border-crit/20 bg-crit-bg px-4 py-3 text-small text-crit">
          No pudimos guardar: {errores}
        </p>
      )}
      {ajeno && (
        <div role="alert" className="flex flex-col gap-2 rounded-md border border-warn/30 bg-warn-bg px-4 py-3 text-small text-warn">
          <p>Otra persona guardó el plano mientras lo editabas. Tus cambios siguen aquí, sin guardar.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                cambiar(() => ajeno); // se puede deshacer
                setBase(ajeno);
                setAjeno(null);
              }}
            >
              Ver la versión nueva
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setBase(ajeno);
                setAjeno(null);
                setErrores(null);
              }}
            >
              Seguir con la mía
            </Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Menu>
          <MenuDisparador asChild>
            <Button variant="secondary" size="sm">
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
        {plano.pisos.length > 1 && (
          <Segmented
            etiqueta="Piso que se edita"
            tamano="sm"
            valor={piso}
            onChange={(p) => {
              setPiso(p);
              setSel(null); // la zona elegida es del otro piso
            }}
            opciones={plano.pisos.map((p) => ({ valor: p.id, texto: p.nombre }))}
          />
        )}
      </div>
      <div className="grid grid-cols-1 gap-3">
        <div ref={lienzo} className="relative min-h-[220px] overflow-auto rounded-xl border border-border bg-campo has-[>svg:focus-visible]:border-accent-500">
            <svg
              ref={svg}
              viewBox={`0 0 ${W * PX} ${H * PX}`}
              width={W * PX}
              height={H * PX}
              tabIndex={-1}
              className="block select-none shadow-none! outline-none!"
              onPointerMove={mover}
              onPointerUp={() => setArr(null)}
              onPointerCancel={() => setArr(null)}
              onLostPointerCapture={() => setArr(null)}
              onClick={(e) => (e.target as Element).closest("[data-zona]") || setSel(null)}
              role="application"
              aria-label="Lienzo del plano. Selecciona una zona y muévela con las flechas; Shift + flechas cambia su tamaño; Suprimir la borra."
            >
              <defs>
                <pattern id="grilla" width={PX} height={PX} patternUnits="userSpaceOnUse" x={(-caja.minX % 1) * PX} y={0}>
                  <path d={`M ${PX} 0 L 0 0 0 ${PX}`} fill="none" stroke="var(--border)" strokeWidth={1} />
                </pattern>
              </defs>
              <rect width={W * PX} height={H * PX} fill="url(#grilla)" />
              {/* El patio no se edita aquí, pero ocupa terreno: se ve de fondo para no construir encima. */}
              {piso === plano.pisos[0]?.id &&
                plano.exterior?.map((e) => (
                  <g key={e.id} className="pointer-events-none">
                    <rect x={sx(e.x)} y={sy(e.y + e.h)} width={e.w * PX} height={e.h * PX} rx={3} fill="var(--zona-patio)" fillOpacity={0.35} stroke="var(--border-strong)" strokeDasharray="4 4" />
                    <text x={sx(e.x) + 6} y={sy(e.y + e.h) + 18} className="fill-[var(--text-muted)] text-[12px]">
                      {nombreQueCabe(e.nombre, e.w * PX - 12)}
                    </text>
                  </g>
                ))}
              {zonas.length === 0 && (
                <text x="50%" y={32} textAnchor="middle" className="fill-[var(--text-muted)] text-[13px]">
                  Agrega una zona o parte de una plantilla.
                </text>
              )}
              {zonas.map((z) => {
                const s = sel === z.id;
                const nombre = nombreQueCabe(z.nombre, z.w * PX - 12);
                const camas = z.camas?.length ?? 0;
                const detalle = [`${z.w} × ${z.h} m${camas ? ` · ${camas} cama${camas > 1 ? "s" : ""}` : ""}`, `${z.w} × ${z.h}`].find((t) => t.length * 5.9 <= z.w * PX - 12);
                return (
                  <g key={z.id} data-zona={z.id}>
                    <title>{z.nombre}</title>
                    <rect
                      x={sx(z.x)}
                      y={sy(z.y + z.h)}
                      width={z.w * PX}
                      height={z.h * PX}
                      rx={4}
                      fill={`var(${META[z.tipo]?.token ?? "--surface"})`}
                      stroke={s ? "var(--accent-600)" : "var(--border-strong)"}
                      strokeWidth={s ? 2.5 : 1.25}
                      className={cn("cursor-move", s && "touch-none")}
                      onPointerDown={(e) => bajar(e, z, "mover")}
                      tabIndex={0}
                      role="button"
                      aria-label={`${z.nombre}, ${z.w} por ${z.h} metros`}
                      aria-pressed={s}
                      onFocus={() => setSel(z.id)}
                    />
                    {z.h * PX >= 16 && (
                      <text x={sx(z.x) + 6} y={sy(z.y + z.h) + Math.min(18, (z.h * PX) / 2 + 4)} className="pointer-events-none fill-[var(--text)] text-[12px] font-medium">
                        {nombre}
                      </text>
                    )}
                    {z.h * PX >= 40 && detalle && (
                      <text x={sx(z.x) + 6} y={sy(z.y + z.h) + 33} className="tnum pointer-events-none fill-[var(--text-muted)] text-[11px]">
                        {detalle}
                      </text>
                    )}
                    {s && (
                      <g className="cursor-nwse-resize touch-none" onPointerDown={(e) => bajar(e, z, "redim")} aria-hidden>
                        <rect x={sx(z.x + z.w) - 16} y={sy(z.y) - 16} width={32} height={32} fill="transparent" />
                        <rect x={sx(z.x + z.w) - 7} y={sy(z.y) - 7} width={14} height={14} rx={3} fill="var(--fondo-0)" stroke="var(--accent-600)" strokeWidth={2} />
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
        </div>

        {choques.length > 0 && (
          <p role="status" className="rounded-md border border-warn/30 bg-warn-bg px-4 py-3 text-small text-warn">
            {choques[0][0].nombre} y {choques[0][1].nombre} se enciman{choques.length > 1 ? `, y hay ${choques.length - 1} ${choques.length > 2 ? "casos" : "caso"} más` : ""}. Sepáralas para que el
            reloj sepa en cuál está cada persona.
          </p>
        )}

        <aside className="rounded-xl border border-border bg-surface p-4" aria-label="Propiedades">
          {zSel ? (
            <div className="flex flex-col gap-3">
              <p className="text-caption font-medium text-muted">Zona seleccionada · {zSel.id}</p>
              <Campo etiqueta="Nombre">{(p) => <Input {...p} maxLength={60} value={zSel.nombre} onChange={(e) => actualizar(zSel.id, { nombre: e.target.value }, `nombre:${zSel.id}`)} />}</Campo>
              <Campo etiqueta="Tipo">
                {(p) => (
                  <Select {...p} value={zSel.tipo} onChange={(e) => {
                      const tipo = e.target.value as Zona["tipo"];
                      actualizar(zSel.id, { tipo, camas: tipo === "habitacion" ? (zSel.camas ?? ["A"]) : undefined }); // solo las habitaciones tienen camas
                    }}>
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
                  {(p) => <InputNumero key={zSel.id} {...p} valor={zSel.w} onCambio={(w) => actualizar(zSel.id, { w }, `ancho:${zSel.id}`)} />}
                </Campo>
                <Campo etiqueta="Largo (m)">
                  {(p) => <InputNumero key={zSel.id} {...p} valor={zSel.h} onCambio={(h) => actualizar(zSel.id, { h }, `largo:${zSel.id}`)} />}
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
              <p>Selecciona una zona para cambiar su nombre, tamaño y camas, o agrega una nueva.</p>
              <ul className="flex flex-col gap-1.5 pointer-coarse:hidden">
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
              {(p) => <InputNumero {...p} min={2} max={16} step={1} valor={nHab} onCambio={(n) => setNHab(Math.round(n))} />}
            </Campo>
            <p className="text-small text-muted">Reemplaza el plano actual del borrador. No se guarda hasta que presiones Guardar.</p>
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
