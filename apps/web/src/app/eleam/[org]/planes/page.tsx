"use client";
import { useParams } from "next/navigation";
import { Encabezado, Pagina } from "@/components/vesta/encabezado";
import { PlanesVista } from "@/components/vesta/planes-vista";

export default function Planes() {
  const { org } = useParams<{ org: string }>();
  return (
    <Pagina>
      <Encabezado titulo="Planes" descripcion="Empezar no cuesta nada. Crecer, cuando lo necesites." />
      <PlanesVista slug={org} modoInicial="ELEAM" />
    </Pagina>
  );
}
