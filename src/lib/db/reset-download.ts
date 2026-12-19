// Descarga inmediata tras "Resetear datos locales" (#275).
//
// Después de borrar el IndexedDB la app recarga con Dexie vacío; sin esto el
// sidebar quedaba vacío hasta el próximo fullSync (auto cada 5 min). La
// bandera sobrevive al reload en localStorage (el borrado de IndexedDB no la
// toca); db-provider la consume al abrir y corre fullSync. Mientras tanto el
// sidebar muestra "Descargando datos del servidor…" vía el store de abajo.

import { logger } from "@/lib/logger";

const FLAG_KEY = "eyc:reset-download-pending";

let downloading = false;
const listeners = new Set<() => void>();

function setDownloading(value: boolean) {
  downloading = value;
  listeners.forEach((l) => l());
}

export function markResetDownloadPending(): void {
  try {
    window.localStorage.setItem(FLAG_KEY, "1");
  } catch (err) {
    logger.warn("reset-download", "No se pudo marcar la descarga pendiente", err);
  }
}

export function hasResetDownloadPending(): boolean {
  try {
    return window.localStorage.getItem(FLAG_KEY) === "1";
  } catch (err) {
    logger.warn("reset-download", "No se pudo leer la bandera de descarga pendiente", err);
    return false;
  }
}

function clearResetDownloadPending(): void {
  try {
    window.localStorage.removeItem(FLAG_KEY);
  } catch (err) {
    logger.warn("reset-download", "No se pudo limpiar la bandera de descarga pendiente", err);
  }
}

export function subscribeResetDownload(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getResetDownloadSnapshot(): boolean {
  return downloading;
}

/**
 * Si hay una descarga pendiente tras un reset, la corre (fullSync) y limpia la
 * bandera. Nunca lanza: si falla (p. ej. sin red) lo deja en el log y el
 * ciclo automático reintenta. Devuelve true si había algo que descargar.
 */
export async function runPendingResetDownload(): Promise<boolean> {
  if (!hasResetDownloadPending()) return false;
  clearResetDownloadPending();
  setDownloading(true);
  try {
    // Import dinámico: recovery.ts importa este módulo y no debe arrastrar
    // el cliente Supabase (ni su validación de env) solo para marcar la bandera.
    const { fullSync } = await import("@/lib/supabase/sync-engine");
    await fullSync();
  } catch (err) {
    logger.error("reset-download", "La descarga posterior al reset falló", err);
  } finally {
    setDownloading(false);
  }
  return true;
}
