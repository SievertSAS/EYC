import { db } from "@/lib/db";
import type { Informe, InformeVersion } from "@/lib/db/types";
import { resumirInformeVisita, type ResumenInformeVisita } from "./estado-informe-visita";

// ============================================================
//  #265 — Identificación de visitas para listas y detalle
//  Carga en lote (una consulta `anyOf` por tabla, sin N+1) el informe, su
//  versión actual y el número de solicitud de N visitas. Solo Dexie: sirve
//  sin conexión. Llamarlo dentro de un `useLiveQuery` lo vuelve reactivo a
//  los cambios de informes/versiones (p. ej. cuando se publica el PDF).
// ============================================================

export interface IdentificacionVisita {
  numeroSolicitud?: string;
  resumen: ResumenInformeVisita;
}

export async function cargarInformesDeVisitas(
  visitas: ReadonlyArray<{ id?: string; solicitud_id?: string }>
): Promise<Map<string, IdentificacionVisita>> {
  const mapa = new Map<string, IdentificacionVisita>();
  const visitaIds = visitas.map((v) => v.id).filter((id): id is string => !!id);
  if (visitaIds.length === 0) return mapa;

  const solicitudIds = [
    ...new Set(visitas.map((v) => v.solicitud_id).filter((id): id is string => !!id)),
  ];

  const [informes, solicitudes] = await Promise.all([
    db.informes.where("visita_id").anyOf(visitaIds).toArray(),
    db.solicitudes.bulkGet(solicitudIds),
  ]);

  const informeIds = informes.map((i) => i.id).filter((id): id is string => !!id);
  const versiones =
    informeIds.length > 0
      ? await db.informe_versiones.where("informe_id").anyOf(informeIds).toArray()
      : [];

  const informesPorVisita = agrupar(informes, (i) => i.visita_id);
  const versionesPorInforme = agrupar(versiones, (v) => v.informe_id);
  const numeroPorSolicitud = new Map(
    solicitudIds.map((id, i) => [id, solicitudes[i]?.numero_solicitud])
  );

  for (const visita of visitas) {
    if (!visita.id) continue;
    const propios: Informe[] = informesPorVisita.get(visita.id) ?? [];
    const susVersiones: InformeVersion[] = propios.flatMap(
      (i) => versionesPorInforme.get(i.id ?? "") ?? []
    );
    mapa.set(visita.id, {
      numeroSolicitud: visita.solicitud_id
        ? numeroPorSolicitud.get(visita.solicitud_id)
        : undefined,
      resumen: resumirInformeVisita(propios, susVersiones),
    });
  }
  return mapa;
}

function agrupar<T>(filas: T[], clave: (f: T) => string): Map<string, T[]> {
  const mapa = new Map<string, T[]>();
  for (const f of filas) {
    const k = clave(f);
    const lista = mapa.get(k);
    if (lista) lista.push(f);
    else mapa.set(k, [f]);
  }
  return mapa;
}
