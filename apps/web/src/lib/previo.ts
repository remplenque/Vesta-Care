/**
 * Mientras llega la versión nueva de una consulta se sigue viendo la anterior, para que la pantalla no parpadee. Pero
 * solo si es de lo mismo: con otra persona, otra residencia u otra métrica, mostrar lo anterior es mostrar un dato falso.
 * Las claves van de lo general a lo particular: [qué, de quién, …lo que solo refresca], y `fijas` dice cuántas partes
 * tienen que coincidir.
 */
export function esDeLoMismo(clave: readonly unknown[], anterior: readonly unknown[] | undefined, fijas = 2): boolean {
  if (!anterior) return false;
  for (let i = 0; i < fijas; i++) if (clave[i] !== anterior[i]) return false;
  return true;
}

/** Opciones para `useQuery`: la clave más la regla de arriba. La función es nueva en cada render a propósito: si fuera
 *  la misma, TanStack reutilizaría lo que ya estaba mostrando sin volver a preguntar de quién es. */
export const conPrevio = (clave: readonly unknown[], fijas = 2) => ({
  queryKey: clave,
  placeholderData: <T,>(previo: T | undefined, consulta?: { queryKey: readonly unknown[] }) =>
    esDeLoMismo(clave, consulta?.queryKey, fijas) ? previo : undefined,
});
