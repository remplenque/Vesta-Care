"use client";
import { Search } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { ESTADO_TEXTO, marcaCuidado, textoSenal } from "@/lib/formato";
import { useTelefono } from "@/lib/medios";
import { useAhora } from "@/lib/reloj";
import type { Estado } from "@/lib/tipos";
import { useVivo, ordenEstado } from "@/lib/vivo";
import { Encabezado, Pagina } from "@/components/vesta/encabezado";
import { PersonaAvatar } from "@/components/vesta/persona-avatar";
import { StatusBadge } from "@/components/vesta/status-badge";
import { IconoBateria } from "@/components/vesta/device-chip";
import { Input, Select } from "@/components/ui/campo";
import { EmptyState } from "@/components/vesta/empty-state";

/** Sin mayúsculas ni tildes: "maria" encuentra a María. */
const plano = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export default function Residentes() {
  const { org } = useParams<{ org: string }>();
  const ahora = useAhora(15000);
  const personas = useVivo((s) => s.personas);
  const telefono = useTelefono();
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState<"todos" | Estado>("todos");
  const [orden, setOrden] = useState<"habitacion" | "estado">("habitacion");
  const lista = useMemo(() => {
    const n = plano(q.trim());
    return Object.values(personas)
      .filter((p) => (estado === "todos" || p.estado === estado) && (!n || plano(`${p.nombres} ${p.apellidos} ${p.habitacion ?? ""}`).includes(n)))
      .sort((a, b) =>
        orden === "estado"
          ? ordenEstado(a.estado) - ordenEstado(b.estado)
          : (a.habitacion ?? "~").localeCompare(b.habitacion ?? "~", "es", { numeric: true }) || (a.cama ?? "").localeCompare(b.cama ?? ""),
      );
  }, [personas, q, estado, orden]);

  return (
    <Pagina>
      <Encabezado titulo="Residentes" descripcion="Estado en vivo de cada residente, su reloj y su consentimiento." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input aria-label="Buscar residente" placeholder="Buscar por nombre o habitación" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
        </div>
        <div className="max-sm:flex-[1_1_9.5rem] sm:w-52">
          <Select aria-label="Filtrar por estado" value={estado} onChange={(e) => setEstado(e.target.value as typeof estado)}>
            <option value="todos">Estado: todos</option>
            {(Object.keys(ESTADO_TEXTO) as Estado[]).map((e) => (
              <option key={e} value={e}>
                {ESTADO_TEXTO[e]}
              </option>
            ))}
          </Select>
        </div>
        <div className="max-sm:flex-[1_1_9.5rem] sm:w-44">
          <Select aria-label="Ordenar" value={orden} onChange={(e) => setOrden(e.target.value as typeof orden)}>
            <option value="habitacion">Por habitación</option>
            <option value="estado">Por estado</option>
          </Select>
        </div>
        <p className="tnum ml-auto text-small max-sm:w-full text-muted" aria-live="polite">
          {lista.length} de {Object.keys(personas).length}
        </p>
      </div>
      {telefono ? (
        <ul className="flex flex-col gap-2" aria-label="Residentes">
          {lista.map((p) => (
            <li key={p.id}>
              <Link
                href={`/eleam/${org}/residentes/${p.id}`}
                className="vidrio elevable flex flex-col gap-2.5 rounded-lg border border-border bg-bg p-4 shadow-1 focus-visible:shadow-focus focus-visible:outline-none"
              >
                <span className="flex flex-wrap items-center gap-3">
                  <PersonaAvatar iniciales={p.iniciales} estado={p.estado} />
                  <span className="min-w-0 flex-[1_1_7rem]">
                    <span className="block truncate text-body font-semibold">
                      {p.nombres} {p.apellidos.split(" ")[0]}
                    </span>
                    <span className="tnum block truncate text-small text-muted">
                      {p.habitacion ?? "Sin habitación"}
                      {p.cama ? ` · ${p.cama}` : ""} · {p.edad} años
                    </span>
                  </span>
                  <StatusBadge estado={p.estado} tamano="sm" />
                </span>
                {!!p.flags?.length && <span className="text-caption text-muted">{p.flags.map((f) => marcaCuidado(f, true)).join(" · ")}</span>}
                <span className="tnum flex items-center justify-between gap-3 border-t border-border pt-2.5 text-caption text-muted">
                  <span className={cn(p.sin_datos && "text-warn")}>{p.monitoreado ? textoSenal(p, ahora) : "Sin consentimiento"}</span>
                  {p.bateria != null && (
                    <span className="inline-flex items-center gap-1.5">
                      <IconoBateria nivel={p.bateria} />
                      {p.bateria}&nbsp;%
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
          {lista.length === 0 && (
            <li>
              <EmptyState titulo="Nadie coincide con ese filtro" ilustracion={false} />
            </li>
          )}
        </ul>
      ) : (
      <div className="vidrio overflow-x-auto rounded-xl border border-border bg-bg shadow-1">
        <table className="w-full min-w-[860px] text-small">
          <caption className="sr-only">Residentes y su estado</caption>
          <thead className="border-b border-border bg-surface text-left text-caption text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Residente</th>
              <th scope="col" className="px-4 py-3 font-medium">Estado</th>
              <th scope="col" className="px-4 py-3 font-medium">Habitación</th>
              <th scope="col" className="px-4 py-3 font-medium">Reloj</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Batería</th>
              <th scope="col" className="px-4 py-3 font-medium">Última señal</th>
              <th scope="col" className="px-4 py-3 font-medium">Consentimiento</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id} className="group border-b border-border last:border-0 hover:bg-surface">
                <td className="px-4 py-2.5">
                  <Link href={`/eleam/${org}/residentes/${p.id}`} className="flex min-h-11 items-center gap-3 rounded focus-visible:shadow-focus focus-visible:outline-none">
                    <PersonaAvatar iniciales={p.iniciales} estado={p.estado} tamano="sm" />
                    <span>
                      <span className="block font-medium text-text group-hover:text-accent-700">
                        {p.nombres} {p.apellidos}
                      </span>
                      <span className="block text-caption text-muted">
                        {p.edad} años{p.flags?.length ? ` · ${p.flags.map((f) => marcaCuidado(f)).join(", ")}` : ""}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="px-4 py-2.5">
                  <StatusBadge estado={p.estado} tamano="sm" />
                </td>
                <td className="tnum px-4 py-2.5">
                  {p.habitacion ?? "—"}
                  {p.cama ? ` · ${p.cama}` : ""}
                </td>
                <td className="px-4 py-2.5 text-muted">{p.dispositivo?.nombre_fuente ?? "Sin reloj"}</td>
                <td className="tnum px-4 py-2.5 text-right">
                  <span className="inline-flex items-center gap-1.5">
                    <IconoBateria nivel={p.bateria} />
                    {p.bateria != null ? `${p.bateria} %` : "—"}
                  </span>
                </td>
                <td className={cn("tnum px-4 py-2.5", p.sin_datos ? "text-warn" : "text-muted")}>{p.dispositivo ? textoSenal(p, ahora) : "—"}</td>
                <td className="px-4 py-2.5 text-muted">
                  {p.monitoreado ? `Vigente · ${p.alcances.length} de 5` : <span className="text-nodata">Sin consentimiento</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {lista.length === 0 && <EmptyState titulo="Nadie coincide con ese filtro" ilustracion={false} />}
      </div>
      )}
    </Pagina>
  );
}
