// ============================================================
//  Kind "rendimiento": rendimiento (kerma/mAs), linealidad y repetibilidad.
// ============================================================

import { resumenMuestra } from "../estadistica";

/**
 * Rendimiento (µGy/mAs) normalizado a 100 cm: `(kerma / mAs) · (d/100)² · 1000
 * · factorKv`. `factorKv` aplica la corrección por kV que decide el paquete
 * (1 = sin corrección). Orden de operaciones fijo: los resultados se congelan
 * con floats exactos.
 */
export function rendimientoUgyMas(
  kermaMgy: number,
  cargaMas: number,
  distanciaCm: number,
  factorKv = 1
): number {
  return (kermaMgy / cargaMas) * (distanciaCm / 100) ** 2 * 1000 * factorKv;
}

/**
 * Linealidad entre rendimientos consecutivos: `|r - previo| / (r + previo) ·
 * 100`. El primero no tiene paso (`null`), tampoco un paso cuyo previo es <= 0.
 * `maxPct` es el mayor paso (0 si no hay).
 */
export function linealidadConsecutiva(rend: readonly number[]): {
  porPaso: (number | null)[];
  maxPct: number;
} {
  let maxPct = 0;
  let prev: number | null = null;
  const porPaso = rend.map((r) => {
    const pct = prev != null && prev > 0 ? (Math.abs(r - prev) / (r + prev)) * 100 : null;
    if (pct != null && pct > maxPct) maxPct = pct;
    prev = r;
    return pct;
  });
  return { porPaso, maxPct };
}

/**
 * Repetibilidad de la kerma: media, desviación muestral y CV real
 * (sd / media · 100), no la desviación simple. Sin lecturas -> `undefined`.
 */
export function repetibilidad(
  kermas: readonly number[]
): { prom: number; std: number; cv: number } | undefined {
  return resumenMuestra([...kermas]);
}
