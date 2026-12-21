// ============================================================
//  EquipmentPackage — interfaz central del paquete por equipo
//  Cada tipo de equipo define: módulos, pruebas e informe PDF
// ============================================================

import type { TipoEquipo } from "@/lib/db/types";
import type { GrupoPruebaDefinition } from "./grupo-types";
import type { PlantillaBase } from "@/lib/plantillas/textos-base";
import type { SeccionInfoCatalogo } from "./catalogo-types";
import type { ConceptoGeneral } from "./pruebas/tipos";

/** Progreso de las pruebas de un módulo: cuántas hay y cuántas siguen sin concepto. */
export interface EstadoPruebasModulo {
  total: number;
  pendientes: number;
}

/** Concepto general del informe de una visita (#267: incluye CONDICIONADO). */
export type { ConceptoGeneral };

/** Módulo de visita (paso/sección dentro de una visita) */
export interface ModuloVisita {
  /** Identificador único del módulo */
  id: string;
  /** Nombre completo para mostrar en UI */
  nombre: string;
  /** Nombre corto para móvil/tabs */
  nombreCorto: string;
  /** Nombre del icono Lucide (resuelto dinámicamente) */
  icon: string;
  /** Orden de aparición en la navegación */
  orden: number;
  /** Si es true, bloquea envío a revisión cuando no está completado */
  requerido: boolean;
  /** Ruta del módulo (usada en URL) — por defecto igual al id */
  ruta?: string;
}

/** Paquete completo para un tipo de equipo */
export interface EquipmentPackage {
  /** Tipo de equipo al que aplica este paquete */
  tipo_equipo: TipoEquipo;
  /** Nombre descriptivo del equipo */
  nombre: string;
  /** Código de la plantilla de informe (ej: "FT-LEC-6c") */
  plantilla_informe: string;
  /** Módulos que aplican a este equipo (en orden) */
  modulos: ModuloVisita[];
  /** Grupos de pruebas con fórmulas y criterios */
  grupos: GrupoPruebaDefinition[];
  /** Función generadora del informe PDF específico */
  generarInforme: (visitaId: string) => Promise<Blob | null>;
  /**
   * Progreso de pruebas por `ModuloVisita.id`. Sin hook → 0% (fail-safe #6).
   * Solo lógica: sin React ni jsPDF.
   */
  estadoPruebasPorModulo?: (visitaId: string) => Promise<Record<string, EstadoPruebasModulo>>;
  /** Concepto general de la visita. Sin hook → ruta legacy (`prueba_resultados`). */
  evaluarConceptoGeneral?: (visitaId: string) => Promise<ConceptoGeneral>;
  /** Textos v0 de la plantilla. Sin hook → plantilla genérica del catálogo seed. */
  plantillaBase?: () => PlantillaBase;
  /** Catálogo de secciones del informe. Sin hook → catálogo legacy (CONVENCIONAL). */
  catalogoSecciones?: () => readonly SeccionInfoCatalogo[];
  /**
   * Las pruebas viven en tablas propias del paquete, no en `grupo_pruebas`:
   * la visita no emite el aviso de "creada SIN pruebas".
   */
  pruebasEnTablasPropias?: true;
}
