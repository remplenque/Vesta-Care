"use client";
import { num } from "@/lib/formato";
import type { Sitio } from "@/lib/tipos";

/** Mapa simple casa/afuera: la casa al centro, la zona segura como círculo y la persona como punto. Sin teselas ni terceros. */
export function MapaCasa({ sitio, lat, lon, nombre, iniciales }: { sitio: Sitio; lat?: number | null; lon?: number | null; nombre: string; iniciales: string }) {
  const R = sitio.geocerca?.radio_m ?? 120;
  const tiene = lat != null && lon != null;
  const dx = tiene ? (lon! - sitio.lon) * 111320 * Math.cos((sitio.lat * Math.PI) / 180) : 0;
  const dy = tiene ? (lat! - sitio.lat) * 110540 : 0;
  const d = Math.hypot(dx, dy);
  const escalaM = Math.max(R * 2.6, d * 2.4); // metros visibles en el ancho
  const W = 640;
  const H = 300;
  const k = W / escalaM;
  const cx = W / 2;
  const cy = H / 2;
  const px = cx + dx * k;
  const py = cy - dy * k;
  const afuera = d > R;
  return (
    <figure className="overflow-hidden rounded-lg border border-border bg-[var(--zona-patio)]">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={tiene ? `${nombre} está ${afuera ? `afuera, a unos ${num(d)} metros de casa` : "en casa"}` : "Sin posición reciente"}>
        <defs>
          <pattern id="calles" width="80" height="80" patternUnits="userSpaceOnUse">
            <path d="M0 40H80M40 0V80" stroke="var(--bg)" strokeWidth="10" opacity=".7" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#calles)" />
        <circle cx={cx} cy={cy} r={R * k} fill="var(--accent-50)" fillOpacity=".75" stroke="var(--accent-300)" strokeDasharray="6 6" strokeWidth="2" />
        <g transform={`translate(${cx - 14} ${cy - 14})`}>
          <rect width="28" height="28" rx="7" fill="var(--bg)" stroke="var(--border-strong)" />
          <path d="M8 19v-6l6-5 6 5v6h-4v-4h-4v4z" fill="var(--accent-600)" />
        </g>
        <text x={cx} y={cy + R * k + 18} textAnchor="middle" className="fill-[var(--text-muted)] text-[12px]">
          Zona segura · {num(R)} m
        </text>
        {tiene && (
          <g transform={`translate(${Math.min(W - 24, Math.max(24, px))} ${Math.min(H - 24, Math.max(24, py))})`}>
            <circle r="20" fill={afuera ? "var(--warn-dot)" : "var(--ok-dot)"} opacity=".25" />
            <circle r="15" fill="var(--bg)" stroke={afuera ? "var(--warn-dot)" : "var(--ok-dot)"} strokeWidth="3" />
            <text textAnchor="middle" dy="4" className="fill-[var(--accent-700)] text-[11px] font-semibold">
              {iniciales}
            </text>
          </g>
        )}
      </svg>
      <figcaption className="flex items-center justify-between gap-2 bg-bg px-4 py-2.5 text-small">
        <span className={afuera ? "font-medium text-warn" : "font-medium text-ok"}>{!tiene ? "Sin posición reciente" : afuera ? `Afuera · a ${num(d)} m de casa` : "En casa"}</span>
        <span className="text-caption text-muted">Posición aproximada del reloj</span>
      </figcaption>
    </figure>
  );
}
