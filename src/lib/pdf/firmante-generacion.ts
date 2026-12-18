import { db } from "@/lib/db";
import type { Usuario } from "@/lib/db/types";
import { logger } from "@/lib/logger";

/**
 * Usuario que firma como "Responsable de generación del documento" (#266).
 *
 * Es el técnico asignado a la visita: el mismo que `informe-service` guarda en
 * `informe_versiones.generado_por_id`. Así el pre-informe, "Regenerar" y la
 * versión oficial firman igual, sin depender de quién esté conectado (antes la
 * versión oficial la firmaba quien aprobaba). `usuarioGeneradorId` solo se usa
 * si la visita no tiene técnico asignado.
 *
 * Si el técnico asignado no está en la base local, no se cae al usuario
 * conectado: el PDF saldría firmado por otra persona.
 */
export async function resolverFirmanteGeneracion(
  visita: { tecnico_id?: string | null },
  usuarioGeneradorId?: string
): Promise<Usuario | undefined> {
  if (visita.tecnico_id) {
    const tecnico = await db.usuarios.get(visita.tecnico_id);
    if (!tecnico) {
      logger.warn(
        "pdf",
        `Técnico asignado ${visita.tecnico_id.slice(0, 8)} no encontrado: el informe sale sin firma de generación`
      );
    }
    return tecnico;
  }
  return usuarioGeneradorId ? db.usuarios.get(usuarioGeneradorId) : undefined;
}
