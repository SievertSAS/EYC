// ============================================================
//  Concepto efectivo de una sección + rollups de estado
//
//  Lógica pura y sin conocer códigos de prueba: el paquete inyecta qué
//  evaluar (`evaluar`), qué secciones aplican (`incluida`) y cuáles tienen
//  criterio automático (`tieneCriterio`).
// ============================================================

import type { EstadoGrupo, SeccionConcepto, Veredicto } from "./tipos";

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

/** ¿Algún concepto efectivo hace el concepto general NO FAVORABLE? */
export function hayNoFavorable(efectivos: Iterable<Veredicto>): boolean {
  for (const e of efectivos) {
    if (e === "No_conforme" || e === "No_favorable_no_ejecutada") return true;
  }
  return false;
}

/**
 * Progreso por grupo: una prueba cuenta como pendiente si aplica, tiene
 * criterio automático y su evaluador aún no produjo veredicto.
 */
export function estadoPorGrupo(
  catalogo: readonly { codigo: string; grupo: string }[],
  r: {
    incluida(codigo: string): boolean;
    tieneCriterio(codigo: string): boolean;
    evaluar(codigo: string): Veredicto;
  }
): Record<string, EstadoGrupo> {
  const porGrupo: Record<string, EstadoGrupo> = {};
  for (const cat of catalogo) {
    const g = (porGrupo[cat.grupo] ??= { total: 0, pendientes: 0 });
    g.total++;
    if (!r.incluida(cat.codigo) || !r.tieneCriterio(cat.codigo)) continue;
    if (r.evaluar(cat.codigo) == null) g.pendientes++;
  }
  return porGrupo;
}
