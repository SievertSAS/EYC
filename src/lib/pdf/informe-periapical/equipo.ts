// ============================================================
//  Bloque de identificación del equipo de FT-LEC-6a (CE_NIT A98-A142), dentro
//  de INFORMACIÓN DE LA PRÁCTICA: generador, tubos, colimador / sistema de
//  adquisición, condiciones ambientales y otras identificaciones. Espeja el
//  bloque equivalente de CONVENCIONAL (títulos de subsección + tabla clave/valor
//  + foto de referencia).
// ============================================================

import type { Tubo } from "@/lib/db/types";
import type { DatosPeriapical } from "../datos-periapical";
import type { Lienzo } from "../lienzo-informe";
import {
  COLOR_BLACK,
  COLOR_GRAY,
  COLOR_HEADER_BG,
  CONTENT_WIDTH,
  FONT,
  MARGIN_LEFT,
  SPACE,
  TABLE_MARGIN,
  baseDesdeTope,
  lineaSencilla,
} from "../estilo-informe";
import { tablaClaveValor } from "./dibujo";
import { condicionesAmbientales, equipoColimador, equipoGenerador, equipoTubo } from "./tablas";

/** Alto reservado junto al título de una foto de referencia (rótulo + imagen). */
const ALTO_FOTO = 62;

function fotoDe(d: DatosPeriapical, subtabla: string, refId?: string) {
  return d.identificaciones.find(
    (i) => i.subtabla === subtabla && (i.ref_id ?? undefined) === refId && i.dataUrl
  );
}

function subseccionEquipo(
  l: Lienzo,
  titulo: string,
  filas: string[][],
  foto?: { nombre: string; dataUrl?: string }
) {
  const opciones = {
    margin: TABLE_MARGIN,
    body: filas,
    theme: "grid" as const,
    rowPageBreak: "avoid" as const,
    bodyStyles: { fontSize: FONT.tableBody, textColor: COLOR_BLACK },
    columnStyles: {
      0: { fontStyle: "bold" as const, cellWidth: 60, fillColor: COLOR_HEADER_BG },
      1: { cellWidth: CONTENT_WIDTH - 60 },
    },
  };
  l.addSubsectionTitle("", titulo, l.medirAltoTabla(opciones) + SPACE.table.after);
  tablaClaveValor(l, filas);
  if (foto?.dataUrl) l.drawImagenCard(foto.nombre, foto.dataUrl);
}

export function dibujarEquipo(l: Lienzo, d: DatosPeriapical) {
  subseccionEquipo(l, "Características del Generador", equipoGenerador(d), fotoDe(d, "generador"));

  // Sin tubos registrados el bloque igual aparece (todo "No reporta").
  const tubos: Tubo[] = d.tubos.length > 0 ? d.tubos : [{ equipo_id: d.equipo?.id ?? "" }];
  tubos.forEach((tubo, i) => {
    subseccionEquipo(
      l,
      tubos.length > 1 ? `Especificaciones del Tubo ${i + 1}` : "Especificaciones del Tubo",
      equipoTubo(tubo, d),
      fotoDe(d, "tubo", tubo.id)
    );
  });

  subseccionEquipo(
    l,
    "Características del Colimador y del Sistema de Adquisición de Imágenes",
    equipoColimador(d),
    fotoDe(d, "colimador")
  );

  subseccionEquipo(l, "Condiciones Ambientales", condicionesAmbientales(d));

  const otras = d.identificaciones.filter((i) => i.subtabla === "otra");
  if (otras.length === 0) {
    l.addSubsectionParagraph(
      "",
      "Otras identificaciones del equipo de rayos X",
      "No se reportan identificaciones de componentes adicionales."
    );
    return;
  }
  l.addSubsectionTitle(
    "",
    "Otras identificaciones del equipo de rayos X",
    otras[0].dataUrl ? ALTO_FOTO + SPACE.table.after : 14
  );
  for (const iden of otras) {
    if (iden.dataUrl) {
      l.drawImagenCard(iden.nombre, iden.dataUrl);
      continue;
    }
    l.checkPage(10);
    l.doc.setFont("helvetica", "bold");
    l.doc.setFontSize(8);
    l.doc.setTextColor(...COLOR_GRAY);
    l.doc.text(iden.nombre, MARGIN_LEFT, l.y + baseDesdeTope(8));
    l.y += lineaSencilla(8) + SPACE.paragraph.after;
  }
}
