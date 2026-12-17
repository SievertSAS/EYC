// ============================================================
//  Disparos del RaySafe (kind compartido)
//
//  Selección y agrupación de disparos, sin saber de qué prueba se trata: el
//  paquete decide los grupos y la clave por config. Puro (sin Dexie/React).
// ============================================================

import type { DisparoRaysafe } from "../tipos";

/**
 * Disparos de tipo "principal" que pertenecen a alguno de los `grupos`.
 * `grupos = null` -> todos los principales. Un disparo sin grupo solo entra
 * cuando no se restringe por grupos.
 */
export function principales(
  disparos: readonly DisparoRaysafe[],
  grupos: ReadonlySet<number> | null
): DisparoRaysafe[] {
  return disparos.filter(
    (d) => d.tipo_medicion === "principal" && (grupos === null || grupos.has(d.grupo_numero ?? -1))
  );
}

function compararClaves(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

/**
 * Agrupa disparos por una clave numérica compuesta. Los disparos cuya clave
 * es `undefined` se omiten. Los grupos salen ordenados lexicográficamente por
 * clave; dentro de cada grupo se conserva el orden de inserción.
 */
export function agrupar(
  disparos: readonly DisparoRaysafe[],
  clave: (d: DisparoRaysafe) => number[] | undefined
): { clave: number[]; disparos: DisparoRaysafe[] }[] {
  const grupos = new Map<string, { clave: number[]; disparos: DisparoRaysafe[] }>();
  for (const d of disparos) {
    const k = clave(d);
    if (k === undefined) continue;
    const id = k.join(",");
    let g = grupos.get(id);
    if (!g) {
      g = { clave: k, disparos: [] };
      grupos.set(id, g);
    }
    g.disparos.push(d);
  }
  return [...grupos.values()].sort((a, b) => compararClaves(a.clave, b.clave));
}
