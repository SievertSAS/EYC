// ============================================================
//  Textos del informe PERIAPICAL que no vienen del catálogo ni de la plantilla:
//  el Análisis predeterminado de cada prueba (que el físico puede reemplazar con
//  `observaciones`), el párrafo del Concepto y el texto de las acciones
//  correctivas. Funciones puras: se prueban sin generar un PDF.
//  Redacción según el Manual de redacción (pasado, sin diagnosticar la causa).
// ============================================================

import { formatCapturado } from "@/lib/decimal";
import type { Veredicto } from "@/lib/equipos/pruebas/tipos";
import type { DatosPeriapical } from "../datos-periapical";
import { textosNoEjecutada, type SeccionMotivoNoEjecutada } from "@/lib/equipos/no-ejecutada";

/** Acción de una no ejecutada sin motivo guardado (anterior a #267): texto de siempre. */
export const ACCION_NO_EJECUTADA =
  "Corregir la falla que impidió la ejecución de la prueba y reprogramar su realización en una visita posterior.";

const SIN_ACCIONES_PRUEBA = "No se requieren acciones correctivas.";

export function etiquetaConcepto(v: Veredicto): string {
  switch (v) {
    case "Conforme":
      return "FAVORABLE";
    case "No_conforme":
      return "NO FAVORABLE";
    case "No_aplica":
      return "NO APLICA";
    case "No_favorable_no_ejecutada":
      return "NO EJECUTADA";
    default:
      return "PENDIENTE";
  }
}

const cm = (n: number | undefined): string | undefined =>
  n == null || !Number.isFinite(n) ? undefined : `${formatCapturado(n)} cm`;

// ─── Análisis predeterminado ───

const ANALISIS_FIJO: Record<string, string> = {
  "3.A.1":
    "Las lecturas de tasa de dosis equivalente ambiental H*(10) obtenidas en los puntos de medición fueron utilizadas para estimar la dosis equivalente anual en cada una de las áreas evaluadas. La estimación se realizó considerando la carga de trabajo del equipo, el factor de uso del haz primario y el factor de ocupación de cada área, siguiendo la metodología descrita en el documento IAEA-TECDOC-1958: Protocolos de Control de Calidad para Radiodiagnóstico en América Latina y el Caribe. Los resultados se presentan en la Tabla 2.",
  "3.A.2":
    "La inspección visual realizada al equipo de radiografía intraoral y a las condiciones de operación de la instalación permitió verificar el estado físico de los componentes visibles del sistema de rayos X, la señalización de radioprotección y los elementos de seguridad presentes en la instalación, para determinar si son consistentes con los requerimientos para la operación segura del equipo evaluado.",
  "3.A.4":
    "La exactitud del tiempo de exposición se evaluó mediante la desviación máxima porcentual entre el tiempo nominal seleccionado y el tiempo medido más discrepante. La repetibilidad del sistema de temporización se evaluó mediante el coeficiente de variación (CV) calculado a partir de las mediciones repetidas para cada tiempo nominal. Los resultados del cálculo de exactitud y repetibilidad para los tiempos evaluados se presentan en la Tabla 8.",
  "3.A.5":
    "La exactitud de la tensión del tubo de rayos X se evaluó mediante la desviación máxima porcentual entre el valor nominal seleccionado y el valor medido más discrepante. La repetibilidad del sistema de generación de tensión se evaluó mediante el coeficiente de variación (CV) calculado a partir de las mediciones repetidas para cada valor nominal. Los resultados del cálculo de exactitud y repetibilidad para los valores evaluados se presentan en la Tabla 10.",
  "3.A.6":
    "La capa hemirreductora (CHR) representa el espesor equivalente de aluminio necesario para reducir a la mitad la intensidad del haz de rayos X y constituye un indicador de la calidad y filtración total del haz. El valor medido de CHR se comparó con el valor mínimo requerido para la tensión nominal seleccionada, de acuerdo con los criterios establecidos para equipos de radiografía intraoral. La comparación se presenta en la Tabla 12.",
  "3.A.7":
    "El kerma en aire incidente corresponde a la energía depositada por el haz de rayos X en el aire en el punto de entrada al paciente y constituye un indicador del nivel de dosis asociado a la técnica radiográfica utilizada. El valor medido promediado se comparó con el valor base de referencia institucional establecido para el seguimiento del desempeño del equipo y la optimización de la práctica radiológica. La evaluación se presenta en la Tabla 14.",
  "3.A.8":
    "Los valores de rendimiento del tubo de rayos X, repetibilidad y linealidad fueron calculados a partir de las mediciones de kerma en aire incidente y de la carga aplicada durante cada exposición, siguiendo el procedimiento descrito en el IAEA-TECDOC-1958. Los resultados obtenidos se presentan en la Tabla 16, donde se observa el comportamiento del rendimiento del tubo para los diferentes valores de exposición evaluados.",
};

function analisis3A3(d: DatosPeriapical): string {
  const c = d.tablas.colimacion;
  const dist = cm(c?.distancia_foco_piel_min_cm);
  const diam = cm(c?.diametro_campo_medido_cm);
  const medidos =
    dist && diam
      ? `La distancia foco-piel medida fue de ${dist} y el diámetro del campo medido fue de ${diam}`
      : dist
        ? `La distancia foco-piel medida fue de ${dist}`
        : diam
          ? `El diámetro del campo medido fue de ${diam}`
          : "No se registraron valores de distancia foco-piel ni de diámetro del campo";
  return `${medidos}. Los valores se compararon con los criterios de aceptación establecidos para el sistema de colimación del haz y la distancia mínima foco-piel (Tabla 6).`;
}

function analisis3A9(d: DatosPeriapical): string {
  switch (d.tablas.procesamiento?.resultado) {
    case "Visible":
      return "Se observa la imagen del objeto radiopaco sobre la película procesada.";
    case "No_visible":
      return "No se observa la imagen del objeto radiopaco sobre la película procesada.";
    default:
      return "La visibilidad del objeto radiopaco sobre la película procesada se evalúa para verificar la hermeticidad de la caja de revelado y las condiciones de iluminación durante el procesamiento manual.";
  }
}

/** Análisis automático de la prueba; el físico lo reemplaza con `observaciones`. */
export function analisisPredeterminado(codigo: string, d: DatosPeriapical): string {
  if (codigo === "3.A.3") return analisis3A3(d);
  if (codigo === "3.A.9") return analisis3A9(d);
  return (
    ANALISIS_FIJO[codigo] ??
    "Los resultados obtenidos se compararon con los criterios de aceptación establecidos para esta prueba."
  );
}

// ─── Concepto ───

const CONCEPTO_PARRAFO: Record<string, { ok: string; mal: string }> = {
  "3.A.1": {
    ok: "Las dosis equivalentes anuales estimadas en las áreas evaluadas se encuentran por debajo de los niveles de restricción de dosis establecidos, por lo que las condiciones radiológicas de la instalación se consideran aceptables para la operación del equipo evaluado.",
    mal: "La dosis equivalente anual estimada en una o más de las áreas evaluadas supera el nivel de restricción de dosis establecido para su tipo de área.",
  },
  "3.A.2": {
    ok: "La inspección visual evidenció que el estado físico del equipo, las condiciones de operación de la instalación y los elementos de protección radiológica cumplen con los criterios establecidos para la operación segura del equipo evaluado.",
    mal: "La inspección visual evidenció condiciones no conformes en el equipo, en las condiciones de operación de la instalación o en los elementos de protección radiológica.",
  },
  "3.A.3": {
    ok: "El equipo cumple con los criterios establecidos para el sistema de colimación del haz y la distancia mínima foco-piel.",
    mal: "El equipo no cumple con los criterios establecidos para el sistema de colimación del haz y/o la distancia mínima foco-piel.",
  },
  "3.A.4": {
    ok: "El tiempo de exposición cumple con los criterios de exactitud y repetibilidad establecidos.",
    mal: "El tiempo de exposición no cumple con los criterios de exactitud y/o repetibilidad establecidos.",
  },
  "3.A.5": {
    ok: "La tensión del tubo de rayos X cumple con los criterios de exactitud y repetibilidad establecidos.",
    mal: "La tensión del tubo de rayos X no cumple con los criterios de exactitud y/o repetibilidad establecidos.",
  },
  "3.A.6": {
    ok: "La capa hemirreductora medida cumple con el valor mínimo requerido para las tensiones evaluadas.",
    mal: "La capa hemirreductora medida no cumple con el valor mínimo requerido para una o más de las tensiones evaluadas.",
  },
  "3.A.7": {
    ok: "El kerma en aire incidente medido se encuentra dentro del rango de tolerancia respecto al valor base institucional.",
    mal: "El kerma en aire incidente medido se encuentra fuera del rango de tolerancia respecto al valor base institucional.",
  },
  "3.A.8": {
    ok: "El rendimiento del tubo, su repetibilidad y su linealidad cumplen con los criterios de aceptación establecidos.",
    mal: "El rendimiento del tubo, su repetibilidad y/o su linealidad no cumplen con los criterios de aceptación establecidos.",
  },
  "3.A.9": {
    ok: "No se observa la imagen del objeto radiopaco sobre la película procesada, por lo que la caja de revelado y el procesamiento cumplen con el criterio establecido.",
    mal: "Se observa la imagen del objeto radiopaco sobre la película procesada, por lo que la caja de revelado y el procesamiento no cumplen con el criterio establecido.",
  },
};

/** Leyenda de una no ejecutada sin motivo guardado (anterior a #267): texto de siempre. */
const PARRAFO_NO_EJECUTADA =
  "La prueba aplica al equipo evaluado, pero no pudo ejecutarse durante la visita debido a la falla de un componente. Se documenta como pendiente de repetición una vez subsanada la falla.";

/**
 * Leyenda y acción predeterminada de una prueba no ejecutada (#267): las del
 * motivo elegido; sin motivo, los textos de siempre (falla de un componente).
 */
export function textosPruebaNoEjecutada(motivo: SeccionMotivoNoEjecutada | undefined): {
  leyenda: string;
  accion: string;
} {
  return motivo?.motivo_no_ejecutada
    ? textosNoEjecutada(motivo)
    : { leyenda: PARRAFO_NO_EJECUTADA, accion: ACCION_NO_EJECUTADA };
}

/** Párrafo bajo el veredicto; `undefined` para pendiente y no aplica (solo la etiqueta). */
export function conceptoParrafo(
  codigo: string,
  efectivo: Veredicto,
  motivo?: SeccionMotivoNoEjecutada
): string | undefined {
  if (efectivo === "No_favorable_no_ejecutada") return textosPruebaNoEjecutada(motivo).leyenda;
  const t = CONCEPTO_PARRAFO[codigo];
  if (efectivo === "Conforme") return t?.ok ?? "La prueba cumple con los criterios establecidos.";
  if (efectivo === "No_conforme") {
    return t?.mal ?? "La prueba no cumple con los criterios establecidos.";
  }
  return undefined;
}

// ─── Acciones correctivas ───

/** Texto editado por el físico; si no, el del catálogo según el concepto (misma regla que CONVENCIONAL). */
export function textoAcciones(
  editado: string | null | undefined,
  cat: { accionesConforme?: string; accionesNoConforme?: string },
  efectivo: Veredicto,
  motivo?: SeccionMotivoNoEjecutada
): string {
  const guardado = editado?.trim();
  if (guardado) return guardado;
  if (efectivo === "No_favorable_no_ejecutada") return textosPruebaNoEjecutada(motivo).accion;
  if (efectivo === "No_conforme") return cat.accionesNoConforme || SIN_ACCIONES_PRUEBA;
  if (efectivo === "Conforme") return cat.accionesConforme || SIN_ACCIONES_PRUEBA;
  return SIN_ACCIONES_PRUEBA;
}
