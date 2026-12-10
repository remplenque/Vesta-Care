import { cn } from "@/lib/cn";

/** Sparkline de 24 h: trazo en tono de apoyo y punto final en el acento (dataviz: stat tile trend). */
export function Sparkline({
  valores,
  ancho = 120,
  alto = 32,
  className,
  etiqueta,
}: {
  valores: number[];
  ancho?: number;
  alto?: number;
  className?: string;
  etiqueta?: string;
}) {
  const v = valores.filter((x) => Number.isFinite(x));
  if (v.length < 2) return <div style={{ width: ancho, height: alto }} className={className} aria-hidden />;
  const min = Math.min(...v);
  const max = Math.max(...v);
  const pad = 4;
  const x = (i: number) => pad + (i / (v.length - 1)) * (ancho - pad * 2);
  const y = (val: number) => (max === min ? alto / 2 : pad + (1 - (val - min) / (max - min)) * (alto - pad * 2));
  const d = v.map((val, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(val).toFixed(1)}`).join("");
  const ult = v.length - 1;
  return (
    <svg
      width={ancho}
      height={alto}
      viewBox={`0 0 ${ancho} ${alto}`}
      className={cn("overflow-visible", className)}
      role={etiqueta ? "img" : undefined}
      aria-label={etiqueta}
      aria-hidden={etiqueta ? undefined : true}
    >
      <path d={d} fill="none" stroke="var(--accent-300)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(ult)} cy={y(v[ult])} r={4} fill="var(--accent-500)" stroke="var(--fondo-0)" strokeWidth={2} />
    </svg>
  );
}
