import { redirect } from "next/navigation";

/** Ruta antigua: los planes viven ahora dentro del perfil. */
export default async function Page({ params }: PageProps<"/eleam/[org]/planes">) {
  const { org } = await params;
  redirect(`/eleam/${org}/perfil#planes`);
}
