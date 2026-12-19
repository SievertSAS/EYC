import type { Dexie, Table } from "dexie";

// ============================================================
//  Campos cambiados sin subir (#275, PR 5)
//
//  Cada fila pendiente puede llevar `campos_pendientes` (solo local, nunca
//  viaja al servidor — ver LOCAL_ONLY_FIELDS del sync-engine):
//    · lista de campos → la fila ya existía en el servidor y solo cambiaron
//      esos campos: el push manda un `update` con ellos (no pisa lo que otro
//      dispositivo cambió en los demás campos).
//    · "*" o ausente   → subida completa (upsert de la fila entera), el
//      comportamiento de siempre: filas creadas localmente, semillas y
//      cualquier escritura que no pase por `updateAndSync`.
//  Al quedar "synced" el registro se borra.
// ============================================================

export const CAMPO_PENDIENTES = "campos_pendientes";

/** Subida completa (upsert de la fila entera). */
export const TODOS_LOS_CAMPOS = "*";

export type CamposPendientes = string[] | typeof TODOS_LOS_CAMPOS;

type Fila = Record<string, unknown>;

/** Campos que nunca cuentan como "cambio del usuario". */
const CAMPOS_DE_SYNC = new Set(["sync_status", "last_modified", "creado_en", CAMPO_PENDIENTES]);

/** Nombres de campo de un patch que son datos del usuario (sin los de sync ni `excluir`). */
export function camposDeEdicion(patch: Fila, excluir: Iterable<string> = []): string[] {
  const fuera = new Set([...CAMPOS_DE_SYNC, ...excluir]);
  return Object.keys(patch).filter((k) => !fuera.has(k));
}

/**
 * Registro resultante de editar `campos` sobre la fila `actual`:
 *  - fila sincronizada → solo estos campos (ya existe en el servidor)
 *  - fila pendiente con lista → unión
 *  - fila pendiente sin lista o "*" (creada localmente / sin registro) → "*"
 */
export function unirCamposPendientes(actual: Fila, campos: string[]): CamposPendientes {
  if (actual.sync_status === "synced") return [...new Set(campos)];
  const previos = actual[CAMPO_PENDIENTES];
  if (Array.isArray(previos)) return [...new Set([...(previos as string[]), ...campos])];
  return TODOS_LOS_CAMPOS;
}

/** Lista de campos a subir con `update`, o undefined si va la fila entera. */
export function camposParaParche(fila: Fila): string[] | undefined {
  const campos = fila[CAMPO_PENDIENTES];
  return Array.isArray(campos) && campos.length > 0 ? (campos as string[]) : undefined;
}

/**
 * Marca transitoria de "escritura que fija `campos_pendientes` a propósito"
 * (`updateAndSync`, fusión del pull). El hook la quita: nunca queda guardada.
 */
export const MARCA_CAMPOS_EXPLICITOS = "_campos_explicitos";

/** Binarios y marcas que nunca viajan en un push (no cuentan como cambio). */
const NO_VIAJAN = new Set([
  MARCA_CAMPOS_EXPLICITOS,
  "semilla_local",
  "blob_local",
  "archivo_raysafe_blob",
]);

/** Igualdad por valor de datos de fila (primitivos, arrays y objetos planos). */
function mismoValor(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Campo de primer nivel de un keypath de Dexie (`a.b` → `a`). */
const raiz = (keypath: string) => keypath.split(".")[0];

/**
 * Política del hook `updating` de Dexie. Dexie 4 entrega en `mods` la
 * diferencia entre la fila guardada y la nueva (update, put o modify):
 *  - escritura con la marca → se respeta tal cual y se quita la marca
 *  - la fila queda "synced" → se borra el registro
 *  - una escritura cualquiera cambia, en una fila con lista, un campo que no
 *    está en la lista → "*": no se sabe qué cambió, sube la fila entera como
 *    siempre (escrituras que no pasan por `updateAndSync`).
 */
export function ajusteCamposPendientes(mods: Fila, actual: Fila): Fila | undefined {
  if (mods[MARCA_CAMPOS_EXPLICITOS] !== undefined) return { [MARCA_CAMPOS_EXPLICITOS]: undefined };
  const campos = CAMPO_PENDIENTES in mods ? mods[CAMPO_PENDIENTES] : actual[CAMPO_PENDIENTES];
  if (campos === undefined) return undefined;
  const estado = "sync_status" in mods ? mods.sync_status : actual.sync_status;
  if (estado === "synced") return { [CAMPO_PENDIENTES]: undefined };
  if (!Array.isArray(campos)) return undefined;
  const lista = new Set(campos as string[]);
  const fueraDeLista = Object.keys(mods).some((keypath) => {
    const k = raiz(keypath);
    if (CAMPOS_DE_SYNC.has(k) || NO_VIAJAN.has(k) || lista.has(k)) return false;
    // Dexie 4 reporta como "cambiados" arrays/objetos que solo se clonaron.
    return keypath !== k || !mismoValor(mods[keypath], actual[k]);
  });
  return fueraDeLista ? { [CAMPO_PENDIENTES]: TODOS_LOS_CAMPOS } : undefined;
}

/** Instala la política en toda tabla con índice `sync_status` (tablas sincronizadas). */
export function instalarRegistroCampos(db: Dexie): void {
  for (const tabla of db.tables) {
    if (!tabla.schema.idxByName.sync_status) continue;
    tabla.hook("updating", (mods, _key, actual) =>
      ajusteCamposPendientes(mods as Fila, actual as Fila)
    );
  }
}

/**
 * Hora actual, pero siempre distinta de la marca anterior: un push en vuelo
 * detecta una edición concurrente comparando `last_modified`, y dos
 * ediciones en el mismo milisegundo la ocultarían.
 */
export function marcaPosterior(anterior: unknown): string {
  const ahora = new Date().toISOString();
  if (typeof anterior !== "string" || ahora > anterior) return ahora;
  const siguiente = Date.parse(anterior) + 1;
  return Number.isNaN(siguiente) ? ahora : new Date(siguiente).toISOString();
}

/**
 * Edición local del usuario: aplica `cambios`, deja la fila pendiente y
 * registra sus campos (unión con los ya pendientes). Es la escritura de
 * `updateAndSync`, sin el push; la usan también los formularios que hacen su
 * propio `pushSingle`. `extra` se escribe sin registrarse (p. ej. quitar la
 * marca de semilla). Devuelve 0 si la fila no existe.
 */
export async function editarRegistrandoCampos(
  tabla: Table,
  id: string,
  cambios: Fila,
  opts: { excluir?: Iterable<string>; extra?: Fila } = {}
): Promise<number> {
  const campos = camposDeEdicion(cambios, opts.excluir);
  return tabla.db.transaction("rw", tabla, async () => {
    const actual = (await tabla.get(id)) as Fila | undefined;
    if (!actual) return 0;
    return tabla.update(id, {
      ...cambios,
      ...opts.extra,
      [CAMPO_PENDIENTES]: unirCamposPendientes(actual, campos),
      [MARCA_CAMPOS_EXPLICITOS]: true,
      sync_status: "pending",
      last_modified: marcaPosterior(actual.last_modified),
    });
  });
}
