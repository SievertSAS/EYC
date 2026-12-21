import { db } from "@/lib/db";
import { randomUUID } from "@/lib/uuid";
import { logger } from "@/lib/logger";
import type { VisitaEjecucion, PruebaResultado, GrupoResultado, Solicitud } from "@/lib/db/types";
import { hasPackage, getPackage, assertCanCreateVisitFor, NoPackageError } from "@/lib/equipos";
import { enlacesContactosIniciales } from "@/lib/contactos/contactos-visita";

// ============================================================
//  Servicio de creación de visitas
//  Crea VisitaEjecucion + auto-genera PruebaResultado
//  para cada PruebaDefinicion aplicable al tipo de equipo.
// ============================================================

interface CrearVisitaResult {
  success: boolean;
  visitaId?: string;
  pruebasCreadas?: number;
  gruposCreados?: number;
  error?: string;
}

/**
 * Crea una visita desde una solicitud y auto-genera las pruebas aplicables.
 *
 * @param solicitudId - ID de la solicitud origen
 * @param equipoId - ID del equipo a intervenir (de la ubicación de la solicitud)
 */
export async function crearVisitaDesdeSolicitud(
  solicitudId: string,
  equipoId: string
): Promise<CrearVisitaResult> {
  try {
    const solicitud = await db.solicitudes.get(solicitudId);
    if (!solicitud) return { success: false, error: "Solicitud no encontrada" };
    if (solicitud.pipeline_estado === "cancelada") {
      return { success: false, error: "La solicitud está cancelada" };
    }

    const equipo = await db.equipos.get(equipoId);
    if (!equipo) return { success: false, error: "Equipo no encontrado" };

    // #7: solo se pueden crear visitas de tipos con paquete definido (hoy
    // solo CONVENCIONAL). Una visita de otro tipo nunca podría pasar el gate
    // de completitud — ver docs/modules/06-grupos-registry.md.
    if (equipo.tipo_equipo) {
      assertCanCreateVisitFor(equipo.tipo_equipo);
    }

    const now = new Date().toISOString();

    // #263: la visita nace con sus contactos por cargo enlazados (regla del
    // backfill de la 061); después se cambian solo desde su Información General.
    const contactosCliente = await db.contactos
      .where("cliente_id")
      .equals(solicitud.cliente_id)
      .toArray();

    // Crear la visita
    const visita: VisitaEjecucion = {
      id: randomUUID(),
      solicitud_id: solicitudId,
      equipo_id: equipoId,
      ubicacion_id: equipo.ubicacion_id,
      tecnico_id: solicitud.tecnico_asignado_id,
      estado_visita: "asignada",
      fecha_visita: solicitud.fecha_estimada_visita,
      ...enlacesContactosIniciales(contactosCliente),
      sync_status: "pending",
      last_modified: now,
      creado_en: now,
    };

    let visitaId: string;
    let pruebasCreadas = 0;
    let gruposCreados = 0;

    await db.transaction(
      "rw",
      [
        db.visitas,
        db.prueba_resultados,
        db.grupo_resultados,
        db.grupo_pruebas,
        db.solicitudes,
        db.prueba_definiciones,
      ],
      async () => {
        // #6: usar el id que ya tiene `visita` (no regenerar otro).
        visitaId = (await db.visitas.add(visita)) as string;

        if (equipo.tipo_equipo) {
          const usarPaquete = hasPackage(equipo.tipo_equipo);

          if (usarPaquete) {
            // ─── Ruta nueva: pruebas agrupadas ───
            const grupos = await db.grupo_pruebas
              .where("tipo_equipo")
              .equals(equipo.tipo_equipo)
              .sortBy("orden");

            for (const grupo of grupos) {
              // Crear GrupoResultado
              const grupoResultadoId = (await db.grupo_resultados.add({
                id: randomUUID(),
                visita_id: visitaId!,
                grupo_id: grupo.id!,
                equipo_id: equipoId,
                mediciones_json: [],
                imagenes: [],
                completado: false,
                sync_status: "pending",
                last_modified: now,
                creado_en: now,
              } as GrupoResultado)) as string;
              gruposCreados++;

              // Crear PruebaResultado para cada prueba del grupo
              const definiciones = await db.prueba_definiciones
                .where("grupo_id")
                .equals(grupo.id!)
                .sortBy("orden_en_grupo");

              for (const def of definiciones) {
                await db.prueba_resultados.add({
                  id: randomUUID(),
                  visita_id: visitaId!,
                  prueba_definicion_id: def.id!,
                  equipo_id: equipoId,
                  grupo_resultado_id: grupoResultadoId,
                  completado: false,
                  sync_status: "pending",
                  last_modified: now,
                  creado_en: now,
                } as PruebaResultado);
                pruebasCreadas++;
              }
            }
          } else {
            // ─── Ruta legacy: pruebas genéricas sin grupo ───
            const definiciones = await db.prueba_definiciones
              .filter(
                (def) =>
                  def.activa &&
                  !def.grupo_id &&
                  def.tipos_equipo_aplicables.includes(equipo.tipo_equipo!)
              )
              .toArray();

            definiciones.sort((a, b) => (a.orden_sugerido ?? 999) - (b.orden_sugerido ?? 999));

            for (const def of definiciones) {
              await db.prueba_resultados.add({
                id: randomUUID(),
                visita_id: visitaId!,
                prueba_definicion_id: def.id!,
                equipo_id: equipoId,
                completado: false,
                sync_status: "pending",
                last_modified: now,
                creado_en: now,
              } as PruebaResultado);
              pruebasCreadas++;
            }
          }
        }

        // Actualizar pipeline de la solicitud
        await db.solicitudes.update(solicitudId, {
          pipeline_estado: "programacion" as Solicitud["pipeline_estado"],
          sync_status: "pending" as Solicitud["sync_status"],
          last_modified: now,
        });
      }
    );

    // #6: una visita con paquete pero SIN pruebas generadas nace rota — casi
    // siempre porque el catálogo agrupado (grupo_pruebas) no se sembró
    // (seedFromPackage está comentado, ver issue #36). No se falla la
    // creación, pero se registra para no perder el rastro.
    if (
      equipo.tipo_equipo &&
      hasPackage(equipo.tipo_equipo) &&
      !getPackage(equipo.tipo_equipo)?.pruebasEnTablasPropias &&
      pruebasCreadas === 0
    ) {
      logger.warn(
        "visita:crear",
        `Visita ${visitaId!} creada SIN pruebas (catálogo grupo_pruebas vacío para ${equipo.tipo_equipo}?)`
      );
    }

    return {
      success: true,
      visitaId: visitaId!,
      pruebasCreadas,
      gruposCreados,
    };
  } catch (err) {
    if (err instanceof NoPackageError) {
      logger.warn("visita:crear", err.message);
      return { success: false, error: err.message };
    }
    logger.error("visita:crear", "Error creando la visita", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Error desconocido",
    };
  }
}

/**
 * Obtiene los equipos disponibles para una solicitud
 * (equipos en la ubicación de la solicitud).
 */
export async function getEquiposDeSolicitud(solicitudId: string) {
  const solicitud = await db.solicitudes.get(solicitudId);
  if (!solicitud?.ubicacion_id) return [];

  return db.equipos.where("ubicacion_id").equals(solicitud.ubicacion_id).toArray();
}
