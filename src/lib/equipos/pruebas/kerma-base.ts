// ============================================================
//  Kind "kerma-base": valor medido vs. línea base del equipo (± tolerancia).
//
//  Devuelve códigos de estado, no textos: el motivo de un pendiente lo redacta
//  el catálogo del paquete. Puro (sin Dexie/React).
// ============================================================

import { menorOIgual } from "./comparar";

export type ResultadoBase =
  | { estado: "sin_medicion" }
  | { estado: "sin_base" }
  | { estado: "tecnica_distinta" }
  | { estado: "evaluado"; difPct: number; conforme: boolean };

/**
 * Compara `medido` con la base: `|medido − base| / base · 100 <= toleranciaPct`
 * (frontera inclusiva). Precedencia: sin medición -> pendiente; sin base (o base
 * no positiva, que no permite dividir) -> `sin_base`; técnica distinta ->
 * `tecnica_distinta` (sin normalizar); si no, evaluado.
 */
export function evaluarContraBase(
  medido: number | undefined,
  base: { valor?: number; tecnicaCoincide: boolean } | undefined,
  cfg: { toleranciaPct: number }
): ResultadoBase {
  if (medido == null) return { estado: "sin_medicion" };
  if (base?.valor == null || !(base.valor > 0)) return { estado: "sin_base" };
  if (!base.tecnicaCoincide) return { estado: "tecnica_distinta" };
  const difPct = (Math.abs(medido - base.valor) / base.valor) * 100;
  return { estado: "evaluado", difPct, conforme: menorOIgual(difPct, cfg.toleranciaPct) };
}
