import type { Informe, InformeVersion } from "@/lib/db/types";

// ============================================================
//  #265 — Estado del informe de una visita
//
//  Reglas (sobre filas NO borradas, `deleted_at` nulo):
//  - `sin_informe`: la visita no tiene informe.
//  - `en_correccion`: el informe está en `correccion_cliente` (el cliente
//    pidió ajustes) o `correccion_fisica` (#271: el coordinador reabrió la
//    visita) y la visita volvió a captura. La versión anterior puede
//    tener PDF, pero ya no es la que se va a entregar: no se muestra como
//    oficial hasta que se re-apruebe (nueva versión) y se publique.
//  - `oficial`: la versión ACTUAL (`numero_version === version_actual`)
//    tiene `pdf_url` (PDF publicado en Storage con QR + hash).
//  - `aprobado_sin_pdf`: hay informe pero su versión actual no tiene PDF
//    (falló la subida en `publicarVersionOficial`) o no existe la fila.
//
//  Una visita tiene un solo informe; si hubiera duplicados se toma el de
//  mayor `version_actual`, igual que `visit-state-machine`.
// ============================================================

export type EstadoInformeVisita = "sin_informe" | "aprobado_sin_pdf" | "oficial" | "en_correccion";

export interface ResumenInformeVisita {
  estado: EstadoInformeVisita;
  informe?: Informe;
  versionActual?: InformeVersion;
  numeroInforme?: string;
}

const noBorrado = (r: { deleted_at?: string | null }) => r.deleted_at == null;

/**
 * Resume el estado del informe de UNA visita a partir de sus informes y de
 * las versiones (pueden venir versiones de otros informes: se filtran).
 */
export function resumirInformeVisita(
  informes: Informe[],
  versiones: InformeVersion[]
): ResumenInformeVisita {
  const informe = informes
    .filter(noBorrado)
    .sort((a, b) => (b.version_actual ?? 0) - (a.version_actual ?? 0))[0];
  if (!informe) return { estado: "sin_informe" };

  const versionActual = versiones.find(
    (v) =>
      noBorrado(v) && v.informe_id === informe.id && v.numero_version === informe.version_actual
  );
  const base = { informe, versionActual, numeroInforme: informe.numero_informe };

  if (informe.estado === "correccion_cliente" || informe.estado === "correccion_fisica") {
    return { ...base, estado: "en_correccion" };
  }
  if (versionActual?.pdf_url) return { ...base, estado: "oficial" };
  return { ...base, estado: "aprobado_sin_pdf" };
}
