// ============================================================
//  Kind "tiempo": exactitud/repetibilidad del tiempo de exposición.
// ============================================================

import type { DisparoRaysafe } from "../tipos";
import { calcularExactitud, type ResultadoExactitudGrupo } from "./exactitud";
import type { ConfigExactitud } from "./exactitud";

export { veredictoGrupos } from "./exactitud";
export type { ConfigExactitud, ResultadoExactitudGrupo } from "./exactitud";

/**
 * Exactitud y repetibilidad del tiempo por grupo. `evaluaExactitud = false`
 * (la consola no muestra el tiempo nominal) deja la exactitud en `null` y la
 * repetibilidad decide sola. El tiempo medido es el valor evaluado; el
 * nominal, el programado.
 */
export function calcularExactitudTiempo(
  disparos: readonly DisparoRaysafe[],
  cfg: ConfigExactitud,
  evaluaExactitud = true
): ResultadoExactitudGrupo[] {
  return calcularExactitud(
    disparos,
    cfg,
    {
      nominal: (d) => d.tiempo_nominal_s,
      medido: (d) => d.tiempo_medido_s,
      nominalEsKv: false,
    },
    evaluaExactitud
  );
}
