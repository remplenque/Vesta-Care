import { redirect } from "next/navigation";

export default async function Page({ params }: PageProps<"/familia/[org]">) {
  const { org } = await params;
  redirect(`/familia/${org}/hoy`);
}
