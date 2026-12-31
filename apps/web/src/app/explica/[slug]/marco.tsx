"use client";
import { useWebGL } from "@/lib/webgl";

/** El explicador en su marco; si necesita 3D y el equipo no puede, lo dice. */
export function Marco({ src, titulo, webgl }: { src: string; titulo: string; webgl?: boolean }) {
  const puede = useWebGL();
  if (webgl && !puede)
    return (
      <div className="grid flex-1 place-items-center p-6 text-center">
        <div className="max-w-sm">
          <h2 className="font-display text-h3 font-semibold">Esta pieza es en 3D</h2>
          <p className="mt-2 text-small text-muted">Este navegador tiene apagados los gráficos 3D. Ábrela en otro equipo o activa la aceleración por hardware.</p>
        </div>
      </div>
    );
  return <iframe src={src} title={titulo} className="min-h-0 w-full flex-1 border-0 bg-bg" sandbox="allow-scripts allow-same-origin allow-downloads" />;
}
