import type { TipoEquipo } from "@/lib/db/types";
import { pruebasGenericasDeTipo } from "@/lib/db/seed";
import { getPackage } from "@/lib/equipos/registry";
import { CATALOGO_SECCIONES } from "@/lib/equipos/convencional/informe-secciones";
import { TEXTOS_PRUEBA_GENERICOS, TEXTO_PRUEBA_GENERICO_DEFECTO } from "./textos-genericos";
import { PRUEBAS_PORTATIL_DEFECTO } from "./variante-portatil";
import {
  CODIGO_INFORME_DEFECTO,
  INTRODUCCION_DEFECTO,
  INTRODUCCION_PORTATIL_DEFECTO,
  TITULO_INFORME_DEFECTO,
  soloTextos,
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
  const paquete = getPackage(tipo);
  if (paquete) {
    // Hoy el único paquete es CONVENCIONAL, cuyo catálogo de secciones es
    // CATALOGO_SECCIONES. Un paquete nuevo agregaría aquí su catálogo.
    return {
      codigo: paquete.plantilla_informe,
      tituloInforme: TITULO_INFORME_DEFECTO,
      introduccion: INTRODUCCION_DEFECTO,
      pruebas: CATALOGO_SECCIONES.map((c) => ({
        codigo: c.codigo,
        nombre: c.nombre,
        textos: soloTextos(c as unknown as Record<string, unknown>),
      })),
      textoPorDefecto: {},
      variantes: {
        portatil: {
          introduccion: INTRODUCCION_PORTATIL_DEFECTO,
          pruebas: PRUEBAS_PORTATIL_DEFECTO,
        },
      },
    };
  }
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
