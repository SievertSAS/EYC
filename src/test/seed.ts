// Siembra un grafo de dominio CONECTADO en Dexie para tests de integración.
//
//   cliente → sede → ubicación → equipo (→ tubo) → solicitud → visita
//
// Todas las filas quedan enlazadas por sus FKs reales. Devuelve los objetos
// creados para que el test pueda referenciar ids sin volver a leerlos.
//
// Requiere una base ya reseteada (`await resetTestDb()` en beforeEach).
//
// NO auto-genera grupo_resultados / prueba_resultados: eso depende del
// catálogo sembrado (grupo_pruebas / prueba_definiciones) y se arma en los
// tests de Tier 4 (visita-service / module-completeness), no acá.

import { db } from "@/lib/db";
import type { SyncStatus, TipoEquipo, EstadoVisita, EstadoInforme } from "@/lib/db/types";
import {
  makeCliente,
  makeSede,
  makeUbicacion,
  makeEquipo,
  makeTubo,
  makeSolicitud,
  makeVisita,
} from "./factories";

export interface SeedGraphOptions {
  /** Tipo de equipo. Default: CONVENCIONAL (el único con paquete implementado). */
  tipoEquipo?: TipoEquipo;
  /** Estado inicial de la visita. Default: "asignada". */
  estadoVisita?: EstadoVisita;
  /** Técnico asignado de la visita (`tecnico_id`). Default: sin asignar. */
  tecnicoId?: string;
  /** sync_status con el que nacen TODAS las filas. Default: "synced". */
  syncStatus?: SyncStatus;
  /** Crear también una fila en `tubos` para el equipo. Default: true. */
  conTubo?: boolean;
  /** Crear la solicitud. Default: true. */
  conSolicitud?: boolean;
  /** Crear la visita (implica conSolicitud). Default: true. */
  conVisita?: boolean;
}

export async function seedGraph(opts: SeedGraphOptions = {}) {
  const {
    tipoEquipo = "CONVENCIONAL",
    estadoVisita = "asignada",
    tecnicoId,
    syncStatus = "synced",
    conTubo = true,
    conSolicitud = true,
    conVisita = true,
  } = opts;

  const s = { sync_status: syncStatus };

  const cliente = makeCliente(s);
  const sede = makeSede(cliente.id!, s);
  const ubicacion = makeUbicacion(sede.id!, s);
  const equipo = makeEquipo(ubicacion.id!, { tipo_equipo: tipoEquipo, ...s });

  await db.clientes.add(cliente);
  await db.sedes.add(sede);
  await db.ubicaciones_rx.add(ubicacion);
  await db.equipos.add(equipo);

  const tubo = conTubo ? makeTubo(equipo.id!, s) : undefined;
  if (tubo) await db.tubos.add(tubo);

  const necesitaSolicitud = conSolicitud || conVisita;
  const solicitud = necesitaSolicitud
    ? makeSolicitud(cliente.id!, { ubicacion_id: ubicacion.id, ...s })
    : undefined;
  if (solicitud) await db.solicitudes.add(solicitud);

  const visita =
    conVisita && solicitud
      ? makeVisita(solicitud.id!, {
          equipo_id: equipo.id,
          ubicacion_id: ubicacion.id,
          estado_visita: estadoVisita,
          ...(tecnicoId ? { tecnico_id: tecnicoId } : {}),
          ...s,
        })
      : undefined;
  if (visita) await db.visitas.add(visita);

  return { cliente, sede, ubicacion, equipo, tubo, solicitud, visita };
}

export type SeededGraph = Awaited<ReturnType<typeof seedGraph>>;

export interface SeedInformeOptions {
  id?: string;
  numero?: string;
  estado?: EstadoInforme;
  /** `true` → la versión actual tiene `pdf_url` (informe oficial). */
  conPdf?: boolean;
}

/** #265: informe (v1) + su versión para una visita ya sembrada. */
export async function seedInforme(
  visita: { id?: string; equipo_id?: string; ubicacion_id?: string },
  opts: SeedInformeOptions = {}
) {
  const { id = `inf-${visita.id}`, numero = "EYC-2026-001", estado = "aprobado", conPdf } = opts;
  const now = "2026-03-01T00:00:00Z";
  await db.informes.add({
    id,
    visita_id: visita.id!,
    equipo_id: visita.equipo_id ?? "eq",
    ubicacion_id: visita.ubicacion_id ?? "ub",
    numero_informe: numero,
    version_actual: 1,
    qr_token: `qr-${id}`,
    fecha_emision: "2026-03-01",
    fecha_vencimiento: "2028-03-01",
    estado,
    sync_status: "synced",
    last_modified: now,
  });
  await db.informe_versiones.add({
    id: `${id}-v1`,
    informe_id: id,
    numero_version: 1,
    fecha_generacion: now,
    estado: "aprobado",
    ...(conPdf ? { pdf_url: `${id}/v1.pdf` } : {}),
    sync_status: "synced",
    last_modified: now,
  });
  return id;
}
