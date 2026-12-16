// ============================================================
//  Tablas dedicadas del equipo Periapical (Rayos X dental)
//  Solo las 3 tablas `peri_*` son propias. Las pruebas compartidas
//  (`TABLAS_COMPARTIDAS`) reutilizan las `conv_*` mediante alias de tipo,
//  según la spec `shared-test-tables`. Espejo de la migración 058.
// ============================================================

import type { SyncFields } from "@/lib/db/types";
import type {
  ConvLevantamientoSetup,
  ConvMedicionRadiometrica,
  ConvInspeccionItem,
  ConvElementoProteccion,
  ConvRaysafeSetup,
  ConvRaysafeMedicion,
  ConvInformeSeccion,
  ConvResultadoPrueba,
  ConvEvidencia,
} from "@/lib/equipos/convencional/db/types";

// ─── Alias de las tablas compartidas (sin redefinir columnas) ───

export type PeriLevantamientoSetup = ConvLevantamientoSetup;
export type PeriMedicionRadiometrica = ConvMedicionRadiometrica;
export type PeriInspeccionItem = ConvInspeccionItem;
export type PeriElementoProteccion = ConvElementoProteccion;
export type PeriRaysafeSetup = ConvRaysafeSetup;
export type PeriRaysafeMedicion = ConvRaysafeMedicion;
export type PeriInformeSeccion = ConvInformeSeccion;
export type PeriResultadoPrueba = ConvResultadoPrueba;
export type PeriEvidencia = ConvEvidencia;

// ─── Tablas propias ───

/** 3.A.9 — Resultado de la prueba de procesamiento (CHECK en 058) */
export type ResultadoProcesamiento = "Visible" | "No_visible" | "No_aplica";

/** 3.A.3 — Colimación — 1 registro por visita (`visita_id` único) */
export interface PeriColimacion extends Partial<SyncFields> {
  id?: string;
  visita_id: string;
  distancia_foco_piel_min_cm?: number;
  tecnica_kv?: number;
  tecnica_ma?: number;
  tecnica_tiempo_s?: number;
  tecnica_mas?: number;
  diametro_cono_interno_nominal_cm?: number;
  diametro_cono_externo_nominal_cm?: number;
  diametro_campo_medido_cm?: number;
  creado_en?: string;
}

/** 3.A.9 — Procesamiento — 1 registro por visita (`visita_id` único) */
export interface PeriProcesamiento extends Partial<SyncFields> {
  id?: string;
  visita_id: string;
  tecnica_kv?: number;
  tecnica_ma?: number;
  tecnica_tiempo_s?: number;
  tecnica_mas?: number;
  distancia_foco_pelicula_cm?: number;
  resultado?: ResultadoProcesamiento;
  creado_en?: string;
}

/** Valor base del equipo — 1 registro por equipo (`equipo_id` único) */
export interface PeriValoresBase extends Partial<SyncFields> {
  id?: string;
  equipo_id: string;
  kerma_base_mgy?: number;
  tecnica_kv?: number;
  tecnica_ma?: number;
  tecnica_tiempo_s?: number;
  tecnica_mas?: number;
  distancia_foco_sensor_cm?: number;
  visita_origen_id?: string;
  creado_en?: string;
}
