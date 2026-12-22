// ============================================================
//  Exactitud + repetibilidad de un valor nominal (núcleo de `tiempo` y `kv`)
//
//  Umbrales y agrupación llegan por config; el kind no conoce el paquete ni
//  la prueba. Mismo orden de operaciones que las implementaciones originales
//  de CONVENCIONAL (los números se congelan con floats exactos).
// ============================================================

import type { DisparoRaysafe, Veredicto } from "../tipos";
import { agrupar, principales } from "./disparos";
import { desvNominal, desviacion, promedio } from "../estadistica";
import { menorOIgual } from "../comparar";

export interface ConfigExactitud {
  /** Grupos de disparos RaySafe a evaluar; `null` = todos. */
  grupos: ReadonlySet<number> | null;
  /** Agrupa por (kV nominal, tiempo nominal) en vez de solo por el valor nominal. */
  porKvYTiempo: boolean;
  maxDesvPct: number;
  maxCvPct: number;
}

export interface ResultadoExactitudGrupo {
  grupoNumero: number;
  /** kV nominal del grupo (si el grupo se define por kV). */
  kvNominal?: number;
  /** Valor nominal evaluado (tiempo en s o kV según el kind). */
  nominal: number;
  prom: number;
  desvPct: number;
  std: number;
  cvPct: number;
  /** Exactitud (desv <= límite); `null` = no se evalúa. */
  conformeExactitud: boolean | null;
  /** Repetibilidad (CV <= límite) — se evalúa siempre. */
  conformeRepetibilidad: boolean;
  conforme: boolean;
}

/** Veredicto de un conjunto de grupos: vacío = pendiente; alguno no conforme = No conforme. */
export function veredictoGrupos(rs: readonly { conforme: boolean }[]): Veredicto {
  if (rs.length === 0) return undefined;
  return rs.some((r) => !r.conforme) ? "No_conforme" : "Conforme";
}

export interface CampoExactitud {
  nominal: (d: DisparoRaysafe) => number | undefined;
  medido: (d: DisparoRaysafe) => number | undefined;
  /** El nominal del campo es el propio kV (el grupo siempre expone `kvNominal`). */
  nominalEsKv: boolean;
}

export function calcularExactitud(
  disparos: readonly DisparoRaysafe[],
  cfg: ConfigExactitud,
  campo: CampoExactitud,
  evaluaExactitud: boolean
): ResultadoExactitudGrupo[] {
  const porGrupo = agrupar(principales(disparos, cfg.grupos), (d) => {
    const nom = campo.nominal(d);
    if (nom == null || campo.medido(d) == null) return undefined;
    if (!cfg.porKvYTiempo) return [nom];
    if (d.kv_nominal == null || d.tiempo_nominal_s == null) return undefined;
    return [d.kv_nominal, d.tiempo_nominal_s];
  });
  return porGrupo.map(({ disparos: ms }) => {
    const nom = campo.nominal(ms[0])!;
    const medidos = ms.map((m) => campo.medido(m)!);
    const prom = promedio(medidos);
    const desvPct = desvNominal(medidos, nom);
    const std = desviacion(medidos);
    const cv = prom > 0 ? (std / prom) * 100 : 0;
    const conformeExactitud = evaluaExactitud ? menorOIgual(desvPct, cfg.maxDesvPct) : null;
    const conformeRepetibilidad = menorOIgual(cv, cfg.maxCvPct);
    return {
      grupoNumero: ms[0].grupo_numero!,
      kvNominal: campo.nominalEsKv || cfg.porKvYTiempo ? ms[0].kv_nominal : undefined,
      nominal: nom,
      prom,
      desvPct,
      std,
      cvPct: cv,
      conformeExactitud,
      conformeRepetibilidad,
      conforme: conformeRepetibilidad && (conformeExactitud ?? true),
    };
  });
}
