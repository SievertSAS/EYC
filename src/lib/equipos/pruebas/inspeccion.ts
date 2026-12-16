// ============================================================
//  Inspección visual + elementos de protección (kind "inspeccion")
// ============================================================

import type { Veredicto } from "./tipos";

/**
 * Rollup de la inspección: pendiente mientras no haya ningún concepto ni
 * elemento; con alguno, "No_conforme" si cualquiera lo es, si no "Conforme"
 * (una inspección parcialmente respondida sin NC es Conforme).
 */
export function evaluarInspeccion(
  items: readonly { concepto?: string }[],
  elementos: readonly { concepto?: string }[]
): Veredicto {
  const iniciada = items.some((i) => i.concepto) || elementos.length > 0;
  if (!iniciada) return undefined;
  const noConforme =
    items.some((i) => i.concepto === "No_conforme") ||
    elementos.some((e) => e.concepto === "No_conforme");
  return noConforme ? "No_conforme" : "Conforme";
}
