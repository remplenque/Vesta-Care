"use client";
import { useVivo } from "@/lib/vivo";
import { Encabezado, Pagina } from "@/components/vesta/encabezado";
import { EditorPlano, plantilla } from "@/components/plano/editor";
import { ConsentBanner } from "@/components/vesta/consent";

export default function PlanoPagina() {
  const org = useVivo((s) => s.org);
  const plano = useVivo((s) => s.plano);
  const rol = useVivo((s) => s.rol);
  if (!org?.sitio) return null;
  return (
    <Pagina className="max-w-[1400px]">
      <Encabezado
        titulo="Plano"
        descripcion="Arma el plano de la residencia en minutos: arrastra zonas sobre la grilla de 1 m o parte de una plantilla."
      />
      {rol !== "director" && <ConsentBanner className="mb-4">Solo la dirección puede guardar cambios en el plano.</ConsentBanner>}
      <EditorPlano key={JSON.stringify(plano?.zonas.length)} inicial={plano ?? plantilla(6)} sitioId={org.sitio.id} pro={org.plan === "eleam_pro"} />
    </Pagina>
  );
}
