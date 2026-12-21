// ============================================================
//  Concepto efectivo de una sección + rollups de estado
//
//  Lógica pura y sin conocer códigos de prueba: el paquete inyecta qué
//  evaluar (`evaluar`), qué secciones aplican (`incluida`) y cuáles tienen
//  criterio automático (`tieneCriterio`).
// ============================================================

import type {
  ConceptoGeneral,
  EstadoGrupo,
  EtiquetaConceptoGeneral,
  SeccionConcepto,
  Veredicto,
} from "./tipos";

/**
 * Concepto efectivo de una sección. Precedencia:
 *   1. `!incluida` -> "No_aplica"
 *   2. override manual "No_favorable_no_ejecutada" (no se recalcula)
 *   3. sin evaluador (datos no cargados) -> `undefined` (pendiente)
 *   4. el veredicto del evaluador
 */
export function conceptoEfectivo(
  seccion: SeccionConcepto,
  evaluar: (() => Veredicto) | undefined
): Veredicto {
  if (!seccion.incluida) return "No_aplica";
  if (seccion.concepto === "No_favorable_no_ejecutada") return "No_favorable_no_ejecutada";
  if (!evaluar) return undefined;
  return evaluar();
}

/**
 * Regla única del concepto general (#267), para todos los tipos de equipo:
 * cualquier No conforme -> NO_FAVORABLE (gana); si no, cualquier prueba
 * "no ejecutada" -> CONDICIONADO; si no, FAVORABLE. Pendiente y No aplica no
 * fallan (el gate de aprobación ya impide aprobar con pendientes reales).
 */
export function conceptoGeneralDe(efectivos: Iterable<Veredicto>): ConceptoGeneral {
  let noEjecutada = false;
  for (const e of efectivos) {
    if (e === "No_conforme") return "NO_FAVORABLE";
    if (e === "No_favorable_no_ejecutada") noEjecutada = true;
  }
  return noEjecutada ? "CONDICIONADO" : "FAVORABLE";
}

/**
 * Etiqueta del concepto general en el PDF: la misma regla que
 * `conceptoGeneralDe`, salvo que una prueba pendiente (sin datos ni override)
 * deja el pre-informe en PENDIENTE (concepto no concluyente).
 */
export function etiquetaConceptoGeneral(efectivos: readonly Veredicto[]): EtiquetaConceptoGeneral {
  const guardado = conceptoGeneralDe(efectivos);
  if (guardado === "NO_FAVORABLE") return "NO FAVORABLE";
  if (efectivos.some((e) => e === undefined)) return "PENDIENTE";
  return guardado;
}

/**
 * Progreso por grupo: una prueba cuenta como pendiente si aplica, tiene
 * criterio automático, no está marcada "no ejecutada" (#267: ya está
 * resuelta, va como CONDICIONADO) y su evaluador aún no produjo veredicto.
 */
export function estadoPorGrupo(
  catalogo: readonly { codigo: string; grupo: string }[],
  r: {
    incluida(codigo: string): boolean;
    tieneCriterio(codigo: string): boolean;
    /** Override manual "No_favorable_no_ejecutada" (opcional: sin él, ninguna). */
    noEjecutada?(codigo: string): boolean;
    evaluar(codigo: string): Veredicto;
  }
): Record<string, EstadoGrupo> {
  const porGrupo: Record<string, EstadoGrupo> = {};
  for (const cat of catalogo) {
    const g = (porGrupo[cat.grupo] ??= { total: 0, pendientes: 0 });
    g.total++;
    if (!r.incluida(cat.codigo) || !r.tieneCriterio(cat.codigo)) continue;
    if (r.noEjecutada?.(cat.codigo)) continue;
    if (r.evaluar(cat.codigo) == null) g.pendientes++;
  }
  return porGrupo;
}
