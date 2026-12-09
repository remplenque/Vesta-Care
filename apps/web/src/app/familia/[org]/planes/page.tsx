"use client";
import { useParams } from "next/navigation";
import { PlanesVista } from "@/components/vesta/planes-vista";

export default function PlanesFamilia() {
  const { org } = useParams<{ org: string }>();
  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-5 p-4 pb-28 sm:p-6 sm:pb-10">
      <header>
        <h1 className="font-display text-h1 font-bold">Planes</h1>
        <p className="mt-1 text-body text-muted">Empieza gratis. Suma más personas y cuidadores cuando lo necesites.</p>
      </header>
      <PlanesVista slug={org} modoInicial="FAMILIA" />
    </div>
  );
}
