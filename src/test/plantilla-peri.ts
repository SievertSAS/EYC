import type { TipoEquipo } from "@/lib/db/types";
import { PERIAPICAL_PACKAGE } from "@/lib/equipos/periapical";
import type { PlantillaResuelta } from "@/lib/plantillas/resolver";

/**
 * Plantilla v0 del paquete PERIAPICAL (FT-LEC-6a). Mientras el tipo no esté
 * registrado (PR4) el resolver devolvería los textos genéricos de radiografía
 * general, así que los tests la inyectan por `opts.plantilla` (la misma vía que
 * usa la publicación oficial).
 */
export function plantillaPeri(tipo: TipoEquipo = "PERIAPICAL"): PlantillaResuelta {
  const base = PERIAPICAL_PACKAGE.plantillaBase!();
  return {
    tipoEquipo: tipo,
    tipoInstalacion: "fijo",
    plantillaId: null,
    version: 0,
    codigo: base.codigo,
    tituloInforme: base.tituloInforme,
    introduccion: base.introduccion,
    pruebas: base.pruebas,
    textoPorDefecto: base.textoPorDefecto,
  };
}
