// ============================================================
//  Formas compartidas del catálogo de secciones y del manual de pruebas.
//  Viven en el núcleo para que el hook `catalogoSecciones` y los paquetes
//  (PERIAPICAL) no importen tipos de CONVENCIONAL. Los archivos de
//  CONVENCIONAL las re-exportan (misma forma).
// ============================================================

export interface SeccionInfoCatalogo {
  codigo: string;
  nombre: string;
  grupo: string;
  orden: number;
  /** Texto del objetivo para el PDF */
  objetivo: string;
  /** Texto de instrumentación para el PDF */
  instrumentacion: string;
  /** Texto de metodología para el PDF */
  metodologia: string;
  /**
   * Motivo predeterminado que reemplaza a la metodología en el PDF cuando la
   * prueba se marca como "No aplica". El físico puede editarlo desde el
   * pre-informe (`metodologia_no_aplica` de la sección).
   */
  metodologiaNoAplica: string;
  /** Texto del criterio de aceptación para el PDF */
  criterio: string;
  /**
   * Texto por defecto del análisis, solo para la 2.2 (inspección visual), cuyo
   * Análisis es un texto fijo. En las demás pruebas el predeterminado se arma
   * con los datos medidos (`textoAnalisisPredeterminado` en el PDF). En ambos
   * casos el físico puede editarlo desde el pre-informe.
   */
  analisis?: string;
  /**
   * Párrafo inicial de "Descripción de la instalación y blindajes" (solo 2.2,
   * subsección .4). Texto de plantilla: el portátil tiene el suyo (#187).
   */
  descripcionInstalacion?: string;
  /**
   * Explicación en lenguaje llano de cómo `evaluacion.ts` decide el concepto:
   * qué datos toma, qué cálculo hace y qué regla exacta determina el estado.
   * Se muestra en el editor del pre-informe (solo visual, no afecta el veredicto).
   */
  comoSeEvalua?: { datos: string; calculo: string; criterio: string };
  /** Acciones correctivas predeterminadas cuando el concepto es Conforme/Favorable (editable) */
  accionesConforme?: string;
  /** Acciones correctivas predeterminadas cuando el concepto es No conforme/No favorable (editable) */
  accionesNoConforme?: string;
}

export interface ManualPrueba {
  codigo: string;
  nombre: string;
  grupo: string;
  objetivo: string;
  instrumentacion: string[];
  pasos: string[];
  criterios: { descripcion: string; limite: string }[];
  tips: string[];
  alertas: string[];
}
