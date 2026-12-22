// ============================================================
//  Levantamiento radiométrico (kind "levantamiento")
//
//  Fórmula de dosis anual y criterio por tipo de área, parametrizados por la
//  config del paquete. La UI de CONVENCIONAL 2.1 conserva su cálculo inline
//  (`grupo-a-modulo.tsx`); aquí se reproduce con el mismo orden de operaciones
//  para que un test de igualdad sea posible y para la captura de PERIAPICAL.
// ============================================================

import { menorOIgual } from "./comparar";
import type { Veredicto } from "./tipos";

export interface ConfigLevantamiento {
  /** Límite de dosis anual en áreas controladas (mSv/año). */
  limiteControlada: number;
  /** Límite de dosis anual en áreas supervisadas (mSv/año). */
  limiteSupervisada: number;
  /** Carga de trabajo estándar del paquete (mA·min/semana). */
  wEstandar: number;
  /** Semanas laborales por defecto cuando el setup no las trae. */
  semanasDefecto: number;
}

/** W estimada (mA·min/semana) = radiografías por semana × mAs máximo / 60. */
export function cargaTrabajoEstimada(nrSemana: number, masMax: number): number {
  return (nrSemana * masMax) / 60;
}

/**
 * #105 — selección manual de la carga de trabajo usada en el cálculo de
 * dosis anual (Grupo A). Sin modo fijado, se mantiene el criterio
 * conservador histórico: el mayor entre la estimada y la estándar.
 */
export function calcularWUsado(
  wEstimada: number,
  wEstandar: number,
  modo: "estimada" | "tipica" | undefined
): number {
  if (modo === "estimada") return wEstimada;
  if (modo === "tipica") return wEstandar;
  return Math.max(wEstimada, wEstandar);
}

/**
 * Dosis anual (mSv/año) = msvH · (1/60) · T · U · W · semanas / I, con el
 * mismo orden de operaciones que `grupo-a-modulo.tsx`. Corriente <= 0 ->
 * `undefined` (no hay dosis calculable).
 */
export function dosisAnualMsv(p: {
  tasaUsvH: number;
  t: number;
  u: number;
  w: number;
  semanas: number;
  corrienteMa: number;
}): number | undefined {
  if (!(p.corrienteMa > 0)) return undefined;
  const msvH = p.tasaUsvH / 1000;
  return (msvH * (1 / 60) * p.t * p.u * p.w * p.semanas) / p.corrienteMa;
}

/** Concepto de un punto según su tipo de área; sin dosis o sin área -> pendiente. */
export function conceptoPunto(
  dosis: number | undefined,
  tipoArea: string | undefined,
  cfg: ConfigLevantamiento
): "Conforme" | "No_conforme" | undefined {
  if (dosis === undefined) return undefined;
  if (tipoArea === "controlada")
    return menorOIgual(dosis, cfg.limiteControlada) ? "Conforme" : "No_conforme";
  if (tipoArea === "supervisada")
    return menorOIgual(dosis, cfg.limiteSupervisada) ? "Conforme" : "No_conforme";
  return undefined;
}

/** Rollup del concepto por punto persistido (2.1): sin puntos pendiente; cualquier NC -> NC. */
export function evaluarLevantamiento(puntos: readonly { concepto?: string }[]): Veredicto {
  if (puntos.length === 0) return undefined;
  return puntos.some((p) => p.concepto === "No_conforme") ? "No_conforme" : "Conforme";
}
