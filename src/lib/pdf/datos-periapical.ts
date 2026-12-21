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
  SalaDimensiones,
  Sede,
  SubtablaIdentificacion,
  Tubo,
  UbicacionRx,
  Usuario,
  VisitaEjecucion,
} from "@/lib/db/types";
import type { SeccionInfoCatalogo } from "@/lib/equipos/catalogo-types";
import type { ContactosVisita } from "@/lib/contactos/contactos-visita";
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

/** Identificación del equipo (foto de la placa o "otra identificación") ya resuelta. */
export interface IdentificacionPdf {
  subtabla: SubtablaIdentificacion;
  /** Para `tubo`: id del tubo al que pertenece la foto. */
  ref_id?: string;
  nombre: string;
  /** `undefined` si la foto no se pudo resolver (el informe imprime solo el rótulo). */
  dataUrl?: string;
}

export interface DatosPeriapical {
  visita: VisitaEjecucion;
  equipo?: Equipo;
  informe?: Informe;
  cliente?: Cliente;
  sede?: Sede;
  ubicacion?: UbicacionRx;
  /** Contactos vivos del cliente (el "contacto para programar" sale de aquí). */
  contactos: Contacto[];
  /** #263: contacto de cada cargo de Información General enlazado a la visita. */
  contactosVisita: ContactosVisita;
  /** Responsable de la visita (= `contactosVisita.responsable_visita`). */
  responsableVisita?: Contacto;
  /** Tablas compartidas (`conv_*`) y `peri_*` ya filtradas (sin soft-deleted). */
  tablas: DatosEvalPeri;
  /** Catálogo 3.A.1–3.A.9 del tipo (fijo o portátil). */
  catalogo: readonly SeccionInfoCatalogo[];
  /** Ediciones del físico por código de prueba (`conv_informe_secciones`). */
  secciones: Map<string, PeriInformeSeccion>;
  evidencias: EvidenciaPdf[];
  /** Tubos vivos del equipo (bloque de identificación del equipo, A111-A123). */
  tubos: Tubo[];
  /** Fotos de generador/tubo/colimador y "otras identificaciones", en orden. */
  identificaciones: IdentificacionPdf[];
  /** Dimensiones de la sala de la ubicación (descripción de la instalación 3.A.2.4). */
  sala?: SalaDimensiones;
  /** Director Técnico configurado por el coordinador. */
  configuracionInforme?: ConfiguracionInforme;
  /** Usuario que genera el informe (firma de generación). */
  responsableGeneracion?: Usuario;
}
