import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { prepararSiembra, pushSingle } from "@/lib/supabase/sync-engine";
import {
  CAMPO_SEMILLA,
  claveLogica,
  idPorClave,
  idSemilla,
  type TablaClaveLogica,
  type TablaSemilla,
} from "./semillas";

// ============================================================
//  Siembra de filas por defecto, compartida por los módulos de pruebas
//  (CONVENCIONAL y PERIAPICAL) y los pre-informes (#275, PR 3).
//
//  · `agregarFilas`: `add` una a una; un ConstraintError (índice único /
//    PK: la fila ya existe) es el resultado esperado "existente" y no toca
//    la fila previa. Cualquier otro error se registra y devuelve "error".
//  · `sembrarPorDefecto`: consulta antes al servidor (si hay conexión), no
//    siembra las claves que ya existen allí, y crea el resto con id fijo y
//    marcadas como semilla ("crear si no existe" al subir).
//  · `agregarPorClave`: filas que agrega el USUARIO (tomas extra, importación,
//    grupos DDI) en tablas con clave lógica (#275, PR 4): mismo id determinista
//    que las semillas pero SIN marca, suben con el upsert normal.
// ============================================================

export type ResultadoSiembra = "creada" | "existente" | "error";

function esConstraintError(e: unknown): boolean {
  return e instanceof Error && e.name === "ConstraintError";
}

/** Agrega filas una a una ignorando las que ya existen; empuja las creadas. */
export async function agregarFilas<T extends { id: string }>(
  tabla: string,
  filas: readonly T[],
  { etiqueta = "sembrar" }: { etiqueta?: string } = {}
): Promise<ResultadoSiembra[]> {
  const resultados: ResultadoSiembra[] = [];
  for (const fila of filas) {
    try {
      await db.table(tabla).add(fila);
    } catch (e) {
      // Tolerado: la fila (o su clave lógica) ya existe. No se sobrescribe.
      if (esConstraintError(e)) {
        resultados.push("existente");
        continue;
      }
      logger.error(etiqueta, `No se pudo sembrar ${tabla}#${fila.id.slice(0, 8)}`, e);
      resultados.push("error");
      continue;
    }
    void pushSingle(tabla, fila.id);
    resultados.push("creada");
  }
  return resultados;
}

/** Filas vivas del servidor ya guardadas en Dexie, o [] si no se pudo consultar. */
async function filasDelServidor(tabla: TablaSemilla, visitaId: string, etiqueta: string) {
  try {
    return await prepararSiembra(tabla, visitaId);
  } catch (e) {
    // `prepararSiembra` no lanza; esto cubre un motor de sync no disponible.
    logger.warn(etiqueta, `Consulta previa de ${tabla} no disponible; se siembra igual`, e);
    return [];
  }
}

/**
 * Siembra filas por defecto de una visita con ids deterministas. Las filas se
 * pasan sin `id` (lo calcula `idSemilla`) ni campos de sync.
 */
export async function sembrarPorDefecto<T extends { visita_id: string }>(
  tabla: TablaSemilla,
  filas: readonly T[],
  { etiqueta = "sembrar" }: { etiqueta?: string } = {}
): Promise<ResultadoSiembra[]> {
  if (filas.length === 0) return [];
  const datosFilas = filas as unknown as readonly Record<string, unknown>[];
  // La consulta previa y los ids (SHA-1 asíncrono) se calculan en paralelo:
  // la siembra no debe hacer esperar al módulo más de lo necesario.
  const [remotas, ids] = await Promise.all([
    filasDelServidor(tabla, filas[0].visita_id, etiqueta),
    Promise.all(datosFilas.map((d) => idSemilla(tabla, d))),
  ]);
  const clavesRemotas = new Set(remotas.map((r) => claveLogica(tabla, r)));

  const ahora = new Date().toISOString();
  const resultados: ResultadoSiembra[] = [];
  for (const [i, datos] of datosFilas.entries()) {
    if (clavesRemotas.has(claveLogica(tabla, datos))) {
      resultados.push("existente");
      continue;
    }
    const conId = {
      ...datos,
      id: ids[i],
      sync_status: "pending" as const,
      last_modified: ahora,
      [CAMPO_SEMILLA]: true,
    };
    const [res] = await agregarFilas(tabla, [conId], { etiqueta });
    resultados.push(res);
  }
  return resultados;
}

/**
 * Agrega filas del usuario en una tabla con clave lógica con id derivado de esa
 * clave (`idPorClave`): dos dispositivos que agregan la misma toma producen la
 * misma fila y el upsert por id la fusiona (sin 23505 en el servidor). No se
 * marcan como semilla: son datos del usuario. Las filas van sin `id` ni campos
 * de sync; una clave que ya existe localmente devuelve "existente".
 */
export async function agregarPorClave<T extends { visita_id: string }>(
  tabla: TablaClaveLogica,
  filas: readonly T[],
  { etiqueta = "agregar" }: { etiqueta?: string } = {}
): Promise<ResultadoSiembra[]> {
  if (filas.length === 0) return [];
  const datosFilas = filas as unknown as readonly Record<string, unknown>[];
  const ids = await Promise.all(datosFilas.map((d) => idPorClave(tabla, d)));
  const ahora = new Date().toISOString();
  const conId = datosFilas.map((datos, i) => ({
    ...datos,
    id: ids[i],
    sync_status: "pending" as const,
    last_modified: ahora,
  }));
  return agregarFilas(tabla, conId, { etiqueta });
}
