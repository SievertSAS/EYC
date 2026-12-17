// ============================================================
//  Kind "kv": exactitud/repetibilidad de la tensión del tubo.
// ============================================================

import type { DisparoRaysafe } from "../tipos";
import { calcularExactitud, type ConfigExactitud, type ResultadoExactitudGrupo } from "./exactitud";

/** Exactitud y repetibilidad del kV por grupo (la exactitud siempre se evalúa). */
export function calcularExactitudKv(
  disparos: readonly DisparoRaysafe[],
  cfg: ConfigExactitud
): ResultadoExactitudGrupo[] {
  return calcularExactitud(
    disparos,
    cfg,
    {
      nominal: (d) => d.kv_nominal,
      medido: (d) => d.kv_medido,
      nominalEsKv: true,
    },
    true
  );
}
