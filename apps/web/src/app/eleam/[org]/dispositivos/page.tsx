"use client";
import { Plus, Radio, Smartphone } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { conPrevio } from "@/lib/previo";
import { avisar } from "@/lib/avisos";
import { FUENTE, hace, num } from "@/lib/formato";
import { useAhora } from "@/lib/reloj";
import type { Fuente } from "@/lib/tipos";
import { useVivo } from "@/lib/vivo";
import { Encabezado, Pagina } from "@/components/vesta/encabezado";
import { IconoBateria } from "@/components/vesta/device-chip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Campo, Input, Select } from "@/components/ui/campo";

const ESTADO_DISPOSITIVO: Record<string, string> = { activo: "Activo", sin_datos: "Sin datos", inactivo: "Inactivo", baja: "De baja", no_usado: "Sin uso" };
const VACIO = { fuente: "gcare_4g" as Fuente, id_externo: "", persona_id: "" };

interface Disp {
  id: string;
  fuente: Fuente;
  fuente_info: { nombre: string; representa: string; transporte: string; latencia: string; modelo: string };
  id_externo: string;
  modelo: string;
  estado: string;
  ultima_senal: string | null;
  bateria: number | null;
  en_muneca: boolean | null;
  latencia_s: number | null;
  persona_id: string | null;
  persona_nombre: string | null;
  habitacion: string | null;
}

export default function Dispositivos() {
  const { org } = useParams<{ org: string }>();
  const ahora = useAhora(15000);
  const pulso = useVivo((s) => s.pulso);
  const personas = useVivo((s) => s.personas);
  const { data = [], refetch } = useQuery({ ...conPrevio(["dispositivos", org, Math.floor(pulso / 20)]), queryFn: () => api<Disp[]>(`orgs/${org}/dispositivos`) });
  const [nuevo, setNuevo] = useState(false);
  const [form, setForm] = useState(VACIO);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const rol = useVivo((s) => s.rol);
  const puedeAsignar = rol === "director" || rol === "cuidador";
  const residentes = Object.values(personas).sort((a, b) => a.nombres.localeCompare(b.nombres, "es"));
  const grupos = [
    { titulo: "Sin reloj", lista: residentes.filter((p) => !p.dispositivo) },
    { titulo: "Ya tienen reloj (se reemplaza)", lista: residentes.filter((p) => p.dispositivo) },
  ].filter((g) => g.lista.length);
  const elegido = residentes.find((p) => p.id === form.persona_id);
  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      await api("dispositivos", { method: "POST", json: { ...form, id_externo: form.id_externo.trim(), persona_id: form.persona_id || null } });
      avisar("Reloj asignado. Empezará a reportar en cuanto se encienda.");
      setNuevo(false);
      setForm(VACIO);
      refetch();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <Pagina>
      <Encabezado
        titulo="Dispositivos"
        descripcion="Cada reloj, de dónde vienen sus datos y cuánto tardan en llegar. Vesta acepta relojes 4G y relojes de consumo (Android, Apple)."
        acciones={
          puedeAsignar && (
            <Button
              onClick={() => {
                setError(null);
                setNuevo(true);
              }}
            >
              <Plus aria-hidden /> Asignar reloj
            </Button>
          )
        }
      />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {data.map((d) => {
          const consumo = FUENTE[d.fuente]?.tipo === "consumo";
          const I = consumo ? Smartphone : Radio;
          return (
            <article key={d.id} className="vidrio flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-bg p-4 shadow-1">
              <div className="flex items-start gap-3">
                <span className="grid size-10 place-items-center rounded-lg bg-accent-50 text-accent-600">
                  <I aria-hidden className="size-5 stroke-[1.75]" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-body font-semibold">{d.fuente_info.nombre}</h2>
                  <p className="truncate text-caption text-muted">{d.modelo}</p>
                  <p className="tnum truncate text-caption text-muted" title={d.id_externo}>
                    {d.id_externo}
                  </p>
                </div>
                <span className={d.estado === "activo" ? "text-caption font-medium text-ok" : "text-caption text-muted"}>{ESTADO_DISPOSITIVO[d.estado] ?? d.estado.replace(/_/g, " ")}</span>
              </div>
              <p className="text-small">{d.persona_nombre ? `${d.persona_nombre}${d.habitacion ? ` · ${d.habitacion}` : ""}` : <span className="text-muted">Sin asignar</span>}</p>
              <dl className="grid grid-cols-3 gap-2 rounded-md bg-surface p-3 text-small">
                <div>
                  <dt className="text-caption text-muted">Batería</dt>
                  <dd className="tnum flex items-center gap-1">
                    <IconoBateria nivel={d.bateria} /> {d.bateria != null ? `${d.bateria} %` : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-caption text-muted">Latencia</dt>
                  <dd className="tnum">{consumo ? "En lote" : d.latencia_s != null ? `${num(d.latencia_s, 1)} s` : "—"}</dd>
                </div>
                <div>
                  <dt className="text-caption text-muted">Última señal</dt>
                  <dd className="tnum">{d.ultima_senal ? hace(d.ultima_senal, ahora) : d.persona_id ? "Aún no llega" : "—"}</dd>
                </div>
              </dl>
              <p className="text-caption text-muted">
                {d.fuente_info.transporte} · latencia típica {d.fuente_info.latencia}
              </p>
            </article>
          );
        })}
      </div>
      <Dialog open={nuevo} onOpenChange={setNuevo}>
        <DialogContent titulo="Asignar un reloj" descripcion="Registra el identificador del reloj y a quién pertenece.">
          <form onSubmit={crear} className="flex flex-col gap-4">
            <Campo etiqueta="Tipo de reloj">
              {(p) => (
                <Select {...p} value={form.fuente} onChange={(e) => setForm({ ...form, fuente: e.target.value as Fuente })}>
                  {(Object.keys(FUENTE) as Fuente[]).map((f) => (
                    <option key={f} value={f}>
                      {FUENTE[f].nombre}
                    </option>
                  ))}
                </Select>
              )}
            </Campo>
            <Campo etiqueta="Identificador" ayuda="IMEI para relojes 4G; nombre del dispositivo para Android o Apple.">
              {(p) => <Input {...p} required minLength={3} value={form.id_externo} onChange={(e) => setForm({ ...form, id_externo: e.target.value })} />}
            </Campo>
            <Campo etiqueta="Residente">
              {(p) => (
                <Select {...p} required value={form.persona_id} onChange={(e) => setForm({ ...form, persona_id: e.target.value })}>
                  <option value="">Elige a quién…</option>
                  {grupos.map((g) => (
                    <optgroup key={g.titulo} label={g.titulo}>
                      {g.lista.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.nombres} {x.apellidos} {x.habitacion ? `· ${x.habitacion}` : ""}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              )}
            </Campo>
            {elegido?.dispositivo && (
              <p className="rounded-md bg-surface px-3 py-2 text-small text-muted">
                {elegido.nombres} usa hoy {elegido.dispositivo.nombre_fuente}. Al asignar este, el anterior queda sin uso.
              </p>
            )}
            {error && (
              <p role="alert" className="text-small text-crit">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setNuevo(false)}>
                Cancelar
              </Button>
              <Button type="submit" loading={ocupado}>
                Asignar
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </Pagina>
  );
}
