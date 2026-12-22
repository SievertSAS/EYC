/**
 * Tablas de pruebas compartidas entre tipos de equipo (spec `shared-test-tables`).
 *
 * Cada tipo de equipo es un módulo cerrado; lo que se comparte es por TIPO DE
 * PRUEBA, nunca por equipo. Los nombres `conv_*` son históricos (renombrarlos
 * es deuda). Cualquier otra `conv_*` es de CONVENCIONAL; las tablas propias de
 * otro equipo usan su prefijo (`peri_*`).
 *
 * Reglas (verificadas por `src/lib/supabase/tablas-compartidas.test.ts`):
 * 1. Una tabla compartida no gana columnas que solo tengan sentido en un equipo.
 * 2. Toda migración de datos sobre una compartida filtra por `tipo_equipo`.
 * 3. Las diferencias por equipo (umbrales, grupos, textos) son configuración de
 *    paquete en código, no columnas ni filas.
 */
export const TABLAS_COMPARTIDAS = [
  "conv_levantamiento_setup",
  "conv_mediciones",
  "conv_inspeccion_items",
  "conv_elementos_proteccion",
  "conv_raysafe_setup",
  "conv_raysafe_mediciones",
  "conv_informe_secciones",
  "conv_resultados_prueba",
  "conv_evidencias",
] as const;

export type TablaCompartida = (typeof TABLAS_COMPARTIDAS)[number];

export interface ExcepcionPermitida {
  /** Nombre del archivo de migración (>= 058). */
  archivo: string;
  regla: "ADD_COLUMN" | "DATOS_SIN_TIPO_EQUIPO";
  /** Por qué la excepción es neutral al tipo de equipo. Obligatorio, no vacío. */
  motivo: string;
}

/** Excepciones deliberadas a las reglas 1 y 2. */
export const PERMITIDAS: readonly ExcepcionPermitida[] = [
  {
    archivo: "062_no_ejecutada_condicionado.sql",
    regla: "ADD_COLUMN",
    motivo:
      "#267: motivo_no_ejecutada(_detalle) de conv_informe_secciones es el motivo de una prueba " +
      "'No se pudo ejecutar'; significa lo mismo para CONVENCIONAL y PERIAPICAL (mismo editor, " +
      "mismos textos en @/lib/equipos/no-ejecutada), no es propio de un equipo.",
  },
];
