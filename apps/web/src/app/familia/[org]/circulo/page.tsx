"use client";
import { Mail, UserPlus } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api, ErrorApi } from "@/lib/api";
import { avisar } from "@/lib/avisos";
import { ROL_TEXTO } from "@/lib/formato";
import { useSesion } from "@/lib/sesion";
import { useVivo } from "@/lib/vivo";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Campo, Input, Select } from "@/components/ui/campo";

interface Miembros {
  miembros: { id: string; nombre: string; email: string; rol: string }[];
  vinculados: { id: string; nombre: string; parentesco: string | null; persona_nombre: string }[];
  invitaciones: { id: string; email: string; nombre: string; rol: string; estado: string; creada_en: string }[];
  max_cuidadores: number | null;
}

export default function Circulo() {
  const { org } = useParams<{ org: string }>();
  const rol = useVivo((s) => s.rol);
  const yo = useSesion((s) => s.yo);
  const { data, refetch, isError } = useQuery({ queryKey: ["miembros", org], queryFn: () => api<Miembros>(`orgs/${org}/miembros`) });
  const [abierto, setAbierto] = useState(false);
  const [form, setForm] = useState({ nombre: "", email: "", rol: "cuidador_secundario" });
  const [error, setError] = useState<{ texto: string; plan?: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [quitar, setQuitar] = useState<Miembros["miembros"][number] | null>(null);
  const [cancelando, setCancelando] = useState<string | null>(null);
  const puedeInvitar = rol === "cuidador_principal";
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      await api(`orgs/${org}/invitaciones`, { method: "POST", json: form });
      avisar(`Invitación lista para ${form.nombre || form.email}. En la demo no se envía correo.`);
      setAbierto(false);
      setForm({ nombre: "", email: "", rol: "cuidador_secundario" });
      refetch();
    } catch (err) {
      setError({ texto: (err as Error).message, plan: err instanceof ErrorApi && err.status === 402 });
    } finally {
      setOcupado(false);
    }
  };
  const cancelar = async (i: Miembros["invitaciones"][number]) => {
    setCancelando(i.id);
    try {
      await api(`orgs/${org}/invitaciones/${i.id}`, { method: "DELETE" });
      avisar(`Cancelaste la invitación de ${i.nombre || i.email}.`, "info");
    } catch (e) {
      avisar((e as Error).message, "error");
    } finally {
      await refetch();
      setCancelando(null);
    }
  };
  const quitarAcceso = async () => {
    if (!quitar) return;
    setOcupado(true);
    try {
      await api(`orgs/${org}/miembros/${quitar.id}`, { method: "DELETE" });
      avisar(`${quitar.nombre} ya no tiene acceso.`, "info");
      setQuitar(null);
      await refetch();
    } catch (e) {
      avisar((e as Error).message, "error");
    } finally {
      setOcupado(false);
    }
  };
  const n = data?.miembros.length ?? 0;
  const pendientes = data?.invitaciones.length ?? 0;
  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-5 p-4 pb-28 sm:p-6 sm:pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-h1 font-bold">Círculo de cuidado</h1>
          <p className="mt-1 text-body text-muted">Quienes reciben las alertas y pueden ver cómo está.</p>
        </div>
        {puedeInvitar && (
          <Button
            onClick={() => {
              setError(null);
              setAbierto(true);
            }}
          >
            <UserPlus aria-hidden /> Invitar
          </Button>
        )}
      </header>
      {data?.max_cuidadores != null && (
        <p className="tnum text-small text-muted">
          Usas {n + pendientes} de {data.max_cuidadores} lugares de tu plan
          {pendientes ? `, contando ${pendientes === 1 ? "la invitación pendiente" : `las ${pendientes} invitaciones pendientes`}` : ""}.
          {puedeInvitar && n + pendientes >= data.max_cuidadores && (
            <>
              {" "}
              <Link href={`/familia/${org}/planes`} className="font-medium text-accent-700 underline">
                Con Familia Plus puedes sumar más
              </Link>
              .
            </>
          )}
        </p>
      )}
      {isError && !data && <p className="text-small text-muted">No pudimos cargar el círculo. Reintentaremos en un momento.</p>}
      <ul className="flex flex-col gap-2">
        {data?.miembros.map((m) => (
          <li key={m.id} className="vidrio flex items-center gap-3 rounded-lg border border-border bg-bg px-4 py-3">
            <span className="grid size-10 place-items-center rounded-full bg-accent-100 text-small font-semibold text-accent-700">
              {m.nombre
                .split(" ")
                .map((x) => x[0])
                .slice(0, 2)
                .join("")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body font-medium">
                {m.nombre}
                {m.id === yo?.id && <span className="font-normal text-muted"> (tú)</span>}
              </span>
              <span className="block text-small text-muted">{ROL_TEXTO[m.rol] ?? m.rol}</span>
            </span>
            {puedeInvitar && m.rol === "cuidador_secundario" && (
              <Button variant="ghost" size="sm" onClick={() => setQuitar(m)}>
                Quitar acceso<span className="sr-only"> a {m.nombre}</span>
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!!data?.invitaciones.length && (
        <section aria-labelledby="inv-t">
          <h2 id="inv-t" className="mb-2 text-h3 font-semibold">
            Invitaciones pendientes
          </h2>
          <ul className="flex flex-col gap-2">
            {data.invitaciones.map((i) => (
              <li key={i.id} className="vidrio flex items-center gap-3 rounded-lg border border-dashed border-border-strong bg-bg px-4 py-3 text-small">
                <Mail aria-hidden className="size-4 shrink-0 text-muted" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{i.nombre || i.email}</span>
                  <span className="block truncate text-muted">
                    {ROL_TEXTO[i.rol] ?? i.rol}
                    {i.nombre ? ` · ${i.email}` : ""}
                  </span>
                </span>
                {puedeInvitar && (
                  <Button variant="ghost" size="sm" loading={cancelando === i.id} onClick={() => cancelar(i)}>
                    Cancelar<span className="sr-only"> la invitación de {i.nombre || i.email}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent titulo="Invitar a tu círculo" descripcion="Recibirá un enlace para unirse. Puedes quitarle el acceso cuando quieras.">
          <form onSubmit={enviar} className="flex flex-col gap-4">
            <Campo etiqueta="Nombre">{(p) => <Input {...p} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} autoComplete="name" />}</Campo>
            <Campo etiqueta="Correo">
              {(p) => <Input {...p} type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />}
            </Campo>
            <Campo etiqueta="Rol">
              {(p) => (
                <Select {...p} value={form.rol} onChange={(e) => setForm({ ...form, rol: e.target.value })}>
                  <option value="cuidador_secundario">Apoyo · ve y recibe alertas</option>
                  <option value="cuidador_principal">Principal · además gestiona</option>
                </Select>
              )}
            </Campo>
            {error && (
              <div role="alert" className="rounded-md border border-warn/25 bg-warn-bg p-3 text-small">
                <p className="text-text">{error.texto}</p>
                {error.plan && (
                  <Link href={`/familia/${org}/planes`} className="mt-1 inline-block font-medium text-accent-700 underline">
                    Ver Familia Plus
                  </Link>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setAbierto(false)}>
                Cancelar
              </Button>
              <Button type="submit" loading={ocupado}>
                Enviar invitación
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!quitar} onOpenChange={(o) => !o && setQuitar(null)}>
        {quitar && (
          <DialogContent titulo={`¿Quitarle el acceso a ${quitar.nombre}?`} descripcion="Círculo de cuidado">
            <p className="text-body text-muted">Deja de ver los datos y de recibir alertas desde ahora. Puedes volver a invitar cuando quieras.</p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setQuitar(null)}>
                Cancelar
              </Button>
              <Button variant="danger-soft" onClick={quitarAcceso} loading={ocupado}>
                Quitar acceso
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
