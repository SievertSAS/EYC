// ============================================================
//  Registro de adaptadores PDF por tipo de equipo
//  Fuera del grafo del paquete (registry): el paquete nunca alcanza jsPDF.
//  Cada adaptador se carga con import() dinámico solo cuando se genera un PDF.
// ============================================================

import type { Equipo, TipoEquipo } from "@/lib/db/types";
import type { DatosConvencional } from "./secciones-convencional";
import type { DatosPeriapical } from "./datos-periapical";

export interface AdaptadorPdfConvencional {
  formato: "convencional";
  recopilarDatos(visitaId: string, equipo: Equipo | undefined): Promise<DatosConvencional>;
}

export interface AdaptadorPdfPeriapical {
  formato: "periapical";
  recopilarDatos(
    visitaId: string,
    equipo: Equipo | undefined,
    opts?: { usuarioGeneradorId?: string }
  ): Promise<DatosPeriapical>;
}

/** Discriminado por `formato`. */
export type AdaptadorPdf = AdaptadorPdfConvencional | AdaptadorPdfPeriapical;

/**
 * Legacy: tipo con el que se genera/publica el informe de una visita SIN equipo.
 * Declarada aquí para que los dos sitios con el literal usen una sola fuente
 * (el uso llega en una fase posterior; mismo valor, mismos bytes).
 */
export const TIPO_INFORME_SIN_EQUIPO: TipoEquipo = "CONVENCIONAL";

const ADAPTADORES: Partial<Record<TipoEquipo, () => Promise<AdaptadorPdf>>> = {
  CONVENCIONAL: () => import("./adaptadores/convencional"),
  // Resolución independiente del registro (PACKAGES): el PDF sigue generable
  // aunque el tipo no esté registrado o se revierta su registro.
  PERIAPICAL: () => import("./adaptadores/periapical"),
  // Legacy (#295): hoy el portátil es PERIAPICAL + tipo_instalacion 'portatil'.
  PERIAPICAL_PORTATIL: () => import("./adaptadores/periapical"),
};

/** Tipos con adaptador PDF registrado (los usa el test de completitud). */
export function tiposConAdaptadorPdf(): TipoEquipo[] {
  return Object.keys(ADAPTADORES) as TipoEquipo[];
}

/**
 * Adaptador PDF del tipo, o null si no tiene (ruta legacy `prueba_resultados`).
 * La sobrecarga de CONVENCIONAL conserva el tipo estrecho para sus llamadores.
 */
export async function cargarAdaptadorPdf(tipo: "CONVENCIONAL"): Promise<AdaptadorPdfConvencional>;
export async function cargarAdaptadorPdf(
  tipo: TipoEquipo | undefined
): Promise<AdaptadorPdf | null>;
export async function cargarAdaptadorPdf(
  tipo: TipoEquipo | undefined
): Promise<AdaptadorPdf | null> {
  const cargar = tipo ? ADAPTADORES[tipo] : undefined;
  return cargar ? cargar() : null;
}
