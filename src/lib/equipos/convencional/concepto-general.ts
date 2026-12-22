import { db } from "@/lib/db";
import type { ConceptoGeneral } from "../types";
import { conceptoGeneralDe } from "../pruebas/concepto";
import { cargarTablasConv, conceptoEfectivoSeccion } from "./evaluacion";

/**
 * Hook `evaluarConceptoGeneral` de CONVENCIONAL (#153): evalúa sus 21 pruebas
 * con `conv_informe_secciones` + `conceptoEfectivoSeccion()` (fuente única, la
 * misma que usa el editor del pre-informe y el generador de PDF) -- NO con
 * `prueba_resultados`, que es del flujo legacy y para estos equipos siempre
 * está vacía. Regla compartida `conceptoGeneralDe` (#267): No conforme ->
 * NO_FAVORABLE; si no, "no ejecutada" -> CONDICIONADO; si no, FAVORABLE.
 */
export async function evaluarConceptoGeneral(visitaId: string): Promise<ConceptoGeneral> {
  const [secciones, datos] = await Promise.all([
    db.conv_informe_secciones.where("visita_id").equals(visitaId).toArray(),
    cargarTablasConv(visitaId),
  ]);
  return conceptoGeneralDe(secciones.map((s) => conceptoEfectivoSeccion(s, datos)));
}
