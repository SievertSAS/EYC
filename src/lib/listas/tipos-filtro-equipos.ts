import { TIPOS_EQUIPO, tipoEquipoVisible, type TipoEquipo } from "@/lib/db/types";
import { getPackagedEquipmentTypes } from "@/lib/equipos/registry";

type EquipoFiltrable = Parameters<typeof tipoEquipoVisible>[0];

/**
 * Chips del filtro de la lista de equipos: los tipos visibles (el portátil con
 * su propio chip, vía `tipoEquipoVisible`) de los equipos cuyo tipo tiene
 * paquete. La lista sin filtrar sigue mostrando todos los equipos.
 */
export function tiposFiltroEquipos(
  equipos: readonly NonNullable<EquipoFiltrable>[],
  empaquetados: readonly TipoEquipo[] = getPackagedEquipmentTypes()
): TipoEquipo[] {
  const visibles = new Set(
    equipos
      .filter((e) => e.tipo_equipo && empaquetados.includes(e.tipo_equipo))
      .map((e) => tipoEquipoVisible(e))
  );
  return TIPOS_EQUIPO.filter((t) => visibles.has(t));
}
