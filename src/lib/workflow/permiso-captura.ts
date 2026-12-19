import type { VisitaEjecucion } from "@/lib/db/types";

/**
 * Regla única de captura de las PRUEBAS (grupos A–E CONVENCIONAL, A–C PERIAPICAL):
 * solo el técnico asignado a la visita las escribe, y solo con la visita en
 * "en_progreso" ("asignada" sigue bloqueada, y en revisión/aprobada/enviada la
 * captura ya está cerrada). Información General y pre-informe no pasan por aquí.
 * El servidor aplica la misma regla por RLS (migración 059).
 */
export function puedeEditarPruebas({
  visita,
  usuarioId,
}: {
  visita: Pick<VisitaEjecucion, "tecnico_id" | "estado_visita"> | null | undefined;
  usuarioId: string | undefined;
}): boolean {
  if (!visita || !usuarioId || !visita.tecnico_id) return false;
  return visita.tecnico_id === usuarioId && visita.estado_visita === "en_progreso";
}
