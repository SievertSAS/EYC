import { db } from "@/lib/db";
import { tipoDePaquete, type Informe, type InformeVersion } from "@/lib/db/types";
import { randomUUID } from "@/lib/uuid";
import { fechasDelInforme } from "@/lib/fecha-informe";
import { pushSingle } from "@/lib/supabase/sync-engine";
import { getPackage } from "@/lib/equipos/registry";
import type { ConceptoGeneral } from "@/lib/equipos/types";

// ============================================================
//  Servicio de creación de informes
//  Se ejecuta automáticamente cuando una visita es aprobada
// ============================================================

/** Largo máximo del motivo de reapertura copiado a `descripcion_cambio`. */
const MAX_MOTIVO_DESCRIPCION = 200;

/**
 * #271: motivo de la versión nueva según cómo volvió la visita a captura. El
 * estado del informe ("correccion_fisica" = reabierta por el coordinador) se
 * fija al reabrir y viaja por sync, así sirve en otro dispositivo. El motivo
 * escrito es el `observaciones_revision` de la visita (el último registrado).
 */
function motivoNuevaVersion(
  estadoInforme: Informe["estado"],
  observaciones: string | undefined | null
): Pick<InformeVersion, "motivo_cambio" | "descripcion_cambio"> {
  if (estadoInforme !== "correccion_fisica") {
    return {
      motivo_cambio: "correccion_cliente",
      descripcion_cambio: "Nueva versión tras ajustes solicitados por el cliente",
    };
  }
  const texto = (observaciones ?? "").trim().replace(/\s+/g, " ");
  const motivo =
    texto.length > MAX_MOTIVO_DESCRIPCION
      ? `${texto.slice(0, MAX_MOTIVO_DESCRIPCION - 1).trimEnd()}…`
      : texto;
  return {
    motivo_cambio: "correccion_fisico",
    descripcion_cambio: motivo
      ? `Nueva versión tras reabrir la visita: ${motivo}`
      : "Nueva versión tras reabrir la visita",
  };
}

/**
 * Genera el número secuencial del informe.
 * Formato: EYC-{AÑO}-{SEQ} (ej: EYC-2026-001)
 */
async function generarNumeroInforme(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `EYC-${year}-`;

  // Buscar el último informe del año
  const informesDelAnio = await db.informes.where("numero_informe").startsWith(prefix).toArray();

  const maxSeq = informesDelAnio.reduce((max, inf) => {
    const parts = inf.numero_informe.split("-");
    const seq = parseInt(parts[2] ?? "0", 10);
    return seq > max ? seq : max;
  }, 0);

  const nextSeq = String(maxSeq + 1).padStart(3, "0");
  return `${prefix}${nextSeq}`;
}

/**
 * Determina el concepto general basado en los resultados de las pruebas.
 * Si CUALQUIER prueba es NO_FAVORABLE, el concepto general es NO_FAVORABLE.
 * CONDICIONADO (#267) solo sale de los hooks de paquete (prueba "no
 * ejecutada"); el flujo legacy no tiene ese override.
 *
 * Un paquete con hook `evaluarConceptoGeneral` evalúa con sus propias tablas
 * (#153: CONVENCIONAL no usa `prueba_resultados`, que para él está vacía).
 * Sin hook o sin paquete → flujo legacy.
 */
async function determinarConceptoGeneral(visitaId: string): Promise<ConceptoGeneral> {
  const visita = await db.visitas.get(visitaId);
  const equipo = visita?.equipo_id ? await db.equipos.get(visita.equipo_id) : undefined;

  const tipo = tipoDePaquete(equipo);
  const pkg = tipo ? getPackage(tipo) : undefined;
  if (pkg?.evaluarConceptoGeneral) return pkg.evaluarConceptoGeneral(visitaId);

  const pruebas = await db.prueba_resultados.where("visita_id").equals(visitaId).toArray();
  const hayNoFavorable = pruebas.some((p) => p.concepto === "NO_FAVORABLE");
  return hayNoFavorable ? "NO_FAVORABLE" : "FAVORABLE";
}

/**
 * Crea un informe y su primera versión a partir de una visita aprobada.
 * Si la visita ya tenía un informe (re-aprobación tras una corrección
 * solicitada por el cliente), en vez de crear uno nuevo agrega una versión
 * adicional sobre el mismo número de informe — así se conserva la
 * trazabilidad completa en la hoja de vida del equipo.
 *
 * @param visitaId - ID de la visita aprobada
 * @param ingenieroId - ID del ingeniero que aprobó
 * @param tecnicoId - ID del técnico que ejecutó la visita
 * @returns El informe (creado o actualizado)
 */
export async function crearInformeDesdeVisita(
  visitaId: string,
  ingenieroId: string,
  tecnicoId: string
): Promise<Informe> {
  const visita = await db.visitas.get(visitaId);
  if (!visita) throw new Error("Visita no encontrada");

  const now = new Date();
  // La fecha del informe es siempre la de la visita (también en re-aprobaciones);
  // lo que cambia con cada versión es `fecha_generacion`.
  const { fechaEmision, fechaVencimiento } = fechasDelInforme(visita.fecha_visita, now);
  const conceptoGeneral = await determinarConceptoGeneral(visitaId);

  const existente = await db.informes.where("visita_id").equals(visitaId).first();

  if (existente?.id) {
    // Re-aprobación tras corrección (cliente o reapertura): nueva versión, mismo informe
    const nuevaVersionNum = existente.version_actual + 1;
    const { motivo_cambio, descripcion_cambio } = motivoNuevaVersion(
      existente.estado,
      visita.observaciones_revision
    );
    await db.informes.update(existente.id, {
      version_actual: nuevaVersionNum,
      concepto_general: conceptoGeneral,
      fecha_emision: fechaEmision,
      fecha_vencimiento: fechaVencimiento,
      estado: "aprobado",
      sync_status: "pending",
      last_modified: now.toISOString(),
    });

    const version: InformeVersion = {
      id: randomUUID(),
      informe_id: existente.id,
      numero_version: nuevaVersionNum,
      motivo_cambio,
      descripcion_cambio,
      generado_por_id: tecnicoId,
      revisado_por_id: ingenieroId,
      fecha_generacion: now.toISOString(),
      fecha_revision: now.toISOString(),
      fecha_aprobacion: now.toISOString(),
      estado: "aprobado",
      creado_en: now.toISOString(),
      sync_status: "pending",
      last_modified: now.toISOString(),
    };
    await db.informe_versiones.add(version);

    // Orden importa: informe_versiones.informe_id referencia informes.id (FK) —
    // el informe (padre) tiene que existir en el servidor antes que su versión.
    await pushSingle("informes", existente.id);
    await pushSingle("informe_versiones", version.id!);

    return { ...existente, version_actual: nuevaVersionNum, concepto_general: conceptoGeneral };
  }

  const numeroInforme = await generarNumeroInforme();

  const informe: Informe = {
    id: randomUUID(),
    visita_id: visitaId,
    equipo_id: visita.equipo_id!,
    ubicacion_id: visita.ubicacion_id!,
    numero_informe: numeroInforme,
    version_actual: 1,
    concepto_general: conceptoGeneral,
    qr_token: crypto.randomUUID(),
    fecha_emision: fechaEmision,
    fecha_vencimiento: fechaVencimiento,
    estado: "aprobado",
    creado_en: now.toISOString(),
    sync_status: "pending",
    last_modified: now.toISOString(),
  };

  const informeId = await db.informes.add(informe);

  // Crear la primera versión
  const version: InformeVersion = {
    id: randomUUID(),
    informe_id: informeId as string,
    numero_version: 1,
    motivo_cambio: "emision_inicial",
    descripcion_cambio: "Emisión inicial del informe",
    generado_por_id: tecnicoId,
    revisado_por_id: ingenieroId,
    fecha_generacion: now.toISOString(),
    fecha_revision: now.toISOString(),
    fecha_aprobacion: now.toISOString(),
    estado: "aprobado",
    creado_en: now.toISOString(),
    sync_status: "pending",
    last_modified: now.toISOString(),
  };

  await db.informe_versiones.add(version);

  // Orden importa: informe_versiones.informe_id referencia informes.id (FK) —
  // el informe (padre) tiene que existir en el servidor antes que su versión.
  await pushSingle("informes", informeId as string);
  await pushSingle("informe_versiones", version.id!);

  return { ...informe, id: informeId as string };
}
