import QRCode from "qrcode";
import { db } from "@/lib/db";
import { createClient } from "@/lib/supabase/client";
import { generarPreInforme } from "@/lib/pdf/generar-pre-informe";
import { updateAndSync } from "@/lib/supabase/sync-engine";
import { logger } from "@/lib/logger";
import { obtenerPlantillaVigente } from "@/lib/plantillas/resolver";
import { TIPO_INFORME_SIN_EQUIPO } from "@/lib/pdf/adaptadores-pdf";
import { resolverConceptoReferencia28 } from "@/lib/workflow/concepto-referencia-28";

// ============================================================
//  Publicación de la versión oficial de un informe:
//  genera el PDF final (con QR de verificación embebido), calcula
//  su hash SHA-256 y lo sube a Supabase Storage. Es el artefacto
//  inmutable contra el que se puede verificar cualquier copia.
// ============================================================

async function hashBlob(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface ResultadoPublicacion {
  success: boolean;
  error?: string;
  /**
   * #271: la versión ya tenía PDF oficial (localmente o en Storage). No es un
   * error: no se generó ni se subió nada y el PDF existente queda intacto.
   */
  alreadyPublished?: boolean;
}

const YA_PUBLICADA: ResultadoPublicacion = { success: true, alreadyPublished: true };

/** Storage responde 409 / "Duplicate" cuando el objeto ya existe (upsert:false). */
function esArchivoExistente(error: {
  message?: string;
  statusCode?: string | number;
  error?: string;
}) {
  return (
    String(error.statusCode ?? "") === "409" ||
    error.error === "Duplicate" ||
    /already exists/i.test(error.message ?? "")
  );
}

/**
 * Genera y publica la versión oficial (PDF con QR + hash en Storage) del
 * informe de una visita ya aprobada. No lanza si falla — la transición de
 * estado ya ocurrió; el llamador decide si avisa al usuario y permite
 * reintentar (ver botón "Publicar versión oficial" en informes/[id]).
 *
 * #271: el PDF oficial es inmutable. Si la versión actual ya tiene
 * `pdf_hash` o `pdf_url`, o el archivo ya existe en Storage, devuelve
 * `{ success: true, alreadyPublished: true }` sin generar ni subir nada.
 */
export async function publicarVersionOficial(
  informeId: string,
  visitaId: string,
  usuarioGeneradorId?: string
): Promise<ResultadoPublicacion> {
  try {
    const informe = await db.informes.get(informeId);
    if (!informe) return { success: false, error: "Informe no encontrado" };

    const versionPrevia = await buscarVersionActual(informeId, informe.version_actual);
    if (versionPrevia?.pdf_hash || versionPrevia?.pdf_url) return YA_PUBLICADA;

    const qrUrl = `${window.location.origin}/verificar/${informe.qr_token}`;
    const qrDataUrl = await QRCode.toDataURL(qrUrl, { errorCorrectionLevel: "M" });

    // #196: la plantilla se resuelve aquí (y no dentro del generador) para
    // registrar en la versión oficial exactamente la que se imprimió.
    const visita = await db.visitas.get(visitaId);
    const equipo = visita?.equipo_id ? await db.equipos.get(visita.equipo_id) : undefined;
    const plantilla = await obtenerPlantillaVigente(
      equipo?.tipo_equipo ?? TIPO_INFORME_SIN_EQUIPO,
      equipo?.tipo_instalacion ?? "fijo"
    );

    // 2.8 "Referencia": una versión nueva (aprobación / re-aprobación) usa la
    // lógica nueva; el reintento de una versión emitida antes del corte, no.
    const conceptoReferencia28 = await resolverConceptoReferencia28(visitaId);

    const blob = await generarPreInforme(visitaId, {
      qrDataUrl,
      usuarioGeneradorId,
      plantilla,
      conceptoReferencia28,
    });
    if (!blob) return { success: false, error: "No se pudo generar el PDF" };

    const hash = await hashBlob(blob);
    const path = `${informeId}/v${informe.version_actual}.pdf`;

    const supabase = createClient();
    const { error: uploadError } = await supabase.storage.from("informes").upload(path, blob, {
      upsert: false,
      contentType: "application/pdf",
    });
    if (uploadError && esArchivoExistente(uploadError)) {
      logger.warn("publicar-informe", `El PDF ${path} ya existe en Storage; no se sobrescribe`);
      return YA_PUBLICADA;
    }
    if (uploadError) {
      logger.error("publicar-informe", "Error subiendo PDF oficial a Storage", uploadError);
      return { success: false, error: uploadError.message };
    }

    const version = await buscarVersionActual(informeId, informe.version_actual);
    if (version?.id) {
      await updateAndSync("informe_versiones", version.id, {
        pdf_url: path,
        pdf_hash: hash,
        plantilla_version_id: plantilla.plantillaId,
      });
    }
    if (!informe.qr_url) {
      await updateAndSync("informes", informeId, { qr_url: qrUrl });
    }

    return { success: true };
  } catch (err) {
    logger.error("publicar-informe", "Error publicando versión oficial", err);
    return { success: false, error: err instanceof Error ? err.message : "Error desconocido" };
  }
}

function buscarVersionActual(informeId: string, numeroVersion: number) {
  return db.informe_versiones
    .where("informe_id")
    .equals(informeId)
    .and((v) => v.numero_version === numeroVersion)
    .first();
}
