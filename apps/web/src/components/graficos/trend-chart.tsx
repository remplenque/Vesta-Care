"use client";
import { useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/cn";
import { dia, duracionSueno, fechaHora, hora, horaLocalNum, num } from "@/lib/formato";
import type { Tendencia } from "@/lib/tipos";
import { ticksLimpios, useAncho } from "./usar-ancho";

const M = { l: 44, r: 16, t: 14, b: 30 };

const NOMBRE: Record<string, string> = { fc: "Pulso", spo2: "Oxígeno", pasos: "Pasos", sueno: "Sueño" };

function fmtValor(metrica: string, v: number) {
  if (metrica === "sueno") return duracionSueno(v);
  if (metrica === "pasos") return num(v);
  return num(v, metrica === "spo2" ? 1 : 0);
}

/**
 * Tendencia de una métrica. Línea 2 px en accent-500, banda min–máx al 10 %, banda de umbral en gris,
 * puntos fuera de rango en color de estado (con anillo de superficie), crosshair + tooltip (también con teclado)
 * y vista de tabla. Pasos y sueño usan columnas (≤ 24 px, punta redondeada de 4 px, base recta).
 */
export function TrendChart({ datos, alto = 220, tabla = false }: { datos: Tendencia; alto?: number; tabla?: boolean }) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const [foco, setFoco] = useState<number | null>(null);
  const barras = datos.metrica === "pasos" || datos.metrica === "sueno";
  const pts = datos.puntos;
  const diario = datos.rango !== "24h";
  const fmtX = diario ? dia : hora;

  const g = useMemo(() => {
    const w = Math.max(160, ancho - M.l - M.r);
    const h = alto - M.t - M.b;
    const vals = pts.flatMap((p) => [p.valor, p.min ?? p.valor, p.max ?? p.valor]);
    const u = datos.umbrales ?? {};
    const ua = u.alto ?? null;
    const ub = datos.metrica === "spo2" ? u.atencion ?? null : u.bajo ?? null;
    const uc = u.critica ?? null;
    const ref = u.referencia ?? null;
    let lo = Math.min(...vals, ...(barras ? [0] : []));
    let hi = Math.max(...vals);
    if (!barras) {
      if (ub != null) lo = Math.min(lo, ub - 5);
      if (ua != null) hi = Math.max(hi, ua + 5);
      if (datos.metrica === "spo2") {
        hi = 100;
        lo = Math.min(lo, (uc ?? 88) - 2);
      }
    } else if (ref != null) hi = Math.max(hi, ref * 1.1);
    if (!Number.isFinite(lo)) [lo, hi] = [0, 1];
    // El sueño viene en minutos pero se lee en horas: las marcas se calculan en horas enteras o medias.
    const ticks = datos.metrica === "sueno" ? ticksLimpios(lo / 60, hi / 60, 4).map((t) => t * 60) : ticksLimpios(lo, hi, 4);
    const y0 = ticks[0];
    const y1 = ticks[ticks.length - 1];
    const y = (v: number) => M.t + (1 - (v - y0) / (y1 - y0 || 1)) * h;
    const paso = w / Math.max(1, pts.length);
    // Líneas: eje x en tiempo real (no por índice), para que los huecos sin datos se vean como huecos.
    const ts = pts.map((p) => Date.parse(p.t));
    const t0 = ts[0] ?? 0;
    const t1 = ts[ts.length - 1] ?? 1;
    const xT = (ms: number) => M.l + (t1 === t0 ? w / 2 : ((ms - t0) / (t1 - t0)) * w);
    const x = (i: number) => (barras ? M.l + paso * (i + 0.5) : xT(ts[i]));
    const difs = ts.slice(1).map((v, i) => v - ts[i]).sort((a, b) => a - b);
    const mediana = difs.length ? difs[Math.floor(difs.length / 2)] : Infinity;
    const segmentos: number[][] = [];
    ts.forEach((v, i) => {
      if (i === 0 || v - ts[i - 1] > mediana * 3) segmentos.push([i]);
      else segmentos[segmentos.length - 1].push(i);
    });
    return { w, h, y, x, xT, t0, t1, segmentos, ticks, paso, ua, ub, uc, ref };
  }, [ancho, alto, pts, datos.umbrales, datos.metrica, barras]);

  if (!datos.disponible || pts.length === 0) return null;

  const fuera = (v: number) =>
    !barras && ((g.ua != null && v > g.ua) || (g.ub != null && v < g.ub) || (datos.metrica === "spo2" && g.ub != null && v < g.ub));
  const colorFuera = (v: number) => (datos.metrica === "spo2" && g.uc != null && v < g.uc ? "var(--crit-dot)" : "var(--warn-dot)");

  const linea = g.segmentos
    .map((seg) => seg.map((i, k) => `${k ? "L" : "M"}${g.x(i).toFixed(1)},${g.y(pts[i].valor).toFixed(1)}`).join(""))
    .join("");
  const banda =
    pts.length > 1 && pts[0].min != null
      ? g.segmentos
          .filter((seg) => seg.length > 1)
          .map(
            (seg) =>
              seg.map((i, k) => `${k ? "L" : "M"}${g.x(i).toFixed(1)},${g.y(pts[i].max ?? pts[i].valor).toFixed(1)}`).join("") +
              [...seg]
                .reverse()
                .map((i) => `L${g.x(i).toFixed(1)},${g.y(pts[i].min ?? pts[i].valor).toFixed(1)}`)
                .join("") +
              "Z",
          )
          .join("")
      : null;

  const mover = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    let mejor = 0;
    let dist = Infinity;
    pts.forEach((_, i) => {
      const d = Math.abs(g.x(i) - px);
      if (d < dist) [dist, mejor] = [d, i];
    });
    setFoco(mejor);
  };
  const teclas = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      setFoco((f) => Math.max(0, Math.min(pts.length - 1, (f ?? pts.length - 1) + (e.key === "ArrowRight" ? 1 : -1))));
    } else if (e.key === "Escape") setFoco(null);
  };

  const ancho_barra = Math.min(24, g.paso * 0.62);
  const porIndice = pts.map((p, i) => ({ x: g.x(i), t: p.t })).filter((_, i, a) => i % Math.ceil(a.length / Math.max(2, Math.floor(g.w / 70))) === 0);
  // 24 h en línea: marcas horarias limpias (cada 1/2/3/4/6/12 h) alineadas a la hora local.
  const marcasHora = (() => {
    const H = 3600_000;
    const max = Math.max(2, Math.floor(g.w / 80));
    const paso = ([1, 2, 3, 4, 6, 12, 24].find((h) => (g.t1 - g.t0) / (h * H) <= max) ?? 24) * H;
    const off = ((horaLocalNum(new Date(g.t0).toISOString()) - new Date(g.t0).getUTCHours() + 24) % 24) * H;
    const out: { x: number; t: string }[] = [];
    for (let m = Math.ceil((g.t0 + off) / paso) * paso - off; m <= g.t1; m += paso) out.push({ x: g.xT(m), t: new Date(m).toISOString() });
    return out;
  })();
  const etiquetasX = !barras && !diario && pts.length > 1 ? marcasHora : porIndice;
  const nombre = NOMBRE[datos.metrica];
  const resumen = `${nombre}, ${datos.rango === "24h" ? "últimas 24 horas" : datos.rango === "7d" ? "últimos 7 días" : "últimos 30 días"}. Promedio ${fmtValor(datos.metrica, datos.resumen.promedio ?? 0)}${datos.metrica === "sueno" ? "" : ` ${datos.unidad}`}, mínimo ${fmtValor(datos.metrica, datos.resumen.min ?? 0)}, máximo ${fmtValor(datos.metrica, datos.resumen.max ?? 0)}.`;
  const pf = foco != null ? pts[foco] : null;

  if (tabla)
    return (
      <div className="max-h-[320px] overflow-auto rounded-md border border-border">
        <table className="w-full text-small">
          <caption className="sr-only">{resumen}</caption>
          <thead className="sticky top-0 bg-surface text-left text-caption text-muted">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">{diario ? "Día" : "Hora"}</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">{barras ? "Total" : "Promedio"}</th>
              {!barras && <th scope="col" className="px-3 py-2 text-right font-medium">Mín – Máx</th>}
            </tr>
          </thead>
          <tbody className="tnum">
            {pts.map((p) => (
              <tr key={p.t} className="border-t border-border">
                <td className="px-3 py-1.5">{diario ? dia(p.t) : hora(p.t)}</td>
                <td className="px-3 py-1.5 text-right">
                  {fmtValor(datos.metrica, p.valor)} {datos.metrica !== "sueno" && datos.unidad}
                </td>
                {!barras && (
                  <td className="px-3 py-1.5 text-right text-muted">
                    {p.min != null ? `${num(p.min)} – ${num(p.max)}` : "—"}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  return (
    <div ref={ref} className="relative w-full select-none">
      <svg
        width={ancho}
        height={alto}
        role="img"
        aria-label={resumen}
        tabIndex={0}
        onPointerMove={mover}
        onPointerLeave={() => setFoco(null)}
        onKeyDown={teclas}
        onBlur={() => setFoco(null)}
        className="block touch-pan-y rounded-md focus-visible:shadow-focus focus-visible:outline-none"
      >
        {/* banda de umbral (rango esperado) */}
        {!barras && g.ua != null && g.ub != null && (
          <rect
            x={M.l}
            width={g.w}
            y={g.y(Math.min(g.ua, g.ticks[g.ticks.length - 1]))}
            height={Math.max(0, g.y(Math.max(g.ub, g.ticks[0])) - g.y(Math.min(g.ua, g.ticks[g.ticks.length - 1])))}
            fill="var(--banda)"
            opacity={0.7}
          />
        )}
        {!barras && datos.metrica === "spo2" && g.ub != null && (
          <rect x={M.l} width={g.w} y={g.y(100)} height={Math.max(0, g.y(g.ub) - g.y(100))} fill="var(--banda)" opacity={0.7} />
        )}
        {g.ticks.map((t) => (
          <g key={t}>
            <line x1={M.l} x2={M.l + g.w} y1={g.y(t)} y2={g.y(t)} stroke="var(--border)" strokeWidth={1} />
            <text x={M.l - 8} y={g.y(t)} dy="0.32em" textAnchor="end" className="tnum fill-[var(--text-muted)] text-[12px]">
              {datos.metrica === "sueno" ? `${num(t / 60, 1)} h` : num(t)}
            </text>
          </g>
        ))}
        {etiquetasX.map(({ x, t }) => (
          <text key={t} x={x} y={alto - 8} textAnchor="middle" className="tnum fill-[var(--text-muted)] text-[12px]">
            {fmtX(t)}
          </text>
        ))}
        {barras && g.ref != null && (
          <g>
            <line x1={M.l} x2={M.l + g.w} y1={g.y(g.ref)} y2={g.y(g.ref)} stroke="var(--border-strong)" strokeWidth={1} />
            <text x={M.l + g.w} y={g.y(g.ref) - 6} textAnchor="end" className="fill-[var(--text-muted)] text-[12px]">
              Referencia {Math.round(g.ref / 60)} h
            </text>
          </g>
        )}
        {barras ? (
          pts.map((p, i) => {
            const y = g.y(p.valor);
            const base = g.y(g.ticks[0]);
            const hgt = Math.max(0, base - y);
            const r = Math.min(4, hgt, ancho_barra / 2);
            const x0 = g.x(i) - ancho_barra / 2;
            const d = `M${x0},${base}V${y + r}Q${x0},${y} ${x0 + r},${y}H${x0 + ancho_barra - r}Q${x0 + ancho_barra},${y} ${x0 + ancho_barra},${y + r}V${base}Z`;
            // Barras calmas (lima apagada); la del foco, o la última si no hay foco, en lima brillante.
            return <path key={p.t} d={d} fill={foco === i || (foco == null && i === pts.length - 1) ? "var(--accent-500)" : "var(--accent-300)"} />;
          })
        ) : (
          <>
            {banda && <path d={banda} fill="var(--accent-500)" opacity={0.1} />}
            <path d={linea} fill="none" stroke="var(--accent-500)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {pts.map((p, i) =>
              fuera(p.valor) ? (
                <circle key={p.t} cx={g.x(i)} cy={g.y(p.valor)} r={4.5} fill={colorFuera(p.valor)} stroke="var(--fondo-0)" strokeWidth={2} />
              ) : null,
            )}
            <circle cx={g.x(pts.length - 1)} cy={g.y(pts[pts.length - 1].valor)} r={4} fill="var(--accent-500)" stroke="var(--fondo-0)" strokeWidth={2} />
          </>
        )}
        {pf && foco != null && (
          <g pointerEvents="none">
            <line x1={g.x(foco)} x2={g.x(foco)} y1={M.t} y2={M.t + g.h} stroke="var(--border-strong)" strokeWidth={1} />
            {!barras && <circle cx={g.x(foco)} cy={g.y(pf.valor)} r={5} fill="var(--accent-600)" stroke="var(--fondo-0)" strokeWidth={2} />}
          </g>
        )}
      </svg>
      {pf && foco != null && (
        <div
          className="vidrio-flotante pointer-events-none absolute top-1 z-10 rounded-md border border-border-strong px-3 py-2 shadow-2"
          style={{ left: Math.min(Math.max(0, g.x(foco) - 70), ancho - 150), minWidth: 140 }}
          aria-live="polite"
        >
          <p className="text-body font-semibold text-text">
            {fmtValor(datos.metrica, pf.valor)}{" "}
            <span className="text-small font-normal text-muted">{datos.metrica === "sueno" ? "" : datos.unidad}</span>
          </p>
          {!barras && pf.min != null && (
            <p className="tnum text-caption text-muted">
              entre {num(pf.min)} y {num(pf.max)}
            </p>
          )}
          <p className="text-caption text-muted">{diario ? dia(pf.t) : `${fechaHora(pf.t)}`}</p>
        </div>
      )}
    </div>
  );
}

export function LeyendaUmbrales({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-center gap-2 text-caption text-muted", className)}>
      <span aria-hidden className="inline-block h-3 w-5 rounded-sm bg-[var(--banda)] ring-1 ring-border-strong" />
      Rango esperado. Umbrales de ejemplo: ajústalos con el equipo de salud.
    </p>
  );
}
