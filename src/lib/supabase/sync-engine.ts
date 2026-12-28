import { db } from "@/lib/db";
import { createClient } from "./client";
import { evidenciaPath, subirEvidencia } from "./storage";
import type { RegistroConImagen } from "./storage";
import type { SyncStatus } from "@/lib/db/types";
import { logger } from "@/lib/logger";
import type { EntityTable } from "dexie";
import { isDue, recordFailure, recordSuccess } from "./sync-retry";
import { withSyncLock } from "./sync-lock";
import {
  ERROR_SERVIDOR_VISITA_CERRADA,
  MENSAJE_VISITA_CERRADA,
  TABLAS_DATOS_VISITA,
  estadoCerrado,
} from "./visita-cerrada";
import {
  CAMPO_SEMILLA,
  claveLogica,
  configSemilla,
  describirClave,
  esFilaUnica,
  esSemilla,
} from "./semillas";
import {
  CAMPO_PENDIENTES,
  MARCA_CAMPOS_EXPLICITOS,
  camposParaParche,
  editarRegistrandoCampos,
} from "@/lib/db/campos-pendientes";

type SyncableRecord = { id?: string; sync_status?: SyncStatus; [key: string]: unknown };

/**
 * Accede a una tabla de Dexie por nombre dinámico con tipo seguro.
 * Retorna undefined si la tabla no existe en el schema.
 */
function getDexieTable(name: string): EntityTable<SyncableRecord, "id"> | undefined {
  const record = db as unknown as Record<string, unknown>;
  if (name in record && typeof record[name] === "object") {
    return record[name] as EntityTable<SyncableRecord, "id">;
  }
  return undefined;
}

// ============================================================
//  Motor de sincronización Dexie ↔ Supabase
//
//  Estrategia: "Local-first con UPSERT por UUID"
//  1. PUSH: registros locales con sync_status="pending" → Supabase (upsert por id)
//  2. PULL: datos de Supabase → actualizar IndexedDB local
//
//  El ID local ES el ID remoto (UUID generado en el cliente).
//  No hay campo _remote_id — se eliminó la necesidad de mapeo.
// ============================================================

export interface SyncResult {
  pushed: number;
  pulled: number;
  errors: SyncError[];
  timestamp: string;
}

export interface SyncError {
  table: string;
  recordId: string;
  /** Mensaje legible para mostrar al técnico */
  error: string;
  /** Detalle técnico del error de Supabase (code, hint, etc.) */
  detail?: string;
  action: "push" | "pull";
}

/** Nombres legibles para las tablas en mensajes al usuario */
const TABLE_LABELS: Record<string, string> = {
  clientes: "Clientes",
  contactos: "Contactos",
  sedes: "Sedes",
  departamentos: "Departamentos",
  municipios: "Municipios",
  ubicaciones_rx: "Ubicaciones",
  equipos: "Equipos",
  equipo_movimientos: "Traslados de equipo",
  tubos: "Tubos",
  colimadores: "Colimadores",
  gantry: "Gantry",
  solicitudes: "Solicitudes",
  visitas: "Visitas",
  grupo_resultados: "Grupos de resultados",
  prueba_resultados: "Resultados de pruebas",
  mediciones_radiometricas: "Mediciones radiométricas",
  evidencias: "Evidencias",
  sala_dimensiones: "Dimensiones de sala",
  partes_equipo: "Partes de equipo",
  valores_referencia: "Valores de referencia",
  usuarios: "Usuarios",
  cotizaciones: "Cotizaciones",
  prueba_definiciones: "Definiciones de pruebas",
  grupo_pruebas: "Grupos de pruebas",
  informes: "Informes",
  informe_versiones: "Versiones de informe",
  rol_permisos: "Permisos",
  configuracion_informe: "Configuración del informe",
  plantillas_informe: "Plantillas de informe",
  catalogo_ubicaciones_flotantes: "Ubicaciones flotantes",
  conv_levantamiento_setup: "Setup levantamiento",
  conv_mediciones: "Mediciones radiométricas Conv.",
  conv_inspeccion_items: "Inspección visual",
  conv_elementos_proteccion: "Elementos de protección",
  conv_raysafe_setup: "Setup RaySafe",
  conv_raysafe_mediciones: "Mediciones RaySafe",
  conv_cae_setup: "Setup CAE",
  conv_cae_mediciones: "Mediciones CAE",
  conv_ddi_mediciones: "Mediciones DDI/EI",
  conv_cassette_inspeccion: "Inspección cassettes",
  conv_uniformidad_cr: "Uniformidad CR",
  conv_colimacion: "Colimación",
  conv_uniformidad_detector: "Uniformidad detector",
  conv_resolucion: "Resolución espacial",
  conv_bajo_contraste: "Bajo contraste",
  conv_mtf: "MTF",
  conv_equipo_valores_base: "Valores base del equipo",
  conv_informe_secciones: "Secciones de informe",
  conv_resultados_prueba: "Resultados de pruebas Conv.",
  conv_evidencias: "Evidencias Conv.",
  peri_colimacion: "Colimación Peri.",
  peri_procesamiento: "Procesamiento Peri.",
  peri_valores_base: "Valores base Peri.",
};

function tableLabel(name: string): string {
  return TABLE_LABELS[name] ?? name;
}

/** Extrae un mensaje legible de un error de Supabase o JS */
function describeError(err: unknown): { message: string; detail?: string } {
  if (err && typeof err === "object" && "message" in err) {
    const supaErr = err as { message: string; code?: string; hint?: string; details?: string };
    const detail = [supaErr.code, supaErr.hint, supaErr.details].filter(Boolean).join(" — ");
    return { message: supaErr.message, detail: detail || undefined };
  }
  return { message: String(err) };
}

// Campos que solo existen en Dexie y NUNCA se envían a Supabase.
// blob_local y archivo_raysafe_blob: datos binarios que van a Storage por separado.
// semilla_local: marca de fila sembrada por defecto sin editar (#275, ver semillas.ts).
// campos_pendientes: campos editados sin subir (#275 PR 5, ver db/campos-pendientes.ts).
export const LOCAL_ONLY_FIELDS = new Set([
  "sync_status",
  "last_modified",
  "blob_local",
  "archivo_raysafe_blob",
  CAMPO_SEMILLA,
  CAMPO_PENDIENTES,
]);

// Campos extra por tabla que existen en Dexie pero no en Supabase
export const EXTRA_LOCAL_FIELDS: Record<string, string[]> = {
  solicitudes: ["suitecrm_id"],
  prueba_resultados: [
    "grupo_resultado_id",
    "resultados_calculados",
    "evaluacion_criterios",
    "imagenes",
  ],
};

/**
 * El pull trae la fila remota SIN los binarios (`blob_local` /
 * `archivo_raysafe_blob` / `imagenes[].blob_local`) porque el push los
 * descarta. Un `put` a ciegas del registro remoto borraría el binario
 * local — con lo que la evidencia fotográfica capturada en este dispositivo
 * desaparecería tras el primer ciclo de sync (#67). Este helper reinyecta
 * los binarios que el registro local ya tenía y que el remoto no puede
 * traer, conservando el resto de campos del remoto (incluido `url_storage`).
 */
function mergeLocalBinaries(
  remoteRecord: Record<string, unknown>,
  localRecord: Record<string, unknown> | undefined
): Record<string, unknown> {
  if (!localRecord) return remoteRecord;
  const merged: Record<string, unknown> = { ...remoteRecord };

  for (const key of ["blob_local", "archivo_raysafe_blob"] as const) {
    if (localRecord[key] != null && remoteRecord[key] == null) {
      merged[key] = localRecord[key];
    }
  }

  // Imágenes anidadas (grupo_resultados / prueba_resultados): el remoto trae
  // la metadata de cada imagen pero no su blob. Se reinyecta el blob local
  // matcheando por `slot_key`.
  if (Array.isArray(merged.imagenes) && Array.isArray(localRecord.imagenes)) {
    const localBySlot = new Map(
      (localRecord.imagenes as Record<string, unknown>[]).map((img) => [img.slot_key, img])
    );
    merged.imagenes = (merged.imagenes as Record<string, unknown>[]).map((img) => {
      const local = localBySlot.get(img.slot_key);
      return local?.blob_local != null && img.blob_local == null
        ? { ...img, blob_local: local.blob_local }
        : img;
    });
  }

  return merged;
}

// Tablas cuyo `blob_local` es una imagen que va al bucket `evidencias` (#67).
const IMAGE_BLOB_TABLES = new Set(["conv_evidencias", "evidencias", "equipo_identificaciones"]);

/**
 * Antes de pushear una fila de imagen: si tiene `blob_local` y todavía no
 * tiene `url_storage`, sube el binario al bucket, guarda el path en la fila
 * local, y devuelve la fila con `url_storage` seteado para que el push lo
 * incluya. Si la subida falla, lanza — el motor lo trata como cualquier
 * fallo de push (reintento con backoff), sin perder el blob.
 */
async function ensureBlobUploaded(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  localTable: string,
  dexieTable: EntityTable<SyncableRecord, "id">,
  record: SyncableRecord
): Promise<SyncableRecord> {
  if (!IMAGE_BLOB_TABLES.has(localTable)) return record;
  const rec = record as RegistroConImagen & SyncableRecord;
  // `blob_local` es semánticamente la imagen; se chequea `!= null` en vez de
  // `instanceof Blob` porque IndexedDB puede devolverlo como objeto plano
  // en algunos entornos (tests con fake-indexeddb).
  if (rec.blob_local == null || rec.url_storage) return record;

  const path = evidenciaPath(localTable, rec);
  await subirEvidencia(supabase, path, rec.blob_local);
  await dexieTable.update(rec.id as string, { url_storage: path } as Partial<SyncableRecord>);
  return { ...record, url_storage: path };
}

/** Prepara un registro Dexie para enviar a Supabase (quita campos locales) */
export function prepareForRemote(
  record: Record<string, unknown>,
  localTable: string
): Record<string, unknown> {
  const exclude = new Set([...LOCAL_ONLY_FIELDS, ...(EXTRA_LOCAL_FIELDS[localTable] ?? [])]);
  const data: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(record)) {
    if (!exclude.has(key)) {
      data[key] = val;
    }
  }
  // Limpiar blob_local de imágenes anidadas (grupo_resultados, evidencias)
  if (Array.isArray(data.imagenes)) {
    data.imagenes = (data.imagenes as Record<string, unknown>[]).map(
      ({ blob_local: _b, ...rest }) => rest
    );
  }
  return data;
}

// Tablas de campo sincronizadas bidireccionalmente (tienen sync_status)
export const SYNC_TABLES = [
  // ─── Maestras editables ───
  { local: "clientes", remote: "clientes" },
  { local: "contactos", remote: "contactos" },
  { local: "sedes", remote: "sedes" },
  { local: "ubicaciones_rx", remote: "ubicaciones_rx" },
  { local: "equipos", remote: "equipos" },
  { local: "equipo_movimientos", remote: "equipo_movimientos" },
  { local: "tubos", remote: "tubos" },
  { local: "colimadores", remote: "colimadores" },
  { local: "gantry", remote: "gantry" },
  { local: "equipo_identificaciones", remote: "equipo_identificaciones" },
  { local: "solicitudes", remote: "solicitudes" },
  // #188: catálogo de ubicaciones flotantes del portátil. Sync (no maestra):
  // el técnico agrega entradas con "Otro" también sin conexión.
  { local: "catalogo_ubicaciones_flotantes", remote: "catalogo_ubicaciones_flotantes" },
  // ─── Datos de campo ───
  { local: "visitas", remote: "visitas" },
  // Orden importa: informe_versiones.informe_id referencia informes.id (FK).
  { local: "informes", remote: "informes" },
  { local: "informe_versiones", remote: "informe_versiones" },
  { local: "grupo_resultados", remote: "grupo_resultados" },
  { local: "prueba_resultados", remote: "prueba_resultados" },
  { local: "mediciones_radiometricas", remote: "mediciones_radiometricas" },
  { local: "evidencias", remote: "evidencias" },
  // ─── Convencional ───
  { local: "conv_levantamiento_setup", remote: "conv_levantamiento_setup" },
  { local: "conv_mediciones", remote: "conv_mediciones" },
  { local: "conv_inspeccion_items", remote: "conv_inspeccion_items" },
  { local: "conv_elementos_proteccion", remote: "conv_elementos_proteccion" },
  { local: "conv_raysafe_setup", remote: "conv_raysafe_setup" },
  { local: "conv_raysafe_mediciones", remote: "conv_raysafe_mediciones" },
  { local: "conv_cae_setup", remote: "conv_cae_setup" },
  { local: "conv_cae_mediciones", remote: "conv_cae_mediciones" },
  { local: "conv_ddi_mediciones", remote: "conv_ddi_mediciones" },
  { local: "conv_cassette_inspeccion", remote: "conv_cassette_inspeccion" },
  { local: "conv_uniformidad_cr", remote: "conv_uniformidad_cr" },
  { local: "conv_colimacion", remote: "conv_colimacion" },
  { local: "conv_uniformidad_detector", remote: "conv_uniformidad_detector" },
  { local: "conv_resolucion", remote: "conv_resolucion" },
  { local: "conv_bajo_contraste", remote: "conv_bajo_contraste" },
  { local: "conv_mtf", remote: "conv_mtf" },
  { local: "conv_equipo_valores_base", remote: "conv_equipo_valores_base" },
  { local: "conv_informe_secciones", remote: "conv_informe_secciones" },
  { local: "conv_resultados_prueba", remote: "conv_resultados_prueba" },
  { local: "conv_evidencias", remote: "conv_evidencias" },
  // --- Periapical ---
  { local: "peri_colimacion", remote: "peri_colimacion" },
  { local: "peri_procesamiento", remote: "peri_procesamiento" },
  { local: "peri_valores_base", remote: "peri_valores_base" },
] as const;

// Tablas maestras que se descargan del servidor (read-only para sync)
export const MASTER_TABLES = [
  "departamentos",
  "municipios",
  "sala_dimensiones",
  "partes_equipo",
  "valores_referencia",
  "usuarios",
  "cotizaciones",
  "prueba_definiciones",
  "grupo_pruebas",
  "rol_permisos",
  // #194: datos del Director Técnico — se escriben solo vía
  // /api/configuracion-informe (coordinador).
  "configuracion_informe",
  // #196: plantillas de informe — se escriben solo vía /api/plantillas
  // (coordinador); el cliente las descarga para resolver los textos.
  "plantillas_informe",
] as const;

/**
 * Ejecuta un ciclo completo de sincronización, protegido por
 * `withSyncLock` (single-flight — ver sync-lock.ts) para evitar que
 * dos disparadores (botón manual, auto-sync, mensaje del Service
 * Worker a otra pestaña) corran fullSync al mismo tiempo.
 *
 * Si ya hay una sincronización en curso, el ciclo se omite y se
 * refleja como un error `_lock` en `result.errors` — mismo patrón que
 * el error `_auth` cuando no hay sesión — sin romper el contrato de
 * retorno `SyncResult` que ya consumen los callers existentes.
 */
export async function fullSync(): Promise<SyncResult> {
  const lockResult = await withSyncLock(runFullSync);
  if (!lockResult.ran) {
    logger.info("sync:lock", "fullSync omitido: ya hay una sincronización en curso");
    return {
      pushed: 0,
      pulled: 0,
      errors: [
        {
          table: "_lock",
          recordId: "0",
          error: "Sincronización omitida: ya hay otra sincronización en curso",
          action: "push",
        },
      ],
      timestamp: new Date().toISOString(),
    };
  }
  return lockResult.value;
}

/**
 * `getUser()` con un reintento tras un breve delay si la primera lectura
 * no encuentra sesión. Existe por el bug del primer login: `fullSync()`
 * se dispara fire-and-forget justo después de `signInWithPassword` sobre
 * una instancia de Supabase recién creada, cuya sesión puede tardar en
 * asentarse (lectura async de storage) — sin este reintento, ese primer
 * pull fallaba en silencio y la app quedaba vacía hasta el próximo login.
 */
export async function getAuthenticatedUser(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  retries = 2,
  delayMs = 500
): Promise<{ id: string } | null> {
  for (let attempt = 0; ; attempt++) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user || attempt >= retries) return user;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}

async function runFullSync(): Promise<SyncResult> {
  const result: SyncResult = {
    pushed: 0,
    pulled: 0,
    errors: [],
    timestamp: new Date().toISOString(),
  };

  const supabase = createClient();

  const user = await getAuthenticatedUser(supabase);
  if (!user) {
    result.errors.push({
      table: "_auth",
      recordId: "0",
      error: "No hay sesión activa — inicia sesión para sincronizar",
      action: "push",
    });
    return result;
  }

  // 1. PUSH: enviar cambios locales al servidor
  for (const table of SYNC_TABLES) {
    try {
      const { pushed, errors } = await pushTable(supabase, table.local, table.remote);
      result.pushed += pushed;
      result.errors.push(...errors);
    } catch (err) {
      const { message, detail } = describeError(err);
      result.errors.push({
        table: table.local,
        recordId: "0",
        error: `Error general enviando ${tableLabel(table.local)}: ${message}`,
        detail,
        action: "push",
      });
    }
  }

  // 2. PULL: descargar datos maestros del servidor
  for (const tableName of MASTER_TABLES) {
    try {
      const pulled = await pullMasterTable(supabase, tableName);
      result.pulled += pulled;
    } catch (err) {
      const { message, detail } = describeError(err);
      result.errors.push({
        table: tableName,
        recordId: "0",
        error: `Error descargando ${tableLabel(tableName)}: ${message}`,
        detail,
        action: "pull",
      });
    }
  }

  // 3. PULL: descargar datos de campo actualizados
  for (const table of SYNC_TABLES) {
    try {
      const pulled = await pullSyncTable(supabase, table.local, table.remote);
      result.pulled += pulled;
    } catch (err) {
      const { message, detail } = describeError(err);
      result.errors.push({
        table: table.local,
        recordId: "0",
        error: `Error descargando ${tableLabel(table.local)}: ${message}`,
        detail,
        action: "pull",
      });
      await recordPullError(table.local, err);
    }
  }

  return result;
}

interface PushResult {
  pushed: number;
  errors: SyncError[];
}

/** Semillas con un push en vuelo (`tabla:id`): un segundo push la espera. */
const semillasEnVuelo = new Set<string>();

/**
 * Sube un registro local y lo deja "synced". Una fila editada (o creada por
 * el usuario) va con el `upsert` normal por id; una semilla sin editar va
 * como "crear si no existe" (`subirSemilla`). Lanza si el push falla.
 * Devuelve false si se omitió porque esa semilla ya se está subiendo (el
 * push en vuelo se encarga de los cambios que lleguen mientras tanto).
 */
async function subirRegistro(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  localTable: string,
  remoteTable: string,
  dexieTable: EntityTable<SyncableRecord, "id">,
  record: SyncableRecord
): Promise<boolean> {
  try {
    // #214: el cambio de estado que cierra la visita sube DESPUÉS de sus datos
    // pendientes; si no, el servidor (063) los rechazaría por visita cerrada.
    if (localTable === "visitas" && estadoCerrado(record.estado_visita)) {
      await subirDatosPendientesDeVisita(supabase, record.id as string);
    }
    return await subirRegistroSinOrden(supabase, localTable, remoteTable, dexieTable, record);
  } catch (err) {
    throw (await errorVisitaCerrada(supabase, localTable, record, err)) ?? err;
  }
}

const DATOS_VISITA = new Set(TABLAS_DATOS_VISITA);

/**
 * Sube los datos pendientes de una visita antes de su cierre (aprobar /
 * marcar enviada). Un dato que no pudo subir por un error transitorio (o con
 * reintento programado) frena el cierre: lanza y la visita queda pendiente
 * para el próximo push. Un error permanente no lo frena: ese dato ya no
 * subiría y queda "failed" a la vista en Sincronización.
 */
async function subirDatosPendientesDeVisita(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  visitaId: string
): Promise<void> {
  let sinSubir = 0;
  for (const { local, remote } of SYNC_TABLES) {
    if (!DATOS_VISITA.has(local)) continue;
    const tabla = getDexieTable(local);
    if (!tabla) continue;
    const pendientes = await tabla
      .where("sync_status")
      .equals("pending")
      .filter((r) => r.visita_id === visitaId)
      .toArray();
    for (const fila of pendientes) {
      const id = fila.id as string;
      const retry = await db.sync_retry.get([local, id]);
      if (retry && !isDue(retry)) {
        sinSubir++;
        continue;
      }
      try {
        if (await subirRegistro(supabase, local, remote, tabla, fila)) {
          await recordSuccess(local, id);
        } else {
          sinSubir++;
        }
      } catch (err) {
        if ((await recordFailure(local, id, err)) === "failed") {
          await tabla.update(id, { sync_status: "failed" as SyncStatus });
        } else {
          sinSubir++;
        }
        logger.warn(
          "sync:visita-cerrada",
          `${local}#${id.slice(0, 8)} no subió antes del cierre`,
          err
        );
      }
    }
  }
  if (sinSubir > 0) {
    throw new Error(
      `Quedan ${sinSubir} cambio(s) de la visita sin subir; el cambio de estado se subirá después de ellos.`
    );
  }
}

/**
 * 42501 por visita cerrada (#214, migración 063) → mismo código (permanente,
 * "failed") con un mensaje claro para Sincronización. En `visitas` lo marca
 * el trigger ('visita_cerrada'); en los datos, la RLS da el 42501 genérico,
 * así que se confirma leyendo el estado de la visita en el servidor (el
 * local puede no saber todavía que la aprobaron). Otro 42501 no se toca.
 */
async function errorVisitaCerrada(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  localTable: string,
  record: SyncableRecord,
  error: unknown
): Promise<{ code: string; message: string; details?: string } | undefined> {
  const original = error as { code?: string; message?: string; details?: string } | null;
  if (original?.code !== "42501") return undefined;
  let cerrada = false;
  if (localTable === "visitas") {
    cerrada = original.message === ERROR_SERVIDOR_VISITA_CERRADA;
  } else if (DATOS_VISITA.has(localTable) && typeof record.visita_id === "string") {
    const { data, error: errLectura } = await supabase
      .from("visitas")
      .select("estado_visita, deleted_at")
      .eq("id", record.visita_id);
    if (errLectura) {
      logger.warn(
        "sync:visita-cerrada",
        `No se pudo leer el estado de la visita ${record.visita_id.slice(0, 8)}; se conserva el error`,
        errLectura
      );
      return undefined;
    }
    const visita = (data as { estado_visita?: string; deleted_at?: string | null }[] | null)?.[0];
    cerrada = !!visita && !visita.deleted_at && estadoCerrado(visita.estado_visita);
  }
  if (!cerrada) return undefined;
  return {
    code: "42501",
    message: MENSAJE_VISITA_CERRADA,
    details: [original.message, original.details].filter(Boolean).join(" — ") || undefined,
  };
}

async function subirRegistroSinOrden(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  localTable: string,
  remoteTable: string,
  dexieTable: EntityTable<SyncableRecord, "id">,
  record: SyncableRecord
): Promise<boolean> {
  const localId = record.id as string;
  if (esSemilla(record)) {
    const clave = `${localTable}:${localId}`;
    if (semillasEnVuelo.has(clave)) return false;
    semillasEnVuelo.add(clave);
    let quedaPendiente = false;
    try {
      quedaPendiente = await subirSemilla(supabase, localTable, remoteTable, dexieTable, record);
    } finally {
      semillasEnVuelo.delete(clave);
    }
    // Cambió durante el push (p. ej. precarga) y ya es una fila propia en el
    // servidor: esos cambios suben ahora con el upsert normal.
    if (quedaPendiente) void pushSingle(localTable, localId);
    return true;
  }
  const conUrl = await ensureBlobUploaded(supabase, localTable, dexieTable, record);
  const data = prepareForRemote(conUrl as Record<string, unknown>, localTable);

  const parche = parcheDeCampos(localTable, record, data);
  if (!parche || !(await subirParche(supabase, localTable, remoteTable, record, parche))) {
    const { error } = await supabase.from(remoteTable).upsert(data, { onConflict: "id" });
    if (error) throw errorClaveLogicaDuplicada(localTable, record, error) ?? error;
  }

  await marcarSubido(dexieTable, record);
  return true;
}

/**
 * Patch con solo los campos editados (#275 PR 5), o undefined si la fila va
 * entera: sin registro / "*" (creada localmente), tablas de imagen (el blob y
 * `url_storage` van con la fila, como siempre) o si ningún campo editado
 * viaja (borrados con `undefined`: el upsert tampoco los manda).
 */
function parcheDeCampos(
  localTable: string,
  record: SyncableRecord,
  data: Record<string, unknown>
): Record<string, unknown> | undefined {
  const campos = camposParaParche(record);
  if (!campos || IMAGE_BLOB_TABLES.has(localTable)) return undefined;
  const parche: Record<string, unknown> = {};
  for (const campo of campos) {
    if (data[campo] !== undefined) parche[campo] = data[campo];
  }
  return Object.keys(parche).length > 0 ? parche : undefined;
}

/**
 * `update` por id con solo los campos editados: no pisa lo que otro
 * dispositivo cambió en los demás. El trigger BEFORE UPDATE (migración 016)
 * estampa `last_modified`, así el pull incremental de los otros lo ve.
 * Devuelve false si no tocó ninguna fila (todavía no está en el servidor o
 * no es visible): el llamador sube la fila entera con el upsert de siempre.
 */
async function subirParche(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  localTable: string,
  remoteTable: string,
  record: SyncableRecord,
  parche: Record<string, unknown>
): Promise<boolean> {
  const { data, error } = await supabase
    .from(remoteTable)
    .update(parche)
    .eq("id", record.id)
    .select("id");
  if (error) throw errorClaveLogicaDuplicada(localTable, record, error) ?? error;
  if ((data ?? []).length > 0) return true;
  logger.info(
    "sync:push",
    `${localTable}#${String(record.id).slice(0, 8)}: el update no tocó filas; se sube completa`
  );
  return false;
}

/**
 * Deja la fila "synced" (el hook de Dexie borra `campos_pendientes`) solo si
 * no cambió durante el push; si cambió, queda pendiente con los campos
 * acumulados y esos cambios suben en el próximo push (ya disparado por
 * `updateAndSync`).
 */
async function marcarSubido(
  dexieTable: EntityTable<SyncableRecord, "id">,
  record: SyncableRecord
): Promise<void> {
  await db.transaction("rw", dexieTable, async () => {
    const actual = await dexieTable.get(record.id as string);
    if (!actual || actual.last_modified !== record.last_modified) return;
    await dexieTable.update(record.id as string, {
      sync_status: "synced" as SyncStatus,
      last_modified: new Date().toISOString(),
    });
  });
}

/**
 * 23505 al subir una fila del USUARIO (no semilla) en una tabla con clave
 * lógica única en el servidor (060): el servidor ya tiene OTRA fila activa con
 * esa clave (p. ej. una fila heredada de id aleatorio creada antes de PR 4 en
 * otro dispositivo, o una fila restaurada). No se adopta ni se descarta: es
 * dato del usuario. Se conserva el código 23505 (permanente → "failed", ver
 * sync-retry) con un mensaje legible para la página de Sincronización.
 */
function errorClaveLogicaDuplicada(
  localTable: string,
  record: SyncableRecord,
  error: unknown
): { code: string; message: string; details?: string } | undefined {
  if ((error as { code?: string } | null)?.code !== "23505") return undefined;
  const clave = describirClave(localTable, record as Record<string, unknown>);
  if (!clave) return undefined;
  const original = error as { message?: string; details?: string };
  return {
    code: "23505",
    message: `Ya existe en el servidor otra fila con la misma clave (${clave}) creada desde otro dispositivo; revisar en Sincronización.`,
    details: [original.message, original.details].filter(Boolean).join(" — ") || undefined,
  };
}

/** Filas vivas del servidor de la misma visita y la misma clave lógica que `record`. */
async function filasRemotasMismaClave(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  localTable: string,
  remoteTable: string,
  record: SyncableRecord
): Promise<SyncableRecord[]> {
  const cfg = configSemilla(localTable);
  if (!cfg) return [];
  const { data, error } = await supabase
    .from(remoteTable)
    .select("*")
    .eq(cfg.alcance, record[cfg.alcance])
    .is("deleted_at", null);
  if (error) throw error;
  const clave = claveLogica(localTable, record);
  return ((data ?? []) as SyncableRecord[])
    .filter((r) => !r.deleted_at && claveLogica(localTable, r) === clave)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

/**
 * Reemplaza la fila local `localId` (una semilla) por la fila del servidor.
 * Si la fila remota tiene otro id y ya existe localmente con cambios sin
 * subir, se conserva esa edición y solo se descarta la semilla.
 */
async function adoptarFilaRemota(
  dexieTable: EntityTable<SyncableRecord, "id">,
  localTable: string,
  localId: string,
  remota: SyncableRecord
): Promise<void> {
  const remoteId = remota.id as string;
  await db.transaction("rw", dexieTable, async () => {
    const local = await dexieTable.get(localId);
    // El usuario editó la fila mientras el push estaba en vuelo: ya no es una
    // semilla y su edición sube con el upsert normal; no se pisa ni se borra.
    if (local && !esSemilla(local) && local.sync_status !== "synced") {
      logger.warn(
        "sync:semilla",
        `${localTable}#${localId.slice(0, 8)} se editó durante el push; se conserva la edición`
      );
      return;
    }
    if (remoteId !== localId) {
      await dexieTable.delete(localId);
      const previa = await dexieTable.get(remoteId);
      if (previa && previa.sync_status !== "synced" && !esSemilla(previa)) return;
    }
    if (remota.deleted_at) {
      await dexieTable.delete(remoteId);
      return;
    }
    const merged = mergeLocalBinaries(
      remota as Record<string, unknown>,
      remoteId === localId ? (local as Record<string, unknown> | undefined) : undefined
    );
    await dexieTable.put({ ...(merged as SyncableRecord), sync_status: "synced" as SyncStatus });
  });
  if (remoteId !== localId) await recordSuccess(localTable, localId);
}

/**
 * Push de una semilla (#275): "crear si no existe", nunca pisar.
 *  1. Tablas de varias filas: si el servidor ya tiene la misma clave lógica
 *     con otro id (fila heredada de id aleatorio), se adopta esa fila y no se
 *     inserta nada. Esta consulta no es atómica; la garantía la da el único
 *     parcial del servidor (060): si otra fila con la clave aparece entre la
 *     consulta y el upsert, el upsert devuelve 23505 y se adopta (paso 3).
 *  2. `upsert(..., { ignoreDuplicates: true })`: si el id ya existe en el
 *     servidor, no se toca. Luego se relee la fila del servidor y queda local.
 *  3. 23505 (UNIQUE(visita_id) o clave lógica de la 060) = "ya existe": se
 *     adopta la fila del servidor, no es un fallo.
 * Devuelve true si la fila quedó pendiente (cambió mientras se subía).
 */
async function subirSemilla(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  localTable: string,
  remoteTable: string,
  dexieTable: EntityTable<SyncableRecord, "id">,
  record: SyncableRecord
): Promise<boolean> {
  const localId = record.id as string;

  if (configSemilla(localTable) && !esFilaUnica(localTable)) {
    const mismas = await filasRemotasMismaClave(supabase, localTable, remoteTable, record);
    if (mismas.length > 0 && !mismas.some((r) => r.id === localId)) {
      logger.info(
        "sync:semilla",
        `${localTable}#${localId.slice(0, 8)}: el servidor ya tiene esa clave con otro id; se adopta`
      );
      await adoptarFilaRemota(dexieTable, localTable, localId, mismas[0]);
      return false;
    }
  }

  const data = prepareForRemote(record as Record<string, unknown>, localTable);
  // ON CONFLICT (id) DO NOTHING ... RETURNING: solo vuelve la fila si ESTE
  // push la creó; si el servidor ya la tenía, no se toca y no vuelve nada.
  const { data: insertadas, error } = await supabase
    .from(remoteTable)
    .upsert([data], { onConflict: "id", ignoreDuplicates: true })
    .select();
  if (error) {
    if ((error as { code?: string }).code === "23505") {
      const mismas = await filasRemotasMismaClave(supabase, localTable, remoteTable, record);
      if (mismas.length > 0) {
        logger.info(
          "sync:semilla",
          `${localTable}#${localId.slice(0, 8)}: 23505, ya existe en el servidor; se adopta`
        );
        await adoptarFilaRemota(dexieTable, localTable, localId, mismas[0]);
        return false;
      }
    }
    throw error;
  }

  if (((insertadas ?? []) as SyncableRecord[]).some((r) => r.id === localId)) {
    // La creó este dispositivo: la fila del servidor es la local. Deja de ser
    // semilla; si cambió durante el push (p. ej. una precarga), queda
    // pendiente y esos cambios suben con el upsert normal.
    return db.transaction("rw", dexieTable, async () => {
      const actual = await dexieTable.get(localId);
      if (!actual) return false;
      const sinCambios = actual.last_modified === record.last_modified;
      await dexieTable.update(localId, {
        [CAMPO_SEMILLA]: undefined,
        ...(sinCambios
          ? { sync_status: "synced" as SyncStatus, last_modified: new Date().toISOString() }
          : {}),
      });
      return !sinCambios;
    });
  }

  // El servidor ya tenía ese id: se relee y su versión reemplaza a la semilla.
  const { data: filas, error: errLectura } = await supabase
    .from(remoteTable)
    .select("*")
    .eq("id", localId);
  if (errLectura) throw errLectura;
  const servidor = (filas as SyncableRecord[] | null)?.[0];
  if (servidor) {
    await adoptarFilaRemota(dexieTable, localTable, localId, servidor);
    return false;
  }
  logger.warn(
    "sync:semilla",
    `${localTable}#${localId.slice(0, 8)}: el servidor no devolvió la fila; se conserva la local`
  );
  await dexieTable.update(localId, {
    sync_status: "synced" as SyncStatus,
    last_modified: new Date().toISOString(),
    [CAMPO_SEMILLA]: undefined,
  });
  return false;
}

/**
 * Push: enviar registros con sync_status="pending" al servidor via UPSERT.
 * El UUID local es el mismo que el remoto — no hay mapeo necesario.
 */
async function pushTable(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  localTable: string,
  remoteTable: string
): Promise<PushResult> {
  const dexieTable = getDexieTable(localTable);
  if (!dexieTable) return { pushed: 0, errors: [] };

  const pending = await dexieTable.where("sync_status").equals("pending").toArray();
  if (pending.length === 0) return { pushed: 0, errors: [] };

  let pushed = 0;
  const errors: SyncError[] = [];

  for (const record of pending) {
    const localId = record.id as string;

    // Un registro con retry programado no se vuelve a pushear en el
    // ciclo automático hasta que llegue su `next_attempt_at` — evita
    // martillar el backend con el mismo error en cada ciclo de sync.
    const retry = await db.sync_retry.get([localTable, localId]);
    if (retry && !isDue(retry)) continue;

    try {
      if (!(await subirRegistro(supabase, localTable, remoteTable, dexieTable, record))) continue;
      await recordSuccess(localTable, localId);

      pushed++;
    } catch (err) {
      const finalStatus = await recordFailure(localTable, localId, err);
      if (finalStatus === "failed") {
        await dexieTable.update(localId, { sync_status: "failed" as SyncStatus });
      }

      const { message, detail } = describeError(err);
      errors.push({
        table: localTable,
        recordId: localId,
        error: `No se pudo enviar registro ${localId.slice(0, 8)}… de ${tableLabel(localTable)}: ${message}`,
        detail,
        action: "push",
      });
      logger.error("sync:push", `Error pushing ${localTable}#${localId}`, err);
    }
  }

  return { pushed, errors };
}

// ─── Push inmediato ───

/**
 * Push inmediato de un registro recién guardado.
 * Se llama desde los formularios justo después de guardar en Dexie.
 * No bloquea la UI — falla silenciosamente si está offline.
 */
export async function pushSingle(localTable: string, localId: string): Promise<boolean> {
  if (!navigator.onLine) return false;

  const remote = SYNC_TABLES.find((t) => t.local === localTable)?.remote;
  if (!remote) return false;

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;

    const dexieTable = getDexieTable(localTable);
    if (!dexieTable) return false;

    const record = await dexieTable.get(localId);
    if (!record || record.sync_status !== "pending") return false;

    // Igual que en pushTable: si hay un retry programado en el futuro,
    // no reintentar todavía — el técnico puede forzarlo con retryRecord.
    const retry = await db.sync_retry.get([localTable, localId]);
    if (retry && !isDue(retry)) return false;

    if (!(await subirRegistro(supabase, localTable, remote, dexieTable, record))) return false;
    await recordSuccess(localTable, localId);

    logger.info("sync:push-single", `${localTable}#${localId.slice(0, 8)} synced`);
    return true;
  } catch (err) {
    const finalStatus = await recordFailure(localTable, localId, err);
    if (finalStatus === "failed") {
      const dexieTable = getDexieTable(localTable);
      if (dexieTable) await dexieTable.update(localId, { sync_status: "failed" as SyncStatus });
    }
    logger.warn("sync:push-single", `${localTable}#${localId} failed (will retry)`, err);
    return false;
  }
}

/**
 * Actualiza un registro local Y lo marca para re-sincronizar en el mismo
 * paso — evita el bug de "el update queda con sync_status viejo y nunca
 * se vuelve a subir" (ver incidente de datos perdidos en Grupo A). Reusá
 * esto en vez de llamar db.tabla.update(...) directo en cualquier módulo
 * de captura.
 */
export async function updateAndSync(
  localTable: string,
  id: string,
  patch: Record<string, unknown>,
  opts: { conservarSemilla?: boolean } = {}
): Promise<void> {
  const dexieTable = getDexieTable(localTable);
  if (!dexieTable) return;

  // Una edición del usuario convierte la semilla en dato real: se quita la
  // marca (Dexie borra la propiedad con `undefined`) y sube con upsert normal.
  // Las precargas automáticas (valores del equipo) pasan `conservarSemilla`:
  // siguen siendo "crear si no existe" y no pisan lo medido en otro equipo.
  // #275 PR 5: se registran los campos editados (unión con los ya pendientes)
  // para que el push mande solo esos y no pise lo que otro dispositivo cambió
  // en los demás. Una fila creada localmente y aún no subida queda en "*".
  const updated = await editarRegistrandoCampos(dexieTable, id, patch, {
    excluir: [...LOCAL_ONLY_FIELDS, ...(EXTRA_LOCAL_FIELDS[localTable] ?? [])],
    extra: opts.conservarSemilla ? {} : { [CAMPO_SEMILLA]: undefined },
  });
  if (!updated) return;

  await pushSingle(localTable, id);
}

/**
 * Borrado con propagación — soft-delete.
 *
 * Un `dexieTable.delete(id)` puro es solo local: nunca avisa al motor
 * de sync, así que la fila queda huérfana en Supabase para siempre.
 * En vez de eso, marcamos el registro con `deleted_at` (vía
 * `updateAndSync`, mismo mecanismo que un edit cualquiera) — mismo
 * UPSERT local-first que ya usa todo el motor. El registro sigue
 * existiendo en Dexie; la UI debe filtrar `deleted_at` en sus queries
 * para dejar de mostrarlo.
 *
 * Del otro lado, `applyRemoteSyncRecord` reconoce `deleted_at` en un
 * registro remoto y hace `dexieTable.delete()` local de verdad — así
 * un segundo dispositivo se entera de la baja.
 */
export async function deleteAndSync(localTable: string, id: string): Promise<void> {
  await updateAndSync(localTable, id, { deleted_at: new Date().toISOString() });
}

/**
 * Reintento manual de un registro puntual — se salta el schedule de
 * backoff de `sync_retry` y fuerza el push inmediato. Pensado para que
 * el técnico de campo pueda reintentar un registro "failed" sin esperar
 * al próximo ciclo automático ni depender de un rol de coordinador.
 */
export async function retryRecord(localTable: string, localId: string): Promise<void> {
  const result = await withSyncLock(() => retryRecordUnlocked(localTable, localId));

  if (!result.ran) {
    // Ya hay otra sincronización en curso (reintento automático de backoff,
    // fullSync o pushAllPending) — el técnico puede volver a tocar el botón
    // si hace falta. No es un error: el lock permite solo un intento, este
    // se salta.
    logger.info(
      "sync:retry-record",
      `${localTable}#${localId.slice(0, 8)} reintento manual omitido (sync en curso)`
    );
  }
}

async function retryRecordUnlocked(localTable: string, localId: string): Promise<void> {
  const remote = SYNC_TABLES.find((t) => t.local === localTable)?.remote;
  if (!remote) return;

  const dexieTable = getDexieTable(localTable);
  if (!dexieTable) return;

  const record = await dexieTable.get(localId);
  if (!record) return;

  try {
    const supabase = createClient();
    if (!(await subirRegistro(supabase, localTable, remote, dexieTable, record))) return;
    await recordSuccess(localTable, localId);

    logger.info(
      "sync:retry-record",
      `${localTable}#${localId.slice(0, 8)} synced (reintento manual)`
    );
  } catch (err) {
    const finalStatus = await recordFailure(localTable, localId, err);
    if (finalStatus === "failed") {
      await dexieTable.update(localId, { sync_status: "failed" as SyncStatus });
    }
    logger.warn("sync:retry-record", `${localTable}#${localId} reintento manual falló`, err);
  }
}

/**
 * Push de todos los registros pendientes (sin pull).
 * Usado por el auto-sync periódico — más liviano que fullSync.
 *
 * Protegido por `withSyncLock` (single-flight — ver sync-lock.ts) para
 * no correr en paralelo con otro pushAllPending o con fullSync. Si ya
 * hay una sincronización en curso, se omite este ciclo — mismo shape
 * de retorno que el caso offline (`{ pushed: 0, errors: 0 }`), solo
 * distinguible por el log emitido.
 */
export async function pushAllPending(): Promise<{ pushed: number; errors: number }> {
  const lockResult = await withSyncLock(runPushAllPending);
  if (!lockResult.ran) {
    logger.info("sync:lock", "pushAllPending omitido: ya hay una sincronización en curso");
    return { pushed: 0, errors: 0 };
  }
  return lockResult.value;
}

async function runPushAllPending(): Promise<{ pushed: number; errors: number }> {
  if (!navigator.onLine) return { pushed: 0, errors: 0 };

  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) return { pushed: 0, errors: 0 };

  let totalPushed = 0;
  let totalErrors = 0;

  for (const table of SYNC_TABLES) {
    const { pushed, errors } = await pushTable(supabase, table.local, table.remote);
    totalPushed += pushed;
    totalErrors += errors.length;
  }

  if (totalPushed > 0) {
    logger.info("sync:auto", `Auto-sync: ${totalPushed} enviados, ${totalErrors} errores`);
  }

  return { pushed: totalPushed, errors: totalErrors };
}

/**
 * Pull incremental de las tablas de campo (`SYNC_TABLES`), sin tocar las
 * tablas maestras — pensado para correr periódicamente junto al
 * auto-sync (cada 5 min), no solo al loguear o tocar el botón manual.
 *
 * Antes de esto, un dispositivo sin cambios propios pendientes de subir
 * nunca se enteraba de cambios que hizo otro usuario (ej. una visita
 * recién asignada por un coordinador) salvo que cerrara/reabriera
 * sesión o el Background Sync del navegador disparara — mecanismo no
 * soportado en Safari/iOS/Firefox y con timing no garantizado en Chrome.
 *
 * Deliberadamente NO recorre `MASTER_TABLES`: son datos de referencia
 * que cambian poco y ya se refrescan por completo al loguear/sincronizar
 * manualmente — correr ese reemplazo completo cada 5 min sería más
 * costoso de lo que vale para este caso de uso.
 *
 * Protegido por `withSyncLock`, igual que `pushAllPending`/`fullSync`.
 */
export async function pullAllPending(): Promise<{ pulled: number; errors: number }> {
  const lockResult = await withSyncLock(runPullAllPending);
  if (!lockResult.ran) {
    logger.info("sync:lock", "pullAllPending omitido: ya hay una sincronización en curso");
    return { pulled: 0, errors: 0 };
  }
  return lockResult.value;
}

async function runPullAllPending(): Promise<{ pulled: number; errors: number }> {
  if (!navigator.onLine) return { pulled: 0, errors: 0 };

  const supabase = createClient();
  const user = await getAuthenticatedUser(supabase);
  if (!user) return { pulled: 0, errors: 0 };

  let totalPulled = 0;
  let totalErrors = 0;

  for (const table of SYNC_TABLES) {
    try {
      totalPulled += await pullSyncTable(supabase, table.local, table.remote);
    } catch (err) {
      totalErrors++;
      logger.error("sync:pull-incremental", `Error descargando ${tableLabel(table.local)}`, err);
      await recordPullError(table.local, err);
    }
  }

  if (totalPulled > 0) {
    logger.info("sync:auto", `Auto-pull: ${totalPulled} registros actualizados`);
  }

  return { pulled: totalPulled, errors: totalErrors };
}

/**
 * Pull tabla maestra: reemplaza todo el contenido local con el del servidor.
 */
async function pullMasterTable(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  tableName: string
): Promise<number> {
  const dexieTable = getDexieTable(tableName);
  if (!dexieTable) return 0;

  // PostgREST trunca silenciosamente las respuestas a `max_rows` (config.toml)
  // sin devolver error, asi que paginamos con .range() ordenando por id para
  // garantizar cobertura completa y determinista entre paginas.
  const PAGE_SIZE = 500;
  const allData: SyncableRecord[] = [];
  let offset = 0;

  for (;;) {
    const { data, error } = await supabase
      .from(tableName)
      .select("*")
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    allData.push(...data);
    if (data.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  if (allData.length === 0) return 0;

  await dexieTable.bulkPut(allData);
  return allData.length;
}

const SYNC_PAGE_SIZE = 500;

/** Máximo de ids de duplicados recordados por tabla en sync_meta. */
const MAX_DUPLICATE_IDS = 50;

/** ¿El error de Dexie es una violación de índice único (ConstraintError)? */
function isConstraintError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; inner?: unknown; failures?: unknown[] };
  if (e.name === "ConstraintError") return true;
  if (e.inner && isConstraintError(e.inner)) return true;
  return Array.isArray(e.failures) && e.failures.length > 0 && e.failures.every(isConstraintError);
}

/**
 * Registra en sync_meta una fila remota omitida por chocar con otra fila local
 * en una clave lógica única (mismo índice único, distinto id). Cuenta ids
 * distintos, así el reintento de la misma fila (watermark `.gte`) no infla.
 */
async function recordDuplicateSkip(table: string, remoteId: string): Promise<void> {
  try {
    const existing = await db.sync_meta.get(table);
    const ids = existing?.duplicados_ids ?? [];
    if (ids.includes(remoteId)) return;
    await db.sync_meta.put({
      table_name: table,
      last_pulled_at: existing?.last_pulled_at ?? "",
      last_pull_error: existing?.last_pull_error ?? null,
      last_pull_error_at: existing?.last_pull_error_at ?? null,
      duplicados_omitidos: (existing?.duplicados_omitidos ?? 0) + 1,
      duplicados_ids: [...ids, remoteId].slice(-MAX_DUPLICATE_IDS),
      duplicados_at: new Date().toISOString(),
    });
  } catch (metaErr) {
    logger.error("sync:duplicado", `No se pudo registrar el duplicado de ${table}`, metaErr);
  }
}

/** Duplicados por clave lógica omitidos durante el pull, por tabla. */
export async function getPullDuplicateSkips(): Promise<
  { table: string; tableLabel: string; count: number; since: string }[]
> {
  try {
    const rows = await db.sync_meta.toArray();
    return rows
      .filter((r) => (r.duplicados_omitidos ?? 0) > 0)
      .map((r) => ({
        table: r.table_name,
        tableLabel: tableLabel(r.table_name),
        count: r.duplicados_omitidos as number,
        since: r.duplicados_at ?? "",
      }));
  } catch (err) {
    logger.error("sync:duplicado", "No se pudieron leer los duplicados omitidos", err);
    return [];
  }
}

/**
 * Contador en memoria de colisiones detectadas durante el pull: una fila
 * remota MÁS NUEVA que una edición local sin subir (el remoto se descarta
 * y el local se sube encima al próximo push = pérdida potencial del dato
 * del servidor). Interino hasta el rediseño del modelo de conflicto
 * (#3/#4/#5). La consola de sync lo lee vía `getPullConflictStats()`.
 */
let pullConflictCount = 0;
const pullConflictSample: { table: string; id: string; at: string }[] = [];

export function getPullConflictStats(): {
  count: number;
  sample: { table: string; id: string; at: string }[];
} {
  return { count: pullConflictCount, sample: [...pullConflictSample] };
}

export function resetPullConflictStats(): void {
  pullConflictCount = 0;
  pullConflictSample.length = 0;
}

/**
 * Aplica un registro remoto individual al Dexie local, resolviendo el
 * conflicto si hay cambios locales pendientes (cualquier sync_status
 * distinto de "synced" se trata como cambio local sin confirmar).
 * Devuelve 1 si el registro se escribió como "synced", 0 si fue conflicto.
 */
async function applyRemoteSyncRecord(
  dexieTable: EntityTable<SyncableRecord, "id">,
  localTable: string,
  remoteRecord: SyncableRecord
): Promise<number> {
  const localRecord = await dexieTable.get(remoteRecord.id as string);

  // Una semilla sin editar no es un cambio local real: la fila remota gana.
  if (!localRecord || localRecord.sync_status === "synced" || esSemilla(localRecord)) {
    // Soft-delete: el remoto trae `deleted_at` seteado — se borra la
    // copia local de verdad (no se deja como fantasma con put), para
    // que este dispositivo se entere de la baja hecha en otro lado.
    if (remoteRecord.deleted_at) {
      await dexieTable.delete(remoteRecord.id as string);
      return 1;
    }
    const merged = mergeLocalBinaries(
      remoteRecord as Record<string, unknown>,
      localRecord as Record<string, unknown> | undefined
    );
    await dexieTable.put({ ...(merged as SyncableRecord), sync_status: "synced" as SyncStatus });
    return 1;
  }

  // #275 PR 5: la edición local registra qué campos cambió → se fusiona por
  // campo: la fila remota (cambios de otros dispositivos/del coordinador) más
  // los campos pendientes locales, que siguen pendientes de subir. Una baja
  // remota no se fusiona (sigue el camino de siempre).
  const campos = camposParaParche(localRecord);
  if (campos && !remoteRecord.deleted_at) {
    await fusionarConPendientes(dexieTable, localTable, remoteRecord, localRecord, campos);
    return 1;
  }

  // Conflicto: hay cambios locales pendientes — mantener versión local Y
  // su sync_status tal cual está (normalmente "pending"), para que el
  // próximo ciclo de push la reintente. Marcarla como "conflict" la sacaba
  // para siempre de las colas de `pending`/`error` (pushTable, getErrorRecords
  // y retryErrorRecords nunca consultan "conflict") — quedaba huérfana,
  // invisible en la UI (countSyncStatuses tampoco la cuenta), y la edición
  // del técnico se perdía en silencio.
  //
  // #3 interino: si el remoto es ESTRICTAMENTE más nuevo que el local, esto
  // es una colisión real (el próximo push pisa datos más nuevos del
  // servidor). Se registra como error y se cuenta para la consola. El
  // rediseño (merge por columna / cola de conflictos) es follow-on.
  const remoteTs = String(remoteRecord.last_modified ?? "");
  const localTs = String((localRecord as { last_modified?: string }).last_modified ?? "");
  if (remoteTs && localTs && remoteTs > localTs) {
    pullConflictCount++;
    if (pullConflictSample.length < 20) {
      pullConflictSample.push({
        table: localTable,
        id: String(remoteRecord.id),
        at: new Date().toISOString(),
      });
    }
    logger.error(
      "sync:conflict",
      `Colisión en ${localTable}#${remoteRecord.id}: el servidor tiene una versión más nueva ` +
        `(${remoteTs}) que la edición local sin subir (${localTs}). El próximo push la pisa.`
    );
  } else {
    logger.warn(
      "sync:pull",
      `Conflicto en ${localTable}#${remoteRecord.id} — manteniendo versión local pendiente de push`
    );
  }
  return 0;
}

/**
 * Fila remota + valores locales de los campos pendientes. Conserva el estado,
 * el registro de campos y `last_modified` locales (un push en vuelo compara
 * esa marca para saber si la fila cambió mientras subía).
 */
async function fusionarConPendientes(
  dexieTable: EntityTable<SyncableRecord, "id">,
  localTable: string,
  remoteRecord: SyncableRecord,
  localRecord: SyncableRecord,
  campos: string[]
): Promise<void> {
  const fusion: Record<string, unknown> = {
    ...mergeLocalBinaries(remoteRecord, localRecord),
  };
  for (const campo of campos) {
    if (campo in localRecord) fusion[campo] = localRecord[campo];
    else delete fusion[campo];
  }
  await dexieTable.put({
    ...(fusion as SyncableRecord),
    sync_status: localRecord.sync_status,
    last_modified: localRecord.last_modified,
    [CAMPO_PENDIENTES]: campos,
    [MARCA_CAMPOS_EXPLICITOS]: true,
  });
  logger.info(
    "sync:pull",
    `${localTable}#${String(remoteRecord.id).slice(0, 8)}: fila remota fusionada con ` +
      `${campos.length} campo(s) local(es) pendiente(s)`
  );
}

/**
 * Si la fila remota choca por clave lógica con una SEMILLA local sin editar
 * (otro id, misma clave), la semilla se reemplaza por la fila remota.
 * Devuelve false si no hay semilla que reemplazar (fila editada / sin config).
 */
async function reemplazarSemillaQueChoca(
  dexieTable: EntityTable<SyncableRecord, "id">,
  localTable: string,
  remoteRecord: SyncableRecord
): Promise<boolean> {
  const cfg = configSemilla(localTable);
  if (!cfg) return false;
  const clave = claveLogica(localTable, remoteRecord);
  const locales = await dexieTable
    .where(cfg.alcance)
    .equals(remoteRecord[cfg.alcance] as string)
    .toArray();
  const choca = locales.find(
    (l) => l.id !== remoteRecord.id && claveLogica(localTable, l) === clave
  );
  if (!choca || !esSemilla(choca)) return false;
  await adoptarFilaRemota(dexieTable, localTable, choca.id as string, remoteRecord);
  logger.info(
    "sync:semilla",
    `${localTable}: semilla ${String(choca.id).slice(0, 8)} reemplazada por la fila remota ${remoteRecord.id}`
  );
  return true;
}

/**
 * Aplica una fila remota como lo hace el pull: una violación de índice único
 * (misma clave lógica, otro id) reemplaza una semilla local sin editar; si la
 * fila local fue editada, se omite la remota (queda en sync_meta) y se sigue.
 * Cualquier otro error se propaga (el llamador no avanza el watermark).
 */
async function aplicarFilaRemotaTolerante(
  dexieTable: EntityTable<SyncableRecord, "id">,
  localTable: string,
  remoteRecord: SyncableRecord
): Promise<number> {
  try {
    return await applyRemoteSyncRecord(dexieTable, localTable, remoteRecord);
  } catch (err) {
    if (!isConstraintError(err)) throw err;
    if (await reemplazarSemillaQueChoca(dexieTable, localTable, remoteRecord)) return 1;
    logger.error(
      "sync:duplicado",
      `Duplicado por clave lógica en ${localTable}: la fila remota ${remoteRecord.id} ` +
        `choca con otra fila local. Se omite.`,
      err
    );
    await recordDuplicateSkip(localTable, String(remoteRecord.id));
    return 0;
  }
}

/**
 * Consulta previa a sembrar (#275): si hay conexión, trae del servidor las
 * filas vivas de `localTable` para la visita y las guarda en Dexie por el
 * mismo camino que el pull. Devuelve esas filas (el llamador no siembra las
 * claves que ya existen). Sin conexión, sin sesión o si la consulta falla
 * devuelve [] y se siembra igual con ids fijos (el fallo queda en el log).
 */
export async function prepararSiembra(
  localTable: string,
  visitaId: string
): Promise<SyncableRecord[]> {
  if (!navigator.onLine) return [];
  const remote = SYNC_TABLES.find((t) => t.local === localTable)?.remote;
  const dexieTable = getDexieTable(localTable);
  const cfg = configSemilla(localTable);
  if (!remote || !dexieTable || !cfg) return [];

  try {
    const supabase = createClient();
    const user = await getAuthenticatedUser(supabase, 0);
    if (!user) return [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from(remote) as any)
      .select("*")
      .eq(cfg.alcance, visitaId)
      .is("deleted_at", null);
    if (error) throw error;
    const vivas = ((data ?? []) as SyncableRecord[]).filter((r) => !r.deleted_at);
    for (const fila of vivas) await aplicarFilaRemotaTolerante(dexieTable, localTable, fila);
    return vivas;
  } catch (err) {
    logger.warn(
      "sync:siembra",
      `No se pudo consultar ${tableLabel(localTable)} de la visita ${visitaId.slice(0, 8)} ` +
        `antes de sembrar; se siembra con ids fijos`,
      err
    );
    return [];
  }
}

/**
 * Recorre todas las páginas de una tabla de sincronización usando keyset
 * pagination por `id` (no offset: un offset puede saltear filas si se
 * insertan registros nuevos durante el pull). El filtro incremental
 * `.gt("last_modified", lastSynced)` se mantiene fijo en cada página.
 *
 * Se detiene al recibir una página más corta que SYNC_PAGE_SIZE. Si
 * cualquier página falla, la excepción se propaga sin procesar el resto —
 * las páginas ya procesadas quedan persistidas en Dexie, pero el llamador
 * NO debe avanzar el watermark de sync_meta en ese caso.
 */
async function pullSyncPages(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  dexieTable: EntityTable<SyncableRecord, "id">,
  localTable: string,
  remoteTable: string,
  lastSynced: string | null,
  state: { maxModified: string | null }
): Promise<number> {
  let pulled = 0;
  let cursor: string | null = null;

  for (;;) {
    let query = supabase.from(remoteTable).select("*");
    if (lastSynced) {
      // `.gte` (no `.gt`): el watermark es el MAX last_modified ya visto, así
      // que otra fila con ese mismo timestamp exacto se perdería con `.gt`.
      // Reaplicar filas idénticas es idempotente (applyRemoteSyncRecord).
      query = query.gte("last_modified", lastSynced);
    }
    if (cursor) {
      query = query.gt("id", cursor);
    }
    query = query.order("id", { ascending: true }).limit(SYNC_PAGE_SIZE);

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) break;

    for (const remoteRecord of data as SyncableRecord[]) {
      const ts = typeof remoteRecord.last_modified === "string" ? remoteRecord.last_modified : "";
      pulled += await aplicarFilaRemotaTolerante(dexieTable, localTable, remoteRecord);
      if (ts && (!state.maxModified || ts > state.maxModified)) state.maxModified = ts;
    }

    cursor = data[data.length - 1].id as string;
    if (data.length < SYNC_PAGE_SIZE) break;
  }

  return pulled;
}

/**
 * Pull tabla de sincronización: solo registros modificados después
 * de la última sync local, paginando por keyset (`id`) para no perder
 * filas cuando la tabla supera el límite `max_rows` de PostgREST.
 */
export async function pullSyncTable(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  localTable: string,
  remoteTable: string
): Promise<number> {
  const dexieTable = getDexieTable(localTable);
  if (!dexieTable) return 0;

  const lastSynced = await getLastSyncTimestamp(localTable);
  // El watermark sale de la hora del SERVIDOR (max last_modified recibido),
  // no del reloj del cliente: un reloj adelantado haría saltar filas de otros
  // dispositivos. Sin filas recibidas se conserva el watermark anterior.
  const state: { maxModified: string | null } = { maxModified: null };

  const pulled = await pullSyncPages(
    supabase,
    dexieTable,
    localTable,
    remoteTable,
    lastSynced,
    state
  );

  // Solo se persiste el watermark si TODAS las páginas se procesaron sin
  // error — si pullSyncPages lanza, esta línea nunca se alcanza.
  const newWatermark =
    state.maxModified && (!lastSynced || state.maxModified > lastSynced)
      ? state.maxModified
      : lastSynced;
  await setLastSyncTimestamp(localTable, newWatermark ?? "");
  return pulled;
}

// ─── Timestamp tracking ───

async function getLastSyncTimestamp(table: string): Promise<string | null> {
  try {
    const entry = await db.sync_meta.get(table);
    return entry?.last_pulled_at ?? null;
  } catch (err) {
    logger.error("sync:timestamp", `Error leyendo timestamp de ${table}`, err);
    return null;
  }
}

async function setLastSyncTimestamp(table: string, timestamp: string): Promise<void> {
  try {
    // Pull exitoso → avanza el watermark y limpia el último error registrado.
    const existing = await db.sync_meta.get(table);
    await db.sync_meta.put({
      ...existing,
      table_name: table,
      last_pulled_at: timestamp,
      last_pull_error: null,
      last_pull_error_at: null,
    });
  } catch (err) {
    logger.error("sync:timestamp", `Error guardando timestamp de ${table}`, err);
  }
}

/**
 * Registra que el pull de una tabla falló, para que la consola de sync
 * pueda mostrar "esta tabla viene fallando" en vez de que el error quede
 * solo en los logs (#19). No toca el watermark — se reintenta al próximo
 * ciclo.
 */
async function recordPullError(table: string, err: unknown): Promise<void> {
  try {
    const { message } = describeError(err);
    const existing = await db.sync_meta.get(table);
    await db.sync_meta.put({
      ...existing,
      table_name: table,
      last_pulled_at: existing?.last_pulled_at ?? "",
      last_pull_error: message,
      last_pull_error_at: new Date().toISOString(),
    });
  } catch (metaErr) {
    logger.error("sync:pull-error", `No se pudo registrar el error de pull de ${table}`, metaErr);
  }
}

/** Tablas cuyo pull automático viene fallando (para la consola de sync). */
export async function getFailingPullTables(): Promise<
  { table: string; tableLabel: string; error: string; since: string }[]
> {
  try {
    const rows = await db.sync_meta.toArray();
    return rows
      .filter((r) => r.last_pull_error)
      .map((r) => ({
        table: r.table_name,
        tableLabel: tableLabel(r.table_name),
        error: r.last_pull_error as string,
        since: r.last_pull_error_at ?? "",
      }));
  } catch (err) {
    logger.error("sync:pull-error", "No se pudieron leer las tablas con error de descarga", err);
    return [];
  }
}

// ─── Diagnóstico de registros (errores y pendientes) ───

export interface SyncRecordPreview {
  table: string;
  tableLabel: string;
  id: string;
  preview: string;
  /**
   * "pending": en cola normal, aún no se intentó o espera su próximo
   * ciclo de sync. "error": recuperable por el ciclo automático —
   * `retryErrorRecords()` lo vuelve a poner en "pending". "failed": agotó
   * `MAX_ATTEMPTS` o tuvo un error permanente (ver sync-retry.ts) — es
   * terminal, solo se reintenta manualmente con `retryRecord(table, id)`.
   */
  status: "pending" | "error" | "failed";
  /** Intentos consumidos, si el registro tiene fila en `sync_retry` */
  attempts?: number;
  /** Próximo intento automático programado, si aplica */
  nextAttemptAt?: string;
  /** Mensaje del último intento fallido (`sync_retry.last_error`), si lo hay */
  lastError?: string;
}

/** Alias retrocompatible — `getErrorRecords()` sigue devolviendo este tipo. */
export type ErrorRecord = SyncRecordPreview;

/** Arma el preview de un registro (tabla + retry info) para error/pending lists */
async function buildRecordPreview(
  localTable: string,
  rec: SyncableRecord
): Promise<SyncRecordPreview> {
  const id = (rec.id as string) ?? "";
  const retry = await db.sync_retry.get([localTable, id]);
  return {
    table: localTable,
    tableLabel: tableLabel(localTable),
    id,
    preview: String(
      rec.nombre_cliente ?? rec.nombre ?? rec.nombre_sede ?? rec.codigo ?? id.slice(0, 8)
    ),
    status: rec.sync_status as "pending" | "error" | "failed",
    attempts: retry?.attempts,
    nextAttemptAt: retry?.next_attempt_at,
    lastError: retry?.last_error,
  };
}

export async function getErrorRecords(): Promise<ErrorRecord[]> {
  const results: ErrorRecord[] = [];

  for (const table of SYNC_TABLES) {
    try {
      const dexieTable = getDexieTable(table.local);
      if (!dexieTable) continue;

      const errored = await dexieTable.where("sync_status").anyOf(["error", "failed"]).toArray();
      for (const rec of errored) {
        results.push(await buildRecordPreview(table.local, rec));
      }
    } catch (err) {
      // Caso esperado: tablas maestras (departamentos, municipios, etc.) no
      // tienen índice `sync_status` y Dexie lanza al hacer `.where(...)`
      // sobre él — se ignora. Pero cualquier otro error de Dexie (cuota
      // excedida, DB corrupta) también cae acá, así que se loguea siempre
      // en vez de tragarlo en silencio (ver CLAUDE.md: nunca catch vacíos
      // en el sync engine).
      logger.warn("sync:queue", `No se pudo leer sync_status de ${table.local}`, err);
    }
  }

  return results;
}

/**
 * Registros en cola normal de sincronización (`sync_status === "pending"`).
 * Mismo shape que `getErrorRecords()` — no fallaron, solo esperan su turno
 * (o su `next_attempt_at` si ya tuvieron un intento previo fallido antes
 * de volver a "pending" vía `retryErrorRecords()`).
 */
export async function getPendingRecords(): Promise<SyncRecordPreview[]> {
  const results: SyncRecordPreview[] = [];

  for (const table of SYNC_TABLES) {
    try {
      const dexieTable = getDexieTable(table.local);
      if (!dexieTable) continue;

      const pending = await dexieTable.where("sync_status").equals("pending").toArray();
      for (const rec of pending) {
        results.push(await buildRecordPreview(table.local, rec));
      }
    } catch (err) {
      // Caso esperado: tablas maestras (departamentos, municipios, etc.) no
      // tienen índice `sync_status` y Dexie lanza al hacer `.where(...)`
      // sobre él — se ignora. Pero cualquier otro error de Dexie (cuota
      // excedida, DB corrupta) también cae acá, así que se loguea siempre
      // en vez de tragarlo en silencio (ver CLAUDE.md: nunca catch vacíos
      // en el sync engine).
      logger.warn("sync:queue", `No se pudo leer sync_status de ${table.local}`, err);
    }
  }

  return results;
}

export async function retryErrorRecords(): Promise<number> {
  let count = 0;
  for (const table of SYNC_TABLES) {
    try {
      const dexieTable = getDexieTable(table.local);
      if (!dexieTable) continue;

      // "error" es un estado legacy que hoy nada setea; "failed" es el
      // estado terminal real (agotó MAX_ATTEMPTS o error permanente). Ambos
      // vuelven a "pending" Y se les borra la fila de sync_retry para que
      // el backoff arranque limpio — si no, el próximo push los volvería a
      // marcar "failed" de inmediato.
      const stuck = await dexieTable.where("sync_status").anyOf(["error", "failed"]).toArray();
      for (const rec of stuck) {
        const id = rec.id as string;
        await db.sync_retry.delete([table.local, id]);
        await dexieTable.update(id, { sync_status: "pending" as SyncStatus });
        count++;
      }
    } catch (err) {
      // Caso esperado: tablas maestras (departamentos, municipios, etc.) no
      // tienen índice `sync_status` y Dexie lanza al hacer `.where(...)`
      // sobre él — se ignora. Pero cualquier otro error de Dexie (cuota
      // excedida, DB corrupta) también cae acá, así que se loguea siempre
      // en vez de tragarlo en silencio (ver CLAUDE.md: nunca catch vacíos
      // en el sync engine).
      logger.warn("sync:queue", `No se pudo leer sync_status de ${table.local}`, err);
    }
  }
  return count;
}

// ─── Contadores globales de pendientes/errores ───

/**
 * Cuenta, entre todas las `SYNC_TABLES`, cuántos registros están en
 * `sync_status="pending"` y cuántos en `"error"` o `"failed"` (juntos,
 * en `errorCount`). Usa `.count()` indexado de Dexie — nunca
 * `.toArray().length` — para no traer los registros completos solo
 * para contarlos. Base de `useSyncCounters()` (indicador global en la
 * UI) y reutilizable para diagnóstico fuera de React.
 */
export async function countSyncStatuses(): Promise<{ pendingCount: number; errorCount: number }> {
  let pendingCount = 0;
  let errorCount = 0;

  for (const table of SYNC_TABLES) {
    try {
      const dexieTable = getDexieTable(table.local);
      if (!dexieTable) continue;

      pendingCount += await dexieTable.where("sync_status").equals("pending").count();
      errorCount += await dexieTable.where("sync_status").equals("error").count();
      errorCount += await dexieTable.where("sync_status").equals("failed").count();
    } catch (err) {
      logger.error("sync:counters", `Error contando registros en ${table.local}`, err);
    }
  }

  return { pendingCount, errorCount };
}

// ─── Estado de conectividad ───

export async function checkSyncStatus(): Promise<{
  online: boolean;
  authenticated: boolean;
  pendingCount: number;
  errorCount: number;
}> {
  const online = navigator.onLine;

  let authenticated = false;
  if (online) {
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      authenticated = !!user;
    } catch (err) {
      logger.warn("sync:status", "No se pudo verificar sesión (posiblemente offline)", err);
    }
  }

  const { pendingCount, errorCount } = await countSyncStatuses();

  return { online, authenticated, pendingCount, errorCount };
}
