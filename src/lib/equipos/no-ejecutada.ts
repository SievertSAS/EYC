// ============================================================
//  Motivo de una prueba "No se pudo ejecutar" (#267)
//
//  Fuente única para los editores del pre-informe (CONVENCIONAL y
//  PERIAPICAL) y los dos generadores de PDF: el motivo elegido decide la
//  leyenda del Concepto de la prueba y la acción correctiva predeterminada
//  (que el ingeniero puede seguir editando por prueba).
//  Se guarda en `conv_informe_secciones.motivo_no_ejecutada` (+ `_detalle`
//  para "otro"), migración 062.
// ============================================================

export type MotivoNoEjecutada =
  | "falla_componente"
  | "equipo_no_disponible"
  | "falta_accesorios"
  | "condiciones_instalacion"
  | "otro";

export interface DefinicionMotivoNoEjecutada {
  id: MotivoNoEjecutada;
  /** Texto de la opción en el desplegable "Motivo". */
  etiqueta: string;
  /** Leyenda del Concepto ("otro" la arma con el detalle). */
  leyenda: string;
  /** Acción correctiva predeterminada. */
  accion: string;
}

const ACCION_OTRO = "Reprogramar la realización de la prueba una vez resuelta la causa.";

export const MOTIVOS_NO_EJECUTADA: readonly DefinicionMotivoNoEjecutada[] = [
  {
    id: "falla_componente",
    etiqueta: "Falla de un componente del equipo",
    leyenda:
      "La prueba aplica al equipo evaluado, pero no pudo ejecutarse durante la visita debido a la falla de un componente del equipo. Se documenta como pendiente de repetición una vez subsanada la falla.",
    accion:
      "Corregir la falla del componente que impidió la ejecución de la prueba y reprogramar su realización en una visita posterior.",
  },
  {
    id: "equipo_no_disponible",
    etiqueta: "Equipo no disponible (uso asistencial o agenda del servicio)",
    leyenda:
      "La prueba aplica al equipo evaluado, pero no pudo ejecutarse porque el equipo no estuvo disponible durante la visita. Se documenta como pendiente de realización.",
    accion:
      "Coordinar con el servicio un espacio con el equipo disponible para realizar la prueba.",
  },
  {
    id: "falta_accesorios",
    etiqueta: "Falta de accesorios o insumos del servicio",
    leyenda:
      "La prueba aplica al equipo evaluado, pero no pudo ejecutarse por no contar con los accesorios o insumos requeridos (p. ej., chasis, cassettes o estación de lectura). Se documenta como pendiente de realización.",
    accion:
      "Disponer de los accesorios o insumos requeridos y reprogramar la realización de la prueba.",
  },
  {
    id: "condiciones_instalacion",
    etiqueta: "Condiciones de la instalación",
    leyenda:
      "La prueba aplica al equipo evaluado, pero no pudo ejecutarse por las condiciones de la instalación (acceso, espacio o suministro eléctrico). Se documenta como pendiente de realización.",
    accion: "Adecuar las condiciones de la instalación y reprogramar la realización de la prueba.",
  },
  {
    id: "otro",
    etiqueta: "Otro",
    leyenda:
      "La prueba aplica al equipo evaluado, pero no pudo ejecutarse durante la visita. Se documenta como pendiente de realización.",
    accion: ACCION_OTRO,
  },
];

/** Filas sin motivo (anteriores a #267) se tratan como falla de un componente. */
export const MOTIVO_NO_EJECUTADA_PREDETERMINADO: MotivoNoEjecutada = "falla_componente";

/** Campos de la sección que deciden los textos de una prueba no ejecutada. */
export interface SeccionMotivoNoEjecutada {
  motivo_no_ejecutada?: MotivoNoEjecutada | null;
  motivo_no_ejecutada_detalle?: string | null;
}

export function motivoNoEjecutadaDe(s: SeccionMotivoNoEjecutada): MotivoNoEjecutada {
  return s.motivo_no_ejecutada ?? MOTIVO_NO_EJECUTADA_PREDETERMINADO;
}

export function definicionMotivoNoEjecutada(
  motivo: MotivoNoEjecutada
): DefinicionMotivoNoEjecutada {
  return MOTIVOS_NO_EJECUTADA.find((m) => m.id === motivo) ?? MOTIVOS_NO_EJECUTADA[0];
}

/**
 * Leyenda del Concepto y acción correctiva predeterminada de una prueba no
 * ejecutada. "Otro" con detalle lo intercala en la leyenda; sin detalle usa
 * la leyenda genérica (nunca una frase trunca).
 */
export function textosNoEjecutada(s: SeccionMotivoNoEjecutada): {
  leyenda: string;
  accion: string;
} {
  const def = definicionMotivoNoEjecutada(motivoNoEjecutadaDe(s));
  const detalle = s.motivo_no_ejecutada_detalle?.trim().replace(/\.+$/, "");
  if (def.id === "otro" && detalle) {
    return {
      leyenda: `La prueba aplica al equipo evaluado, pero no pudo ejecutarse durante la visita: ${detalle}. Se documenta como pendiente de realización.`,
      accion: def.accion,
    };
  }
  return { leyenda: def.leyenda, accion: def.accion };
}
