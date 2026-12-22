import { db } from "@/lib/db";
import type { ConceptoGeneral } from "../types";
import { conceptoEfectivo, conceptoGeneralDe } from "../pruebas/concepto";
import { CATALOGO_SECCIONES_PERI } from "./informe-secciones";
import { cargarTablasPeri, evaluarConceptoPruebaPeri } from "./evaluacion";

/**
 * Hook `evaluarConceptoGeneral` de PERIAPICAL (supuesto 8). Recorre el
 * catálogo 3.A.1–3.A.9 (no solo las filas guardadas de `conv_informe_secciones`):
 * una prueba nunca abierta en el pre-informe también cuenta. Una fila ausente
 * es `incluida` por defecto. Regla compartida `conceptoGeneralDe` (#267):
 * cualquier No conforme -> NO_FAVORABLE; si no, "no ejecutada" -> CONDICIONADO;
 * pendiente y No aplica no fallan.
 */
export async function evaluarConceptoGeneral(visitaId: string): Promise<ConceptoGeneral> {
  const [filas, datos] = await Promise.all([
    db.conv_informe_secciones.where("visita_id").equals(visitaId).toArray(),
    cargarTablasPeri(visitaId),
  ]);
  const porCodigo = new Map(filas.filter((f) => !f.deleted_at).map((f) => [f.prueba_codigo, f]));
  const efectivos = CATALOGO_SECCIONES_PERI.map((c) => {
    const fila = porCodigo.get(c.codigo);
    return conceptoEfectivo(
      { prueba_codigo: c.codigo, incluida: fila?.incluida ?? true, concepto: fila?.concepto },
      () => evaluarConceptoPruebaPeri(c.codigo, datos)
    );
  });
  return conceptoGeneralDe(efectivos);
}
