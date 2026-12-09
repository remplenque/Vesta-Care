"use client";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useVivo } from "@/lib/vivo";
import { ConsentimientoEditor } from "@/components/vesta/consentimiento-editor";
import { Segmented } from "@/components/ui/segmented";

export default function ConsentimientoFamilia() {
  const { org } = useParams<{ org: string }>();
  const mapa = useVivo((s) => s.personas);
  const personas = useMemo(() => Object.values(mapa), [mapa]);
  const [sel, setSel] = useState<string | null>(null);
  const actual = personas.find((p) => p.id === sel) ?? personas[0];
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5 p-4 pb-28 sm:p-6 sm:pb-10">
      <header>
        <h1 className="font-display text-h1 font-bold">Consentimiento</h1>
        <p className="mt-1 max-w-2xl text-body text-muted">Qué datos del reloj se comparten y con quién. La decisión es de la persona o de su representante.</p>
      </header>
      {personas.length > 1 && (
        <Segmented etiqueta="Persona" valor={actual?.id ?? ""} onChange={setSel} opciones={personas.map((p) => ({ valor: p.id, texto: p.nombres.split(" ")[0] }))} />
      )}
      {actual && <ConsentimientoEditor key={actual.id} personaId={actual.id} nombre={`${actual.nombres} ${actual.apellidos.split(" ")[0]}`} slug={org} verAuditoria />}
    </div>
  );
}
