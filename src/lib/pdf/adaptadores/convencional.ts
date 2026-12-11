// Adaptador PDF del paquete CONVENCIONAL. Se carga con import() dinámico desde
// `adaptadores-pdf.ts`; el cuerpo de render sigue en `generar-pre-informe.ts`.
import type { Equipo } from "@/lib/db/types";
import {
  recopilarDatosConv,
  inyectarDatosEquipo,
  type DatosConvencional,
} from "../secciones-convencional";

export const formato = "convencional" as const;

/** Recopila los datos conv_* de la visita e inyecta los campos del equipo (#116/#111/#187). */
export async function recopilarDatos(
  visitaId: string,
  equipo: Equipo | undefined
): Promise<DatosConvencional> {
  const conv = await recopilarDatosConv(visitaId);
  inyectarDatosEquipo(conv, equipo);
  return conv;
}
