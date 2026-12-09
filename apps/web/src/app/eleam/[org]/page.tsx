import { redirect } from "next/navigation";

export default async function Page({ params }: PageProps<"/eleam/[org]">) {
  const { org } = await params;
  redirect(`/eleam/${org}/turno`);
}
