import { Registro, type VistaRegistro } from "./registro";

const VISTAS: VistaRegistro[] = ["bitacora", "traslados", "consentimientos"];

export default async function Page({ params, searchParams }: PageProps<"/eleam/[org]/registro">) {
  const { org } = await params;
  const { ver } = await searchParams;
  const vista = VISTAS.find((v) => v === ver) ?? "bitacora";
  return <Registro slug={org} vista={vista} />;
}
