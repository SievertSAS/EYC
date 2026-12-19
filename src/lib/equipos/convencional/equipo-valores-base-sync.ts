// ============================================================
//  Glue de Dexie/sync para `conv_equipo_valores_base` (#110)
//
//  Wrapper fino sobre `db.conv_equipo_valores_base` + el motor de sync,
//  usado por los módulos de captura (grupo-b/c/d/e) para persistir un
//  valor base a nivel de equipo. La decisión de QUÉ campos escribir o
//  precargar vive en `valores-base-equipo.ts` (funciones puras).
// ============================================================

import { logger } from "@/lib/logger";
import { db } from "@/lib/db";
import { pushSingle, updateAndSync } from "@/lib/supabase/sync-engine";
import type { ConvEquipoValoresBase } from "./db/types";

/** Trae el registro de valores base del equipo, o `null` si no existe/no aplica. */
export async function obtenerValoresBaseEquipo(
  equipoId: string | null | undefined
): Promise<ConvEquipoValoresBase | null> {
  if (!equipoId) return null;
  const row = await db.conv_equipo_valores_base.where("equipo_id").equals(equipoId).first();
  return row ?? null;
}

/**
 * Upsert de `campos` en `conv_equipo_valores_base` para `equipoId`. No-op si
 * falta el equipo o no hay campos que escribir (mismo criterio de
 * `extraerValoresBaseParaEquipo`/`mapearBase29AEquipo`, que devuelven `null`
 * cuando no aplica).
 */
export async function upsertValoresBaseEquipo(
  equipoId: string | null | undefined,
  campos: Partial<ConvEquipoValoresBase> | null
): Promise<void> {
  if (!equipoId || !campos || Object.keys(campos).length === 0) return;
  const existente = await db.conv_equipo_valores_base.where("equipo_id").equals(equipoId).first();
  if (existente?.id) {
    await updateAndSync("conv_equipo_valores_base", existente.id, campos);
    return;
  }
  // Id fijo = equipo_id (una fila por equipo, como `peri_valores_base`): dos
  // dispositivos que crean el valor base del mismo equipo escriben la misma fila (#275).
  const now = new Date().toISOString();
  try {
    await db.conv_equipo_valores_base.add({
      id: equipoId,
      equipo_id: equipoId,
      ...campos,
      creado_en: now,
      sync_status: "pending" as const,
      last_modified: now,
    });
  } catch (e) {
    // &equipo_id / PK: otra pestaña o efecto la creó entre la lectura y el add.
    if (!(e instanceof Error && e.name === "ConstraintError")) throw e;
    logger.warn(
      "valores-base",
      `conv_equipo_valores_base de ${equipoId.slice(0, 8)} ya existía`,
      e
    );
    const previa = await db.conv_equipo_valores_base.where("equipo_id").equals(equipoId).first();
    if (previa?.id) await updateAndSync("conv_equipo_valores_base", previa.id, campos);
    return;
  }
  pushSingle("conv_equipo_valores_base", equipoId);
}
