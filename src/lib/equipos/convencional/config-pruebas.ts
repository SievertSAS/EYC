// ============================================================
//  Configuración de las pruebas de CONVENCIONAL
//
//  Valores que parametrizan los kinds compartidos de `pruebas/`. Antes vivían
//  como constantes y números sueltos en `evaluacion.ts` (que las reexporta con
//  la misma identidad de objeto). Los umbrales viven aquí, no en los
//  evaluadores: cambiar uno es editar una línea.
// ============================================================

import type { ConfigLevantamiento } from "../pruebas/levantamiento";
import { escalonInferior, type ConfigChr } from "../pruebas/raysafe/chr";
import type { ConfigExactitud } from "../pruebas/raysafe/exactitud";

/** CHR mínima (mm Al) por kV — tabla de referencia TECDOC (fuente única). */
export const CHR_MIN: Record<number, number> = {
  60: 1.8,
  70: 2.1,
  80: 2.3,
  90: 2.5,
  100: 2.7,
  110: 3.0,
  120: 3.2,
  130: 3.5,
};

/**
 * CHR mínima aplicable a un kV nominal de campo (ej. 81, 99), que rara vez
 * calza exacto con un escalón de la tabla. Toma el escalón más alto que no
 * supere el kV dado (igual que el VLOOKUP aproximado de la plantilla de
 * referencia); undefined si el kV está por debajo del escalón más bajo.
 */
export const chrMinimaParaKv: (kv: number) => number | undefined = escalonInferior(CHR_MIN);

/**
 * Grupos 1, 2, 6: los tres tiempos/kV/CHR nominales distintos que alimentan
 * las pruebas 2.4, 2.5 y 2.6 (ver protocolo TECDOC). Fuente única — antes
 * `evaluar26` no filtraba por grupo mientras `render26` sí, lo que podía
 * divergir si algún día se capturara CHR en otro grupo.
 */
export const GRUPOS_TIEMPO_KV_CHR = new Set([1, 2, 6]);

/**
 * Grupos de disparos principales que alimentan la 2.7 (ver protocolo TECDOC):
 * variación de mAs a ~80kV para linealidad; el grupo 3 además sirve de
 * repetibilidad (3 tomas en idénticas condiciones).
 */
export const GRUPOS_LINEALIDAD_27 = new Set([2, 3, 4, 5]);

/** Rendimiento (2.7): grupos y límites de repetibilidad (CV) y linealidad. */
export interface ConfigRendimientoConv {
  gruposRepetibilidad: ReadonlySet<number>;
  gruposLinealidad: ReadonlySet<number>;
  maxCvPct: number;
  maxLinPct: number;
}

export interface ConfigConv {
  levantamiento: ConfigLevantamiento;
  tiempo: ConfigExactitud;
  kv: ConfigExactitud;
  chr: ConfigChr;
  rendimiento: ConfigRendimientoConv;
}

export const CONFIG_CONV: ConfigConv = {
  levantamiento: {
    limiteControlada: 5, // área controlada <= 5 mSv/año
    limiteSupervisada: 0.5, // área supervisada <= 0,5 mSv/año
    wEstandar: 160, // carga de trabajo estándar (mA·min/sem), piso del cálculo (TECDOC-1958)
    semanasDefecto: 50,
  },
  tiempo: {
    grupos: GRUPOS_TIEMPO_KV_CHR,
    porKvYTiempo: false, // agrupa solo por tiempo nominal
    maxDesvPct: 10, // 2.4 exactitud <= 10 %
    maxCvPct: 10, // 2.4 repetibilidad CV <= 10 %
  },
  kv: {
    grupos: GRUPOS_TIEMPO_KV_CHR,
    porKvYTiempo: false, // agrupa solo por kV nominal
    maxDesvPct: 10, // 2.5 exactitud <= 10 %
    maxCvPct: 5, // 2.5 repetibilidad CV <= 5 %
  },
  chr: {
    grupos: GRUPOS_TIEMPO_KV_CHR,
    chrMinima: chrMinimaParaKv,
  },
  rendimiento: {
    gruposRepetibilidad: new Set([3]),
    gruposLinealidad: GRUPOS_LINEALIDAD_27,
    maxCvPct: 5, // 2.7 repetibilidad CV <= 5 %
    maxLinPct: 10, // 2.7 linealidad <= 10 %
  },
};
