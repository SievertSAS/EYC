// ============================================================
//  Estadística compartida — fuente única de verdad
//
//  promedio/desviacion/cvPct se reimplementaban de forma independiente en
//  evaluacion.ts, secciones-convencional.ts (4 lugares) y
//  generar-pre-informe.ts. Todas usaban la misma fórmula (n-1), pero al no
//  compartir una sola fuente, un ajuste futuro a una no se propaga a las
//  demás (#121).
//
//  Movido sin cambios desde convencional/estadistica.ts (que lo re-exporta).
// ============================================================

export function promedio(arr: number[]): number {
  return arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0;
}

export function desviacion(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = promedio(arr);
  return Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / (arr.length - 1));
}

/** Coeficiente de variación en % */
export function cvPct(arr: number[]): number {
  const m = promedio(arr);
  return m > 0 ? (desviacion(arr) / m) * 100 : 0;
}

/** Desviación según TECDOC: |promedio - nominal| / nominal × 100 */
export function desvNominal(medidos: number[], nominal: number): number {
  if (nominal === 0 || medidos.length === 0) return 0;
  const prom = promedio(medidos);
  return (Math.abs(prom - nominal) / nominal) * 100;
}

/**
 * Media, desviación muestral y CV de una muestra, o `undefined` (pendiente)
 * si no hay datos. Las funciones de arriba conservan su valor histórico 0 para
 * muestras vacías; los evaluadores nuevos usan este resumen para no confundir
 * "sin datos" con "valor cero".
 */
export function resumenMuestra(
  arr: number[]
): { prom: number; std: number; cv: number } | undefined {
  if (arr.length === 0) return undefined;
  return { prom: promedio(arr), std: desviacion(arr), cv: cvPct(arr) };
}
