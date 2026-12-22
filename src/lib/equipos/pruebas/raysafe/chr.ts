// ============================================================
//  Kind "chr": capa hemirreductora (CHR) promedio vs. mínimo por kV.
// ============================================================

import { mayorOIgual } from "../comparar";
import { promedio } from "../estadistica";
import type { DisparoRaysafe, Veredicto } from "../tipos";
import { agrupar, principales } from "./disparos";

export interface ConfigChr {
  /** Grupos de disparos RaySafe a evaluar; `null` = todos. */
  grupos: ReadonlySet<number> | null;
  /** CHR mínima (mm Al) para un kV nominal; `undefined` = sin referencia. */
  chrMinima(kv: number): number | undefined;
}

export interface ResultadoChrGrupo {
  grupoNumero: number;
  kvNominal: number;
  chrProm: number;
  chrMin: number | undefined;
  conforme: boolean;
}

/** CHR promedio por kV nominal contra el mínimo de referencia de la config. */
export function calcularChr(
  disparos: readonly DisparoRaysafe[],
  cfg: ConfigChr
): ResultadoChrGrupo[] {
  const grupos = agrupar(principales(disparos, cfg.grupos), (d) =>
    d.kv_nominal == null || d.chr_medido_mmal == null ? undefined : [d.kv_nominal]
  );
  return grupos.map(({ clave: [kv], disparos: ms }) => {
    const chrProm = promedio(ms.map((m) => m.chr_medido_mmal!));
    const chrMin = cfg.chrMinima(kv);
    return {
      grupoNumero: ms[0].grupo_numero!,
      kvNominal: kv,
      chrProm,
      chrMin,
      conforme: chrMin != null && mayorOIgual(chrProm, chrMin),
    };
  });
}

/**
 * Veredicto: un grupo sin mínimo de referencia (kV fuera de rango) no cuenta,
 * ni a favor ni en contra; si ninguno es evaluable queda pendiente.
 */
export function veredictoChr(rs: readonly { chrMin?: number; conforme: boolean }[]): Veredicto {
  const evaluables = rs.filter((r) => r.chrMin != null);
  if (evaluables.length === 0) return undefined;
  return evaluables.some((r) => !r.conforme) ? "No_conforme" : "Conforme";
}

/**
 * Función de escalón inferior sobre una tabla kV -> valor: toma el escalón más
 * alto que no supere el kV dado (VLOOKUP aproximado); `undefined` si el kV
 * está por debajo del escalón más bajo. Lee la tabla en cada llamada.
 */
export function escalonInferior(tabla: Record<number, number>): (kv: number) => number | undefined {
  return (kv) => {
    const escalones = Object.keys(tabla)
      .map(Number)
      .sort((a, b) => a - b);
    let resultado: number | undefined;
    for (const escalon of escalones) {
      if (escalon > kv) break;
      resultado = tabla[escalon];
    }
    return resultado;
  };
}
