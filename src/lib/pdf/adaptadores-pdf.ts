// ============================================================
//  Registro de adaptadores PDF por tipo de equipo
//  Fuera del grafo del paquete (registry): el paquete nunca alcanza jsPDF.
//  Cada adaptador se carga con import() dinámico solo cuando se genera un PDF.
// ============================================================

import type { Equipo, TipoEquipo } from "@/lib/db/types";
import type { DatosConvencional } from "./secciones-convencional";

export interface AdaptadorPdfConvencional {
  formato: "convencional";
  recopilarDatos(visitaId: string, equipo: Equipo | undefined): Promise<DatosConvencional>;
}

/** Futuro: `| AdaptadorPdfPeriapical` — discriminado por `formato`. */
export type AdaptadorPdf = AdaptadorPdfConvencional;

const ADAPTADORES: Partial<Record<TipoEquipo, () => Promise<AdaptadorPdf>>> = {
  CONVENCIONAL: () => import("./adaptadores/convencional"),
};

/** Tipos con adaptador PDF registrado (los usa el test de completitud). */
export function tiposConAdaptadorPdf(): TipoEquipo[] {
  return Object.keys(ADAPTADORES) as TipoEquipo[];
}

/** Adaptador PDF del tipo, o null si no tiene (ruta legacy `prueba_resultados`). */
export async function cargarAdaptadorPdf(
  tipo: TipoEquipo | undefined
): Promise<AdaptadorPdf | null> {
  const cargar = tipo ? ADAPTADORES[tipo] : undefined;
  return cargar ? cargar() : null;
}
