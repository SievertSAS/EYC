/**
 * #214 — Visita aprobada o enviada: el servidor rechaza los cambios de sus
 * datos (migración 063). Aquí, lo que el sync necesita saber de esa regla.
 */

/**
 * Tablas sincronizadas que la 063 protege con la visita cerrada (las que
 * tienen `visita_id` y son datos de la visita). Fuera: `visitas` (tiene su
 * propio trigger), informes / informe_versiones (el PDF oficial se publica
 * después de aprobar) y las maestras compartidas (equipo, tubos, sala,
 * valores base). Un test compara esta lista con la migración.
 */
export const TABLAS_DATOS_VISITA: readonly string[] = [
  "grupo_resultados",
  "prueba_resultados",
  "mediciones_radiometricas",
  "evidencias",
  "conv_levantamiento_setup",
  "conv_mediciones",
  "conv_inspeccion_items",
  "conv_elementos_proteccion",
  "conv_raysafe_setup",
  "conv_raysafe_mediciones",
  "conv_cae_setup",
  "conv_cae_mediciones",
  "conv_ddi_mediciones",
  "conv_cassette_inspeccion",
  "conv_uniformidad_cr",
  "conv_colimacion",
  "conv_uniformidad_detector",
  "conv_resolucion",
  "conv_bajo_contraste",
  "conv_mtf",
  "conv_informe_secciones",
  "conv_resultados_prueba",
  "conv_evidencias",
  "peri_colimacion",
  "peri_procesamiento",
];

export const MENSAJE_VISITA_CERRADA =
  "La visita ya está aprobada o enviada: el cambio no se subió. Para corregirla, reabre la visita.";

/** Mensaje con que el trigger de `visitas` (063) rechaza un cambio. */
export const ERROR_SERVIDOR_VISITA_CERRADA = "visita_cerrada";

export function estadoCerrado(estado: unknown): boolean {
  return estado === "aprobada" || estado === "enviada";
}
