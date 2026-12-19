import { uuidV5 } from "@/lib/uuid";

// ============================================================
//  Filas sembradas por defecto (#275, PR 3)
//
//  Al abrir un módulo de pruebas se crean filas "por defecto" (setup, tomas,
//  ítems de inspección, secciones del pre-informe). Para que dos dispositivos
//  que siembran la misma visita produzcan las MISMAS filas:
//    · una fila por visita  → id = visita_id
//    · varias filas         → id = UUID v5 de `${tabla}|${visita_id}|${clave}`
//  La clave lógica es la misma que el índice único de Dexie de cada tabla.
//
//  Mientras el usuario no la edita, la fila queda marcada localmente con
//  `semilla_local: true` (nunca viaja al servidor, ver LOCAL_ONLY_FIELDS):
//  sube como "crear si no existe" y jamás pisa datos del servidor.
// ============================================================

/** Campo local (solo Dexie) que marca una fila sembrada que nadie editó. */
export const CAMPO_SEMILLA = "semilla_local";

export interface ConfigSemilla {
  /** Columna que agrupa las filas sembradas (la visita). */
  alcance: "visita_id";
  /** Columnas de la clave lógica además del alcance; vacía = una fila por visita. */
  clave: readonly string[];
}

export const TABLAS_SEMILLA = {
  // Una fila por visita (servidor con UNIQUE(visita_id); Dexie &visita_id)
  conv_levantamiento_setup: { alcance: "visita_id", clave: [] },
  conv_raysafe_setup: { alcance: "visita_id", clave: [] },
  conv_cae_setup: { alcance: "visita_id", clave: [] },
  conv_colimacion: { alcance: "visita_id", clave: [] },
  conv_resolucion: { alcance: "visita_id", clave: [] },
  conv_bajo_contraste: { alcance: "visita_id", clave: [] },
  conv_mtf: { alcance: "visita_id", clave: [] },
  peri_colimacion: { alcance: "visita_id", clave: [] },
  peri_procesamiento: { alcance: "visita_id", clave: [] },
  // Varias filas por visita (Dexie &[visita_id+...]; servidor: únicos parciales
  // `WHERE deleted_at IS NULL` de la migración 060, PR 4)
  conv_inspeccion_items: { alcance: "visita_id", clave: ["seccion", "item_numero"] },
  conv_raysafe_mediciones: { alcance: "visita_id", clave: ["toma_numero"] },
  conv_cae_mediciones: { alcance: "visita_id", clave: ["toma_numero"] },
  conv_ddi_mediciones: { alcance: "visita_id", clave: ["grupo", "toma_numero"] },
  conv_informe_secciones: { alcance: "visita_id", clave: ["prueba_codigo"] },
} as const satisfies Record<string, ConfigSemilla>;

export type TablaSemilla = keyof typeof TABLAS_SEMILLA;

export function configSemilla(tabla: string): ConfigSemilla | undefined {
  return (TABLAS_SEMILLA as Record<string, ConfigSemilla>)[tabla];
}

/** ¿La tabla guarda una sola fila por visita? */
export function esFilaUnica(tabla: string): boolean {
  return configSemilla(tabla)?.clave.length === 0;
}

/** ¿La fila local es una semilla que nadie editó todavía? */
export function esSemilla(fila: Record<string, unknown> | undefined | null): boolean {
  return fila?.[CAMPO_SEMILLA] === true;
}

/** Clave lógica textual de una fila (`visita|c1|c2`), o undefined si la tabla no tiene config. */
export function claveLogica(tabla: string, fila: Record<string, unknown>): string | undefined {
  const cfg = configSemilla(tabla);
  if (!cfg) return undefined;
  return [fila[cfg.alcance], ...cfg.clave.map((c) => fila[c])].map(String).join("|");
}

/** Id determinista de una fila sembrada: visita_id (fila única) o UUID v5 de la clave. */
export async function idSemilla(
  tabla: TablaSemilla,
  fila: Record<string, unknown>
): Promise<string> {
  const cfg: ConfigSemilla = TABLAS_SEMILLA[tabla];
  const visitaId = fila[cfg.alcance];
  if (typeof visitaId !== "string" || !visitaId) {
    throw new Error(`idSemilla: ${tabla} sin ${cfg.alcance}`);
  }
  if (cfg.clave.length === 0) return visitaId;
  return uuidV5(`${tabla}|${claveLogica(tabla, fila)}`);
}

/** Tablas de varias filas por visita con clave lógica única (Dexie y servidor, 060). */
export type TablaClaveLogica =
  | "conv_inspeccion_items"
  | "conv_raysafe_mediciones"
  | "conv_cae_mediciones"
  | "conv_ddi_mediciones"
  | "conv_informe_secciones";

/**
 * Id determinista de CUALQUIER fila de una tabla con clave lógica (#275, PR 4),
 * sembrada o agregada por el usuario: UUID v5 de `${tabla}|${visita}|${clave}`.
 * Dos dispositivos que crean la misma toma/ítem/sección producen la MISMA fila,
 * así el upsert por id la fusiona en vez de chocar con el único del servidor.
 */
export function idPorClave(
  tabla: TablaClaveLogica,
  fila: Record<string, unknown>
): Promise<string> {
  return idSemilla(tabla, fila);
}

/** Nombres legibles de las columnas de clave lógica (para mensajes al técnico). */
const ETIQUETAS_CLAVE: Record<string, string> = {
  toma_numero: "toma",
  grupo: "grupo",
  seccion: "sección",
  item_numero: "ítem",
  prueba_codigo: "prueba",
};

/** Clave lógica legible de una fila (`grupo 2, toma 4`), o undefined si la tabla no tiene una. */
export function describirClave(tabla: string, fila: Record<string, unknown>): string | undefined {
  const cfg = configSemilla(tabla);
  if (!cfg || cfg.clave.length === 0) return undefined;
  return cfg.clave.map((c) => `${ETIQUETAS_CLAVE[c] ?? c} ${String(fila[c])}`).join(", ");
}
