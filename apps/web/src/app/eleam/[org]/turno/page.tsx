import { Turno } from "./turno";

export default async function Page({ params }: PageProps<"/eleam/[org]/turno">) {
  const { org } = await params;
  return <Turno slug={org} />;
}
