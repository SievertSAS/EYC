import type { VisitaEjecucion } from "@/lib/db/types";
import type { DatosPeriapical } from "@/lib/pdf/datos-periapical";

/** `DatosPeriapical` mínimo y vacío para pruebas unitarias de los constructores de tablas. */
export function datosVacios(over: Partial<DatosPeriapical> = {}): DatosPeriapical {
  return {
    visita: { id: "v1", fecha_visita: "2026-11-10" } as VisitaEjecucion,
    contactos: [],
    contactosVisita: {
      medico_responsable: undefined,
      tecnologo: undefined,
      opr: undefined,
      responsable_visita: undefined,
    },
    tablas: { mediciones: [], inspeccion: [], elementos: [], raysafeMediciones: [] },
    catalogo: [],
    secciones: new Map(),
    evidencias: [],
    tubos: [],
    identificaciones: [],
    ...over,
  };
}
