import type { TipoEquipo } from "@/lib/db/types";
import { pruebasGenericasDeTipo } from "@/lib/db/seed";
import { getPackage, getPackageImplementado } from "@/lib/equipos/registry";
import { TEXTOS_PRUEBA_GENERICOS, TEXTO_PRUEBA_GENERICO_DEFECTO } from "./textos-genericos";
import {
  CODIGO_INFORME_DEFECTO,
  INTRODUCCION_DEFECTO,
  INTRODUCCION_PORTATIL_DEFECTO,
  TITULO_INFORME_DEFECTO,
  type PlantillaBase,
  type PruebaBase,
} from "./textos-base";

// Re-export: la API pública de este módulo no cambia.
export {
  CODIGO_INFORME_DEFECTO,
  INTRODUCCION_DEFECTO,
  INTRODUCCION_PORTATIL_DEFECTO,
  TITULO_INFORME_DEFECTO,
};
export type { PlantillaBase, PruebaBase };

/**
 * Código documental de un tipo sin paquete: el de sus pruebas específicas
 * (ej. extraorales → FT-LEC-6b); si todas son comunes, el de radiografía general.
 */
function codigoGenerico(tipo: TipoEquipo): string {
  const codigos = pruebasGenericasDeTipo(tipo)
    .map((p) => p.plantilla_informe)
    .filter((c): c is string => !!c && c !== CODIGO_INFORME_DEFECTO);
  return codigos[0] ?? CODIGO_INFORME_DEFECTO;
}

export function plantillaBase(tipo: TipoEquipo): PlantillaBase {
  const delPaquete = (getPackage(tipo) ?? getPackageImplementado(tipo))?.plantillaBase?.();
  if (delPaquete) return delPaquete;
  return {
    codigo: codigoGenerico(tipo),
    tituloInforme: TITULO_INFORME_DEFECTO,
    introduccion: INTRODUCCION_DEFECTO,
    pruebas: pruebasGenericasDeTipo(tipo).map((p) => ({
      codigo: p.codigo,
      nombre: p.nombre,
      textos: { ...(TEXTOS_PRUEBA_GENERICOS[p.codigo] ?? TEXTO_PRUEBA_GENERICO_DEFECTO) },
    })),
    textoPorDefecto: TEXTO_PRUEBA_GENERICO_DEFECTO,
  };
}
