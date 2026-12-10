import type { PlantillaBase } from "@/lib/plantillas/textos-base";
import {
  INTRODUCCION_DEFECTO,
  INTRODUCCION_PORTATIL_DEFECTO,
  TITULO_INFORME_DEFECTO,
  soloTextos,
} from "@/lib/plantillas/textos-base";
import { PRUEBAS_PORTATIL_DEFECTO } from "@/lib/plantillas/variante-portatil";
import { CATALOGO_SECCIONES } from "./informe-secciones";

/** Hook `plantillaBase` de CONVENCIONAL: textos v0 del catálogo de secciones (fijo + portátil). */
export function plantillaBase(): PlantillaBase {
  return {
    codigo: "FT-LEC-6c",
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
