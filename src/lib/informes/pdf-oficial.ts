import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { resumirInformeVisita } from "./estado-informe-visita";

// ============================================================
//  #271 — PDF oficial guardado
//
//  Con la visita aprobada o enviada no se genera ningún PDF: se abre el
//  archivo publicado por `publicarVersionOficial` (bucket privado `informes`,
//  ruta en `informe_versiones.pdf_url`) con una URL firmada, igual que la
//  página pública /verificar/[token]. La política `informes_auth_select`
//  (migración 046) permite la lectura a cualquier autenticado.
// ============================================================

export const ERROR_PDF_OFFLINE = "Necesitas conexión para descargar el PDF oficial";
export const ERROR_PDF_PENDIENTE = "El PDF oficial de esta versión aún no se ha publicado";

/** Vigencia de la URL firmada (segundos): basta para abrir o descargar el archivo. */
const VIGENCIA_URL_FIRMADA = 300;

export type ResultadoPdfOficial =
  | { ok: true; url: string }
  | { ok: false; motivo: "sin_pdf" | "offline" | "error"; error: string };

/** URL firmada del PDF oficial guardado en `ruta` (la `pdf_url` de la versión). */
export async function obtenerUrlPdfOficial(
  ruta: string | null | undefined
): Promise<ResultadoPdfOficial> {
  if (!ruta) return { ok: false, motivo: "sin_pdf", error: ERROR_PDF_PENDIENTE };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { ok: false, motivo: "offline", error: ERROR_PDF_OFFLINE };
  }
  try {
    // Import dinámico: no cargar el cliente Supabase (ni validar env) al
    // importar los módulos de captura que muestran este botón.
    const { createClient } = await import("@/lib/supabase/client");
    const { data, error } = await createClient()
      .storage.from("informes")
      .createSignedUrl(ruta, VIGENCIA_URL_FIRMADA);
    if (error || !data?.signedUrl) {
      logger.error("pdf-oficial", `No se pudo firmar la URL del PDF oficial ${ruta}`, error);
      return { ok: false, motivo: "error", error: error?.message ?? "No se pudo abrir el PDF" };
    }
    return { ok: true, url: data.signedUrl };
  } catch (err) {
    logger.error("pdf-oficial", `Error obteniendo el PDF oficial ${ruta}`, err);
    return {
      ok: false,
      motivo: "error",
      error: err instanceof Error ? err.message : "No se pudo abrir el PDF",
    };
  }
}

/** PDF oficial de la versión ACTUAL del informe de una visita (datos locales). */
export async function obtenerPdfOficialDeVisita(visitaId: string): Promise<ResultadoPdfOficial> {
  const informes = await db.informes.where("visita_id").equals(visitaId).toArray();
  const ids = informes.map((i) => i.id!).filter(Boolean);
  const versiones = ids.length
    ? await db.informe_versiones.where("informe_id").anyOf(ids).toArray()
    : [];
  const { versionActual } = resumirInformeVisita(informes, versiones);
  return obtenerUrlPdfOficial(versionActual?.pdf_url);
}
