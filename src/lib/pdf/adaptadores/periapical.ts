// Adaptador PDF del paquete PERIAPICAL (fijo/portátil y el legacy PERIAPICAL_PORTATIL). Se carga con
// import() dinámico desde `adaptadores-pdf.ts`; nunca importa jsPDF. El render
// vive en `generar-informe-periapical.ts` (también dinámico).
import { resolverFirmanteGeneracion } from "../firmante-generacion";
import { db } from "@/lib/db";
import { CONFIGURACION_INFORME_ID, esPeriapicalPortatil, type Equipo } from "@/lib/db/types";
import {
  CATALOGO_SECCIONES_PERI,
  CATALOGO_SECCIONES_PERI_PORTATIL,
} from "@/lib/equipos/periapical/informe-secciones";
import { cargarTablasPeri } from "@/lib/equipos/periapical/evaluacion";
import type { PeriEvidencia, PeriInformeSeccion } from "@/lib/equipos/periapical/db/types";
import { logger } from "@/lib/logger";
import { cargarContactosVisita } from "@/lib/contactos/contactos-visita";
import { descargarEvidencia } from "@/lib/supabase/storage";
import { reducirParaPdf } from "@/lib/pdf/imagen-pdf";
import type { DatosPeriapical, EvidenciaPdf, IdentificacionPdf } from "../datos-periapical";

export const formato = "periapical" as const;

/** Excluye filas soft-deleted (#51). */
const vivo = (r: { deleted_at?: string | null }): boolean => !r.deleted_at;

function blobADataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("FileReader"));
    reader.readAsDataURL(blob);
  });
}

/**
 * Evidencia -> data URL + dimensiones. El blob local solo existe en el
 * dispositivo que capturó la foto; en otro hay que bajarla del bucket. Una
 * imagen que no se puede resolver se omite (el informe sigue sin ella).
 */
async function resolverEvidencia(ev: PeriEvidencia): Promise<EvidenciaPdf | undefined> {
  try {
    const original =
      ev.blob_local instanceof Blob ? ev.blob_local : await descargarEvidencia(ev.url_storage);
    if (!original) return undefined;
    const blob = await reducirParaPdf(original);
    const bitmap = await createImageBitmap(blob);
    const dataUrl = await blobADataUrl(blob);
    return {
      prueba_codigo: ev.prueba_codigo,
      slot: ev.slot,
      descripcion: ev.descripcion,
      dataUrl,
      width: bitmap.width,
      height: bitmap.height,
    };
  } catch (err) {
    logger.warn("pdf", `No se pudo resolver la evidencia ${ev.prueba_codigo}/${ev.slot}`, err);
    return undefined;
  }
}

/**
 * Foto de identificación del equipo -> data URL. Mismo criterio que las
 * evidencias: el blob local solo existe en el dispositivo que la capturó. Sin
 * foto utilizable devuelve `undefined` (se imprime solo el rótulo).
 */
async function resolverDataUrlIdentificacion(
  blobLocal: Blob | null | undefined,
  urlStorage: string | null | undefined
): Promise<string | undefined> {
  try {
    const original = blobLocal instanceof Blob ? blobLocal : await descargarEvidencia(urlStorage);
    if (!original) return undefined;
    return await blobADataUrl(await reducirParaPdf(original));
  } catch (err) {
    logger.warn("pdf", "No se pudo resolver la foto de identificación del equipo", err);
    return undefined;
  }
}

/** Recopila los datos del informe PERIAPICAL de una visita (solo lectura de Dexie). */
export async function recopilarDatos(
  visitaId: string,
  equipoDado: Equipo | undefined,
  opts?: { usuarioGeneradorId?: string }
): Promise<DatosPeriapical> {
  const visita = await db.visitas.get(visitaId);
  if (!visita) throw new Error(`Visita ${visitaId} no encontrada para el informe PERIAPICAL`);

  const equipo =
    equipoDado ?? (visita.equipo_id ? await db.equipos.get(visita.equipo_id) : undefined);
  const informe = await db.informes.where("visita_id").equals(visitaId).first();
  const ubicacion = visita.ubicacion_id
    ? await db.ubicaciones_rx.get(visita.ubicacion_id)
    : undefined;
  const solicitud = await db.solicitudes.get(visita.solicitud_id);
  const cliente = solicitud ? await db.clientes.get(solicitud.cliente_id) : undefined;
  const sede = ubicacion?.sede_id ? await db.sedes.get(ubicacion.sede_id) : undefined;
  // #263: contactos enlazados a la visita (respaldo a la regla de antes si la
  // fila local aún no trae los enlaces); sin borrados.
  const { contactosCliente: contactos, porCargo: contactosVisita } = await cargarContactosVisita(
    visita,
    cliente?.id
  );
  const responsableVisita = contactosVisita.responsable_visita;

  const equipoId = visita.equipo_id;
  const [tubos, filasIdentificaciones, sala] = await Promise.all([
    equipoId
      ? db.tubos.where("equipo_id").equals(equipoId).filter(vivo).toArray()
      : Promise.resolve([]),
    equipoId
      ? db.equipo_identificaciones.where("equipo_id").equals(equipoId).filter(vivo).toArray()
      : Promise.resolve([]),
    visita.ubicacion_id
      ? db.sala_dimensiones.where("ubicacion_id").equals(visita.ubicacion_id).first()
      : Promise.resolve(undefined),
  ]);
  const identificaciones: IdentificacionPdf[] = await Promise.all(
    [...filasIdentificaciones]
      .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
      .map(async (r) => ({
        subtabla: r.subtabla ?? "otra",
        ref_id: r.ref_id,
        nombre: r.nombre?.trim() || "Identificación",
        dataUrl: await resolverDataUrlIdentificacion(r.blob_local, r.url_storage),
      }))
  );

  const [tablas, filasSecciones, evidenciasRaw, configuracionInforme, responsableGeneracion] =
    await Promise.all([
      cargarTablasPeri(visitaId),
      db.conv_informe_secciones.where("visita_id").equals(visitaId).filter(vivo).toArray(),
      db.conv_evidencias.where("visita_id").equals(visitaId).filter(vivo).toArray(),
      db.configuracion_informe.get(CONFIGURACION_INFORME_ID),
      resolverFirmanteGeneracion(visita, opts?.usuarioGeneradorId),
    ]);

  const secciones = new Map<string, PeriInformeSeccion>(
    filasSecciones.map((f) => [f.prueba_codigo, f])
  );
  const resueltas = await Promise.all(evidenciasRaw.map(resolverEvidencia));
  const evidencias = resueltas.filter((e): e is EvidenciaPdf => e !== undefined);

  return {
    visita,
    equipo,
    informe,
    cliente,
    sede,
    ubicacion,
    contactos,
    contactosVisita,
    responsableVisita,
    tablas,
    // #295: la variante portátil se resuelve por tipo de instalación (o el legacy).
    catalogo: esPeriapicalPortatil(equipo)
      ? CATALOGO_SECCIONES_PERI_PORTATIL
      : CATALOGO_SECCIONES_PERI,
    secciones,
    evidencias,
    tubos,
    identificaciones,
    sala,
    configuracionInforme,
    responsableGeneracion,
  };
}
