import { principales } from "../pruebas/raysafe/disparos";
import type { RaysafeRow } from "../pruebas/raysafe/parser";
import { CONFIG_PERI } from "./config-pruebas";
import type { PeriRaysafeMedicion, PeriRaysafeSetup, PeriValoresBase } from "./db/types";

// ============================================================
//  Helpers puros de la captura RaySafe de PERIAPICAL (3.A.4–3.A.8).
//  Sin Dexie ni React: numeración de tomas, filas de una importación y la
//  técnica de la línea base de kerma.
// ============================================================

/** Técnica nominal que comparten los disparos de una serie. */
export interface NominalBloque {
  kv_nominal?: number;
  ma_nominal?: number;
  tiempo_nominal_s?: number;
  mas_nominal?: number;
}

/** Fila lista para completar con id/visita/sync y sembrar en Dexie. */
export type FilaImportada = NominalBloque &
  Pick<
    PeriRaysafeMedicion,
    | "tipo_medicion"
    | "grupo_numero"
    | "toma_numero"
    | "kv_medido"
    | "dosis_medida_mgy"
    | "tiempo_medido_s"
    | "chr_medido_mmal"
  >;

/**
 * Próxima `toma_numero` de la visita: máximo + 1 sobre TODAS sus filas,
 * soft-deleted incluidas. Dexie impone `&[visita_id+toma_numero]` y las filas
 * borradas siguen en la tabla, así que también ocupan su número.
 */
export function siguienteToma(filas: readonly { toma_numero: number }[]): number {
  return filas.reduce((max, f) => Math.max(max, f.toma_numero), 0) + 1;
}

/**
 * Filas de una importación RaySafe para el bloque `grupo`: numeradas
 * `base+1…base+n` (`base` = mayor toma de la visita), tipo "principal", con
 * los valores medidos del archivo y la técnica nominal del bloque.
 */
export function filasImportadas(
  rows: readonly RaysafeRow[],
  base: number,
  grupo: number,
  nominal: NominalBloque = {}
): FilaImportada[] {
  return rows.map((r, i) => ({
    tipo_medicion: "principal",
    grupo_numero: grupo,
    toma_numero: base + i + 1,
    ...nominal,
    kv_medido: r.kv ?? undefined,
    dosis_medida_mgy: r.dosis_mgy ?? undefined,
    tiempo_medido_s: r.tiempo_s ?? undefined,
    chr_medido_mmal: r.chr_mmal ?? undefined,
  }));
}

type TecnicaLineaBase = Pick<
  PeriValoresBase,
  "tecnica_kv" | "tecnica_ma" | "tecnica_tiempo_s" | "tecnica_mas" | "distancia_foco_sensor_cm"
>;

const IGUALES = (a: number, b: number) =>
  Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Valor común si todos los presentes coinciden y ninguno falta; si no, `undefined`. */
function comun(valores: readonly (number | undefined)[]): number | undefined {
  if (valores.length === 0 || valores.some((v) => v == null)) return undefined;
  const primero = valores[0]!;
  return valores.every((v) => IGUALES(v!, primero)) ? primero : undefined;
}

/**
 * Técnica con la que se mide la línea base de kerma: kVp, mAs medio y
 * distancia del bloque del molar superior (`bloqueKerma`) al kVp clínico.
 * mA y tiempo se informan solo si todos esos disparos coinciden.
 * El kVp clínico se resuelve igual que en `calcularKermaBasePeri`.
 */
export function tecnicaLineaBase(datos: {
  raysafeMediciones: readonly PeriRaysafeMedicion[];
  raysafeSetup?: PeriRaysafeSetup;
}): TecnicaLineaBase {
  const bloque = CONFIG_PERI.rendimiento.bloqueKerma;
  const distancia = datos.raysafeSetup?.distancia_foco_sensor_cm;
  const delBloque = principales(datos.raysafeMediciones, new Set([bloque]));
  const kv = delBloque.find((m) => m.kv_nominal != null)?.kv_nominal;
  if (kv === undefined) return distancia == null ? {} : { distancia_foco_sensor_cm: distancia };

  const shots = delBloque.filter((m) => m.kv_nominal === kv);
  const mas = shots
    .map((m) =>
      m.mas_nominal != null
        ? m.mas_nominal
        : m.ma_nominal != null && m.tiempo_nominal_s != null
          ? m.ma_nominal * m.tiempo_nominal_s
          : undefined
    )
    .filter((v): v is number => v != null);

  const tecnica: TecnicaLineaBase = { tecnica_kv: kv };
  if (mas.length > 0) tecnica.tecnica_mas = mas.reduce((a, b) => a + b, 0) / mas.length;
  const ma = comun(shots.map((m) => m.ma_nominal));
  if (ma !== undefined) tecnica.tecnica_ma = ma;
  const tiempo = comun(shots.map((m) => m.tiempo_nominal_s));
  if (tiempo !== undefined) tecnica.tecnica_tiempo_s = tiempo;
  if (distancia != null) tecnica.distancia_foco_sensor_cm = distancia;
  return tecnica;
}
