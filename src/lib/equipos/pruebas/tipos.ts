// ============================================================
//  Tipos estructurales compartidos por los kinds de prueba.
//
//  Son interfaces estructurales (no `Conv*`): las filas de cualquier paquete
//  las satisfacen sin casts, y `pruebas/` no importa ningún paquete.
// ============================================================

export type Concepto = "Conforme" | "No_conforme" | "No_aplica" | "No_favorable_no_ejecutada";

/** Veredicto de un evaluador: `undefined` = pendiente (sin datos suficientes). */
export type Veredicto = Concepto | undefined;

/**
 * Concepto general guardado del informe (#267): CONDICIONADO = ningún No
 * conforme, pero al menos una prueba aplicable no se pudo ejecutar.
 */
export type ConceptoGeneral = "FAVORABLE" | "NO_FAVORABLE" | "CONDICIONADO";

/** Etiqueta del concepto general en el PDF; PENDIENTE solo en el pre-informe. */
export type EtiquetaConceptoGeneral = "FAVORABLE" | "NO FAVORABLE" | "CONDICIONADO" | "PENDIENTE";

/** Disparo del RaySafe (subconjunto estructural de `ConvRaysafeMedicion`). */
export interface DisparoRaysafe {
  tipo_medicion: string;
  grupo_numero?: number;
  toma_numero: number;
  kv_nominal?: number;
  ma_nominal?: number;
  tiempo_nominal_s?: number;
  mas_nominal?: number;
  kv_medido?: number;
  tiempo_medido_s?: number;
  dosis_medida_mgy?: number;
  chr_medido_mmal?: number;
}

/** Fila de sección del informe: lo mínimo para resolver su concepto efectivo. */
export interface SeccionConcepto {
  incluida: boolean;
  concepto?: Concepto | null;
  prueba_codigo: string;
}

/** Progreso de pruebas de un grupo: cuántas hay y cuántas siguen pendientes. */
export interface EstadoGrupo {
  total: number;
  pendientes: number;
}
