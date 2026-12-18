// ============================================================
//  Piezas de dibujo compartidas del informe PERIAPICAL: tabla con rótulo
//  ("Tabla N. ...") y tabla clave/valor. Solo usan el lienzo; los datos llegan
//  ya formateados desde `tablas.ts`.
// ============================================================

import type { Lienzo } from "../lienzo-informe";
import {
  COLOR_ALT_ROW,
  COLOR_BLACK,
  COLOR_GRAY,
  COLOR_HEADER_BG,
  CONTENT_WIDTH,
  FONT,
  MARGIN_LEFT,
  SPACE,
  TABLE_MARGIN,
  TABLE_STYLE,
  baseDesdeTope,
  didParseVeredictoCell,
  lineaSencilla,
} from "../estilo-informe";
import type { TablaPdf } from "./tablas";

/** Columnas cuyo contenido es un veredicto de celda (se colorea). */
const COLUMNAS_VEREDICTO = new Set(["Concepto", "Resultado"]);

/** Mínimo (mm) que debe caber tras el rótulo: encabezado + una fila. */
const MIN_TRAS_ROTULO = 18;

/** Rótulo de tabla en negrita sobre la tabla, reservado junto con su primera fila. */
function rotular(l: Lienzo, rotulo: string) {
  const alto =
    SPACE.tableCaption.before + lineaSencilla(FONT.tableCaption) + SPACE.tableCaption.after;
  l.checkPage(alto + MIN_TRAS_ROTULO);
  if (!l.enTopeDePagina()) l.y += SPACE.tableCaption.before;
  l.doc.setFont("helvetica", "bold");
  l.doc.setFontSize(FONT.tableCaption);
  l.doc.setTextColor(...COLOR_BLACK);
  l.doc.text(rotulo, MARGIN_LEFT, l.y + baseDesdeTope(FONT.tableCaption));
  l.y += lineaSencilla(FONT.tableCaption) + SPACE.tableCaption.after;
}

/**
 * "Tabla N. título" + tabla con encabezado. Sin filas imprime una sola fila
 * "Sin datos registrados." (la tabla siempre aparece: el informe lleva las 17).
 */
export function tablaConRotulo(l: Lienzo, numero: number, titulo: string, t: TablaPdf) {
  rotular(l, `Tabla ${numero}. ${titulo}`);
  const colVeredicto = t.head.findIndex((h) => COLUMNAS_VEREDICTO.has(h));
  const body =
    t.body.length > 0
      ? t.body
      : [
          [
            {
              content: "Sin datos registrados.",
              colSpan: t.head.length,
              styles: { halign: "center" as const, textColor: COLOR_GRAY },
            },
          ],
        ];
  l.autoTable(l.doc, {
    ...TABLE_STYLE,
    startY: l.y,
    tableWidth: CONTENT_WIDTH,
    head: [t.head],
    body,
    columnStyles: t.head[0] === "No." ? { 0: { cellWidth: 12, halign: "center" } } : {},
    didParseCell: colVeredicto >= 0 ? didParseVeredictoCell(colVeredicto) : undefined,
  });
  l.y = l.lastAutoTableFinalY() + SPACE.table.after;
}

/** Tabla clave/valor de dos columnas (primera columna en negrita y sombreada). */
export function tablaClaveValor(l: Lienzo, filas: string[][]) {
  l.autoTable(l.doc, {
    startY: l.y,
    margin: TABLE_MARGIN,
    body: filas,
    theme: "grid",
    rowPageBreak: "avoid",
    bodyStyles: { fontSize: FONT.tableBody, textColor: COLOR_BLACK },
    alternateRowStyles: { fillColor: COLOR_ALT_ROW },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 60, fillColor: COLOR_HEADER_BG },
      1: { cellWidth: CONTENT_WIDTH - 60 },
    },
  });
  l.y = l.lastAutoTableFinalY() + SPACE.table.after;
}
