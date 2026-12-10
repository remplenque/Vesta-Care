import { redirect } from "next/navigation";

/** Ruta antigua: ahora vive en Registros. Conserva los parámetros (p. ej. ?persona=). */
export default async function Page({ params, searchParams }: PageProps<"/eleam/[org]/consentimientos">) {
  const { org } = await params;
  const q = new URLSearchParams({ ver: "consentimientos" });
  for (const [k, v] of Object.entries(await searchParams)) if (typeof v === "string") q.set(k, v);
  redirect(`/eleam/${org}/registro?${q}`);
}
