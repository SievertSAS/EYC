// ============================================================
//  Datos recopilados para el informe PERIAPICAL (FT-LEC-6a)
//  Solo tipos: este módulo nunca importa jsPDF. Lo produce el adaptador
//  `adaptadores/periapical.ts` y lo consume el generador PERIAPICAL.
// ============================================================

import type {
  Cliente,
  ConfiguracionInforme,
  Contacto,
  Equipo,
  Informe,
  Sede,
  UbicacionRx,
  Usuario,
  VisitaEjecucion,
} from "@/lib/db/types";
import type { SeccionInfoCatalogo } from "@/lib/equipos/catalogo-types";
import type { DatosEvalPeri } from "@/lib/equipos/periapical/evaluacion";
import type { PeriInformeSeccion } from "@/lib/equipos/periapical/db/types";

/** Evidencia gráfica ya resuelta a data URL (blob local o descarga del bucket). */
export interface EvidenciaPdf {
  /** Código de la prueba: "3.A.1", "3.A.2", ... */
  prueba_codigo: string;
  /** Slot dentro de la prueba: "plano_radiometrico", "equipo_rayos_x", "elemento_*" */
  slot: string;
  descripcion?: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface DatosPeriapical {
  visita: VisitaEjecucion;
  equipo?: Equipo;
  informe?: Informe;
  cliente?: Cliente;
  sede?: Sede;
  ubicacion?: UbicacionRx;
  contactos: Contacto[];
  /** Contacto del cliente con cargo `responsable_visita`. */
  responsableVisita?: Contacto;
  /** Tablas compartidas (`conv_*`) y `peri_*` ya filtradas (sin soft-deleted). */
  tablas: DatosEvalPeri;
  /** Catálogo 3.A.1–3.A.9 del tipo (fijo o portátil). */
  catalogo: readonly SeccionInfoCatalogo[];
  /** Ediciones del físico por código de prueba (`conv_informe_secciones`). */
  secciones: Map<string, PeriInformeSeccion>;
  evidencias: EvidenciaPdf[];
  /** Director Técnico configurado por el coordinador. */
  configuracionInforme?: ConfiguracionInforme;
  /** Usuario que genera el informe (firma de generación). */
  responsableGeneracion?: Usuario;
}
