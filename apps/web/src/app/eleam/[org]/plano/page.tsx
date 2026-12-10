import { redirect } from "next/navigation";

/** Ruta antigua: el plano se edita ahora en el panel derecho del turno, con el gemelo como vista previa. */
export default async function Page({ params }: PageProps<"/eleam/[org]/plano">) {
  const { org } = await params;
  redirect(`/eleam/${org}/turno?panel=plano`);
}
