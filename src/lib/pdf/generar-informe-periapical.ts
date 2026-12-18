// ============================================================
//  Generador del informe PERIAPICAL (FT-LEC-6a)
//  Se carga con import() dinámico desde `generarPreInforme` (despacho
//  temprano por `adaptador.formato === "periapical"`). PR1: solo recopila y
//  aplica la guarda de pruebas pendientes; el renderer llega en una fase
//  posterior y por ahora devuelve `null`. NO importar jsPDF de forma estática.
// ============================================================

import { logger } from "@/lib/logger";
import { conceptoEfectivo } from "@/lib/equipos/pruebas/concepto";
import { evaluarConceptoPruebaPeri } from "@/lib/equipos/periapical/evaluacion";
import type { PlantillaResuelta } from "@/lib/plantillas/resolver";
import type { AdaptadorPdfPeriapical } from "./adaptadores-pdf";
import type { DatosPeriapical } from "./datos-periapical";

export interface OpcionesInformePeriapical {
  qrDataUrl?: string;
  usuarioGeneradorId?: string;
  plantilla?: PlantillaResuelta;
  /** Ignorado por PERIAPICAL (existe solo para compartir la firma con CONVENCIONAL). */
  conceptoReferencia28?: boolean;
}

/** Versión oficial: la visita ya fue aprobada o entregada (misma regla que CONVENCIONAL). */
export function esVersionFinal(datos: DatosPeriapical): boolean {
  return datos.visita.estado_visita === "aprobada" || datos.visita.estado_visita === "enviada";
}

/**
 * Pendiente = una sección incluida sin concepto, o marcada "No favorable no
 * ejecutada" (igual que `hayPendiente` de CONVENCIONAL). Recorre el catálogo
 * completo: una fila ausente cuenta como incluida.
 */
export function hayPruebaPendiente(datos: DatosPeriapical): boolean {
  return datos.catalogo.some((c) => {
    const fila = datos.secciones.get(c.codigo);
    const efectivo = conceptoEfectivo(
      { prueba_codigo: c.codigo, incluida: fila?.incluida ?? true, concepto: fila?.concepto },
      () => evaluarConceptoPruebaPeri(c.codigo, datos.tablas)
    );
    return efectivo === undefined || efectivo === "No_favorable_no_ejecutada";
  });
}

export async function generarInformePeriapical(
  visitaId: string,
  adaptador: AdaptadorPdfPeriapical,
  opts?: OpcionesInformePeriapical
): Promise<Blob | null> {
  const datos = await adaptador.recopilarDatos(visitaId, undefined, {
    usuarioGeneradorId: opts?.usuarioGeneradorId,
  });

  // Guarda: una versión OFICIAL no puede emitirse con pruebas PENDIENTE
  // (defensa en profundidad; el llamador trata `null` como fallo). Issue #243
  // fuera de alcance: se copia la regla vigente de CONVENCIONAL.
  if (esVersionFinal(datos) && hayPruebaPendiente(datos)) {
    logger.warn("pdf", "No se genera el informe OFICIAL: hay pruebas PENDIENTE sin concepto", {
      visitaId,
    });
    return null;
  }

  // El renderer llega en una fase posterior (PR2a).
  return null;
}
