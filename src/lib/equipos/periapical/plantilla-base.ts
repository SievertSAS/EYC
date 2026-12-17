import type { PlantillaBase } from "@/lib/plantillas/textos-base";
import { soloTextos } from "@/lib/plantillas/textos-base";
import { CATALOGO_SECCIONES_PERI } from "./informe-secciones";

export const CODIGO_PLANTILLA_PERI = "FT-LEC-6a";

/** Título de la portada (CE_NIT A11, sin el código del informe). */
export const TITULO_INFORME_PERI =
  "CONTROL DE CALIDAD Y ESTUDIO AMBIENTAL EN UNIDADES DE RADIOGRAFÍA INTRAORAL";

/** Introducción (CE_NIT A148) partida en párrafos por frase. */
export const PARRAFOS_INTRODUCCION_PERI = [
  "El presente informe técnico documenta los resultados del control de calidad efectuado al equipo generador de radiación ionizante destinado a la práctica de radiografía dental intraoral (periapical), en cumplimiento de la Resolución 1811 de 2025 del Ministerio de Salud y Protección Social y demás disposiciones vigentes en materia de protección radiológica.",
  "Las pruebas fueron realizadas conforme a los lineamientos establecidos en el documento IAEA-TECDOC-1958, “Protocolos de Control de Calidad para Radiodiagnóstico en América Latina y el Caribe”, específicamente en el Capítulo 3.A – Radiología Dental: Radiología Intraoral, aplicando la estructura metodológica definida para cada ensayo técnico.",
  "El control de calidad se ejecutó mediante procedimiento técnico no invasivo, desarrollado bajo condiciones normales de operación del equipo y sin intervención física sobre sus componentes internos, con el fin de verificar que los parámetros físicos y operacionales se mantengan dentro de los criterios de aceptación establecidos.",
  "Las pruebas comprendieron la evaluación de condiciones ambientales, inspección visual, sistema de colimación y distancia mínima foco-piel, exactitud y repetibilidad del tiempo de exposición, exactitud y repetibilidad de la tensión del tubo de rayos X, capa hemirreductora (CHR), kerma en aire incidente y rendimiento del tubo, conforme a lo indicado en el protocolo técnico de referencia. Con base en los resultados obtenidos, se emite el correspondiente concepto técnico respecto al cumplimiento del equipo frente a los estándares de protección radiológica aplicables.",
  "El presente informe tendrá una vigencia máxima de dos (2) años contados a partir de la fecha de su emisión, siempre que no se presenten modificaciones técnicas, estructurales u operativas que alteren las condiciones evaluadas.",
];

/** Hook `plantillaBase` de PERIAPICAL: textos v0 del catálogo 3.A.1–3.A.9, sin variantes. */
export function plantillaBase(): PlantillaBase {
  return {
    codigo: CODIGO_PLANTILLA_PERI,
    tituloInforme: TITULO_INFORME_PERI,
    introduccion: PARRAFOS_INTRODUCCION_PERI.join("\n\n"),
    pruebas: CATALOGO_SECCIONES_PERI.map((c) => ({
      codigo: c.codigo,
      nombre: c.nombre,
      textos: soloTextos(c as unknown as Record<string, unknown>),
    })),
    textoPorDefecto: {},
  };
}
