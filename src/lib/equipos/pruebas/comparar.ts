// ============================================================
//  Comparación contra límites con tolerancia de coma flotante (#268)
//
//  Los valores evaluados (CV, desviaciones %, variaciones relativas) salen de
//  operaciones en IEEE-754 que dejan artefactos: un CV que vale exactamente
//  5 % se calcula como 5.000000000000004 y una desviación de 10 % como
//  10.000000000000009. Comparados en crudo con `<= 5` / `<= 10`, quedan
//  No conforme por un error de representación, no por la medición.
//
//  Estas funciones solo absorben ese ruido: la tolerancia es relativa
//  (1e-9 de la magnitud, mínimo 1e-9 absoluto), muy por debajo de cualquier
//  diferencia física. NO redondean a los decimales mostrados: 5.01 % o
//  5.0000001 % siguen fallando contra `<= 5 %`.
//
//  - Inclusivas (`<=`, `>=`): un valor a menos de EPS del límite cumple.
//  - Estrictas (`<`, `>`): un valor a menos de EPS del límite cuenta como
//    igual al límite, así que NO cumple.
//  - Con un operando no finito (Infinity, NaN) se compara en crudo.
// ============================================================

const TOLERANCIA_RELATIVA = 1e-9;

function eps(a: number, b: number): number {
  return TOLERANCIA_RELATIVA * Math.max(1, Math.abs(a), Math.abs(b));
}

const finitos = (a: number, b: number) => Number.isFinite(a) && Number.isFinite(b);

/** `a <= b` tolerando artefactos de coma flotante. */
export function menorOIgual(a: number, b: number): boolean {
  return finitos(a, b) ? a <= b + eps(a, b) : a <= b;
}

/** `a >= b` tolerando artefactos de coma flotante. */
export function mayorOIgual(a: number, b: number): boolean {
  return finitos(a, b) ? a >= b - eps(a, b) : a >= b;
}

/** `a < b` estricto: un valor a un artefacto de `b` se considera igual a `b`. */
export function menor(a: number, b: number): boolean {
  return finitos(a, b) ? a < b - eps(a, b) : a < b;
}

/** `a > b` estricto: un valor a un artefacto de `b` se considera igual a `b`. */
export function mayor(a: number, b: number): boolean {
  return finitos(a, b) ? a > b + eps(a, b) : a > b;
}

/**
 * `a` y `b` iguales salvo artefactos de coma flotante (técnica actual vs. la
 * de la línea base, valores comunes de una captura). Misma fórmula en crudo,
 * sin rama para no finitos: `iguales(Infinity, Infinity)` es `false`.
 */
export function iguales(a: number, b: number): boolean {
  return Math.abs(a - b) <= eps(a, b);
}
