import type { RolUsuario, VisitaEjecucion } from "@/lib/db/types";

/**
 * Regla de captura de las PRUEBAS (grupos A–E CONVENCIONAL, A–C PERIAPICAL).
 * Información General y pre-informe no pasan por aquí (coordinador los edita).
 *
 * - `puedeSembrar` (crear filas por defecto): SOLO el técnico asignado con la
 *   visita en "en_progreso". Nadie más siembra jamás: el coordinador no crea
 *   filas por defecto (el técnico debe abrir el módulo primero).
 * - `puedeEditar` (escribir filas existentes): el técnico asignado en
 *   "en_progreso" (igual que `puedeSembrar`) o un coordinador que haya habilitado
 *   explícitamente la edición, con la visita en "en_progreso" o "en_revision"
 *   (la revisión es donde corrige). Nunca en "asignada", "aprobada" ni "enviada".
 *   Programador y otros técnicos: solo lectura.
 *
 * El servidor aplica lo mismo por RLS (migración 059).
 */
export interface PermisoPruebas {
  puedeEditar: boolean;
  puedeSembrar: boolean;
}

export function permisoPruebas({
  visita,
  usuarioId,
  cargo,
  desbloqueadoCoordinador = false,
}: {
  visita: Pick<VisitaEjecucion, "tecnico_id" | "estado_visita"> | null | undefined;
  usuarioId: string | undefined;
  cargo?: RolUsuario;
  desbloqueadoCoordinador?: boolean;
}): PermisoPruebas {
  if (!visita) return { puedeEditar: false, puedeSembrar: false };
  const puedeSembrar =
    !!usuarioId &&
    !!visita.tecnico_id &&
    visita.tecnico_id === usuarioId &&
    visita.estado_visita === "en_progreso";
  const coordinadorEditando =
    cargo === "coordinador" &&
    desbloqueadoCoordinador &&
    (visita.estado_visita === "en_progreso" || visita.estado_visita === "en_revision");
  return { puedeSembrar, puedeEditar: puedeSembrar || coordinadorEditando };
}

/** ¿Podría un coordinador habilitar la edición en este estado de la visita? */
export function coordinadorPuedeHabilitar(estado: VisitaEjecucion["estado_visita"]): boolean {
  return estado === "en_progreso" || estado === "en_revision";
}

/**
 * #271: visita aprobada o enviada = cerrada. Todo es de solo lectura
 * (Información General incluida) y no se genera ningún PDF: se descarga el
 * oficial publicado. Para corregir: "Reabrir visita" (coordinador) o
 * "Solicitar ajustes (cliente)". `en_revision` NO cuenta como cerrada.
 */
export function visitaCerrada(estado: VisitaEjecucion["estado_visita"] | undefined): boolean {
  return estado === "aprobada" || estado === "enviada";
}
