import { useEffect, useRef } from "react";
import { agregarFilas, type ResultadoSiembra } from "@/lib/supabase/siembra";

// ============================================================
//  Siembra idempotente de filas deterministas de los módulos PERIAPICAL.
//
//  Las filas únicas (id = visitaId / equipo_id) y los items de inspección
//  tienen índices únicos en Dexie: si dos montajes (StrictMode, dos
//  pestañas, efecto reinvocado) intentan sembrar la misma fila, el segundo
//  `add` falla con ConstraintError. Ese error —y solo ese— es el resultado
//  esperado ("existente"): la fila previa no se toca. Cualquier otro error
//  se registra con el logger y se devuelve "error".
//
//  Las filas POR DEFECTO (setup, tomas, ítems, secciones) se siembran con
//  `sembrarPorDefecto` (@/lib/supabase/siembra): id fijo + marca de semilla.
//  Estas dos funciones quedan para filas con datos del usuario (valor base,
//  tomas agregadas o importadas), que no son semillas.
// ============================================================

export type { ResultadoSiembra };

export type TablaFilaUnica =
  | "peri_colimacion"
  | "peri_procesamiento"
  | "peri_valores_base"
  | "conv_levantamiento_setup"
  | "conv_raysafe_setup";

/** Tablas multi-fila sembradas por defecto (items de inspección, tomas). */
export type TablaMultiFila =
  | TablaFilaUnica
  | "conv_inspeccion_items"
  | "conv_raysafe_mediciones"
  | "conv_informe_secciones";

const ETIQUETA = "peri:sembrar";

async function agregarUna(tabla: string, fila: { id: string }): Promise<ResultadoSiembra> {
  const [resultado] = await agregarFilas(tabla, [fila], { etiqueta: ETIQUETA });
  return resultado;
}

/** Siembra una fila determinista; si ya existe la deja intacta. */
export function sembrarFilaUnica<T extends { id: string }>(
  tabla: TablaFilaUnica,
  fila: T
): Promise<ResultadoSiembra> {
  return agregarUna(tabla, fila);
}

/** Siembra varias filas una a una (cada duplicado se ignora por separado). */
export async function agregarIgnorandoDuplicado<T extends { id: string }>(
  tabla: TablaMultiFila,
  filas: readonly T[]
): Promise<ResultadoSiembra[]> {
  const resultados: ResultadoSiembra[] = [];
  for (const fila of filas) resultados.push(await agregarUna(tabla, fila));
  return resultados;
}

/**
 * Guard síncrono (ref) para efectos de siembra: `fn` corre como máximo una
 * vez por `clave` (p. ej. visitaId) durante la vida del componente, aunque el
 * efecto se reinvoque antes de que el insert se refleje en la consulta viva.
 */
export function useSembrarUnaVez(clave: string, debe: boolean, fn: () => void): void {
  const hechoRef = useRef<string | null>(null);
  useEffect(() => {
    if (!debe || hechoRef.current === clave) return;
    hechoRef.current = clave;
    fn();
  }, [clave, debe, fn]);
}
