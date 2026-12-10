import type { EstadoPruebasModulo } from "../types";
import { getEstadoPruebasPorGrupo } from "./evaluacion";

/**
 * Hook `estadoPruebasPorModulo` de CONVENCIONAL: el catálogo agrupa por letra
 * (`A`..`E`) y los módulos de visita se llaman `grupo-a`..`grupo-e`.
 */
export async function estadoPruebasPorModulo(
  visitaId: string
): Promise<Record<string, EstadoPruebasModulo>> {
  const porGrupo = await getEstadoPruebasPorGrupo(visitaId);
  return Object.fromEntries(
    Object.entries(porGrupo).map(([grupo, estado]) => [`grupo-${grupo.toLowerCase()}`, estado])
  );
}
