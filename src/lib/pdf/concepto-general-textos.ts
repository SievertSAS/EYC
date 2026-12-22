// ============================================================
//  Notas bajo el concepto general del PDF (CONVENCIONAL y PERIAPICAL, #267).
//
//  PENDIENTE (solo pre-informe): cuenta por separado las pruebas sin datos
//  suficientes y las que no se pudieron ejecutar.
//  CONDICIONADO: una línea que explica que el concepto queda condicionado a
//  realizar las pruebas marcadas NO EJECUTADA (redacción para revisión de física).
// ============================================================

import type { EtiquetaConceptoGeneral } from "@/lib/equipos/pruebas/tipos";

export function notasConceptoGeneral(
  etiqueta: EtiquetaConceptoGeneral,
  conteo: { sinDatos: number; noEjecutadas: number }
): string[] {
  const { sinDatos, noEjecutadas } = conteo;
  if (etiqueta === "CONDICIONADO") {
    return [
      noEjecutadas === 1
        ? "El concepto queda condicionado a la realización de la prueba que no se pudo ejecutar durante la visita, identificada como NO EJECUTADA en el resumen de resultados."
        : `El concepto queda condicionado a la realización de las ${noEjecutadas} pruebas que no se pudieron ejecutar durante la visita, identificadas como NO EJECUTADA en el resumen de resultados.`,
    ];
  }
  if (etiqueta !== "PENDIENTE") return [];
  const notas: string[] = [];
  if (sinDatos > 0) {
    notas.push(
      sinDatos === 1
        ? "Queda 1 prueba sin datos suficientes para emitir concepto. El concepto definitivo del equipo se emitirá al completarla."
        : `Quedan ${sinDatos} pruebas sin datos suficientes para emitir concepto. El concepto definitivo del equipo se emitirá al completarlas.`
    );
  }
  if (noEjecutadas > 0) {
    notas.push(
      noEjecutadas === 1
        ? "Queda 1 prueba que no se pudo ejecutar. El concepto definitivo del equipo se emitirá al realizarla."
        : `Quedan ${noEjecutadas} pruebas que no se pudieron ejecutar. El concepto definitivo del equipo se emitirá al realizarlas.`
    );
  }
  return notas;
}
