import { Turno } from "./turno";

export default async function Page({ params, searchParams }: PageProps<"/eleam/[org]/turno">) {
  const { org } = await params;
  const { panel } = await searchParams;
  return <Turno slug={org} panelInicial={panel === "plano" ? "plano" : "alertas"} />;
}
