"use client";

import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PARAM_ORDEN, PARAM_SENTIDO, parseOrden, type OrdenColumna } from "@/lib/listas/ordenar";

// ============================================================
//  #288 — Orden por columna de las tablas de listado.
//  Clic en un encabezado: ascendente → descendente → orden por defecto.
// ============================================================

export function siguienteOrden<C extends string>(
  actual: OrdenColumna<C> | null,
  columna: C
): OrdenColumna<C> | null {
  if (!actual || actual.columna !== columna) return { columna, sentido: "asc" };
  if (actual.sentido === "asc") return { columna, sentido: "desc" };
  return null;
}

/**
 * Orden en estado local, para los listados cuyos filtros tampoco viven en la
 * URL (clientes, equipos, informes). `onCambio` se llama en cada clic: ahí
 * cada página vuelve a la página 1, igual que con sus filtros.
 */
export function useOrdenTabla<C extends string>({ onCambio }: { onCambio?: () => void } = {}): [
  OrdenColumna<C> | null,
  (columna: C) => void,
] {
  const [orden, setOrden] = useState<OrdenColumna<C> | null>(null);
  const alternar = useCallback(
    (columna: C) => {
      setOrden((actual) => siguienteOrden(actual, columna));
      onCambio?.();
    },
    [onCambio]
  );
  return [orden, alternar];
}

/**
 * Orden en `?orden=col&dir=desc`, para los listados que guardan sus filtros
 * en la URL (visitas, solicitudes): sobrevive a una recarga igual que ellos.
 * Escribir el orden quita `?pagina` (vuelve a la 1); `useFiltrosUrl` conserva
 * estos params al cambiar un filtro. Mismo requisito de `<Suspense>` que
 * `useSearchParams`.
 */
export function useOrdenUrl<C extends string>(
  columnas: readonly C[]
): [OrdenColumna<C> | null, (columna: C) => void] {
  const searchParams = useSearchParams();
  const qs = searchParams.toString();
  const orden = useMemo(() => parseOrden(new URLSearchParams(qs), columnas), [qs, columnas]);

  const alternar = useCallback(
    (columna: C) => {
      // Se parte de la URL vigente (no del render), como en useFiltrosUrl.
      const params = new URLSearchParams(window.location.search);
      const nuevo = siguienteOrden(parseOrden(params, columnas), columna);
      params.delete("pagina");
      params.delete(PARAM_ORDEN);
      params.delete(PARAM_SENTIDO);
      if (nuevo) {
        params.set(PARAM_ORDEN, nuevo.columna);
        if (nuevo.sentido === "desc") params.set(PARAM_SENTIDO, "desc");
      }
      const query = params.toString();
      const { pathname, hash } = window.location;
      window.history.replaceState(null, "", `${pathname}${query ? `?${query}` : ""}${hash}`);
    },
    [columnas]
  );

  return [orden, alternar];
}
