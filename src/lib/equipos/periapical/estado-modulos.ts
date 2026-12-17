import { db } from "@/lib/db";
import type { EstadoPruebasModulo } from "../types";
import { estadoPorGrupo } from "../pruebas/concepto";
import type { EstadoGrupo } from "../pruebas/tipos";
import { CATALOGO_SECCIONES_PERI } from "./informe-secciones";
import { cargarTablasPeri, evaluarConceptoPruebaPeri, tieneCriterioPeri } from "./evaluacion";

/**
 * Estado de resolución de las nueve pruebas por letra de grupo (A-C). Una
 * prueba cuenta como resuelta si está excluida (incluida === false) o si su
 * evaluador ya produjo un veredicto (No aplica incluido). Sin fila de sección,
 * la prueba está incluida.
 */
export async function getEstadoPruebasPorGrupoPeri(
  visitaId: string
): Promise<Record<string, EstadoGrupo>> {
  const [datos, filas] = await Promise.all([
    cargarTablasPeri(visitaId),
    db.conv_informe_secciones.where("visita_id").equals(visitaId).toArray(),
  ]);
  const incluidas = new Map(
    filas.filter((f) => !f.deleted_at).map((f) => [f.prueba_codigo, f.incluida])
  );
  return estadoPorGrupo(CATALOGO_SECCIONES_PERI, {
    incluida: (codigo) => incluidas.get(codigo) ?? true,
    tieneCriterio: tieneCriterioPeri,
    evaluar: (codigo) => evaluarConceptoPruebaPeri(codigo, datos),
  });
}

/** Hook `estadoPruebasPorModulo`: los módulos de visita se llaman `grupo-a`..`grupo-c`. */
export async function estadoPruebasPorModulo(
  visitaId: string
): Promise<Record<string, EstadoPruebasModulo>> {
  const porGrupo = await getEstadoPruebasPorGrupoPeri(visitaId);
  return Object.fromEntries(
    Object.entries(porGrupo).map(([grupo, estado]) => [`grupo-${grupo.toLowerCase()}`, estado])
  );
}
