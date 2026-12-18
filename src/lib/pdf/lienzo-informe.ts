// ============================================================
//  Lienzo de layout del informe PERIAPICAL (FT-LEC-6a)
//
//  Fábrica `crearLienzo(doc, autoTable, cabecera)` que replica los helpers de
//  layout que `generarPreInforme` define como closures (paginación, párrafos
//  justificados, títulos, tarjetas, TOC, encabezado, pie, marcas de agua).
//  La duplicación es deliberada: extraerlos de `generar-pre-informe.ts` cambiaría
//  los bytes de CONVENCIONAL (goldens F1-F6). Queda anotada como seguimiento.
//
//  Nunca importa jsPDF ni autoTable de forma estática: el documento y la función
//  de tablas llegan por parámetro (solo tipos). Los activos (logo, sello) los
//  carga el llamador con `activos-informe.ts` y llegan en la cabecera.
// ============================================================

import type { jsPDF } from "jspdf";
import type autoTableFn from "jspdf-autotable";
import { protegerTextoWinAnsi } from "./texto-winansi";
import {
  COLOR_BLACK,
  COLOR_GRAY,
  COLOR_HEADER_BG,
  COLOR_PRIMARY,
  CONTENT_RIGHT,
  CONTENT_TOP,
  CONTENT_WIDTH,
  FONT,
  HELV,
  LINE_H,
  MARGIN_LEFT,
  PAGE_BOTTOM,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  SPACE,
  TITLE_RULE_GAP,
  baseDesdeTope,
  lineaSencilla,
  veredictoColor,
  type RGB,
} from "./estilo-informe";

type AutoTable = typeof autoTableFn;
type OpcionesTabla = Parameters<AutoTable>[1];

/** Datos de la cabecera/pie y de las marcas de agua (los resuelve el renderer). */
export interface CabeceraLienzo {
  logoBase64: string;
  /** Encabezado derecho, línea 1: "Control de Calidad — marca modelo". */
  textoSuperior: string;
  /** Encabezado derecho, línea 2: nombre del cliente (se recorta a 60). */
  textoInferior: string;
  /** Código del documento, p. ej. "FT-LEC-6a" (pie). */
  codigoInforme: string;
  /** Versión oficial (aprobada/enviada): sello Sievert en vez de "PRE-INFORME". */
  esFinal: boolean;
  numeroVersion?: number | null;
  /** Sello Sievert (solo se usa si `esFinal`). */
  marcaAguaBase64?: string;
}

export type NivelToc = 1 | 2;

export interface Lienzo {
  /** Tope de la caja del próximo elemento (mm). Lectura y escritura. */
  y: number;
  readonly doc: jsPDF;
  readonly autoTable: AutoTable;
  readonly ALTO_VEREDICTO: number;
  nuevaPagina(): void;
  checkPage(needed: number): void;
  enTopeDePagina(): boolean;
  altoParrafo(text: string, fontSize?: number, indent?: number): number;
  addParagraph(text: string, fontSize?: number, indent?: number, color?: RGB): void;
  addSectionTitle(title: string, level?: NivelToc, after?: number): void;
  addSubsectionTitle(number: string, title: string, keepWithMm?: number): void;
  addSubsectionParagraph(
    number: string,
    title: string,
    text: string,
    fontSize?: number,
    indent?: number,
    color?: RGB
  ): void;
  renderNoAplicaCompacto(titulos: string[]): void;
  dibujarVeredicto(label: string): void;
  drawCardBg(x: number, cy: number, w: number, h: number): void;
  drawImagenCard(caption: string, dataUrl: string): boolean;
  medirAltoTabla(opciones: OpcionesTabla): number;
  lastAutoTableFinalY(): number;
  registrarToc(titulo: string, nivel?: NivelToc): void;
  /** Inserta CONTENIDO, marcas de agua y pies, y devuelve el PDF. Se llama una sola vez. */
  finalizar(): Blob;
}

/**
 * `NaN` / `Infinity` (con o sin signo) nunca llegan al papel: se imprimen como
 * "—", el marcador único de dato faltante del informe.
 */
export function limpiarNoFinitos(texto: string): string {
  return texto.replace(/(?<!\w)-?(?:NaN|Infinity)(?!\w)/g, "—");
}

type IconoContacto = "web" | "correo" | "telefono";

const CONTACTOS_FOOTER: { icono: IconoContacto; texto: string }[] = [
  { icono: "web", texto: "www.sievert.com.co" },
  { icono: "correo", texto: "estudiosycontroles@sievert.com.co" },
  { icono: "telefono", texto: "316 523 6658" },
];

const ICONO_FOOTER = 2.4;
const GAP_ICONO_TEXTO = 1.2;
const GAP_CONTACTOS = 6;

const NO_APLICA_ALTO_FILA = lineaSencilla(FONT.h3) + LINE_H + SPACE.paragraph.after;

const TOC_PASO_FILA = 7.5;
const TOC_INDENT_L2 = 5;
const TOC_PAGE_NUM_W = 14;

interface FilaToc {
  lines: string[];
  nivel: NivelToc;
  pagina: number;
  alto: number;
}

type GState = new (opts: { opacity: number }) => unknown;

/**
 * `nuevoDocumento` crea un documento A4 vacío con la misma configuración que
 * `doc`: solo lo usa `medirAltoTabla` (el lienzo no importa jsPDF).
 */
export function crearLienzo(
  doc: jsPDF,
  autoTable: AutoTable,
  cabecera: CabeceraLienzo,
  nuevoDocumento: () => jsPDF
): Lienzo {
  let y = CONTENT_TOP;
  const toc: { titulo: string; nivel: NivelToc; pagina: number }[] = [];
  // Páginas (numeración previa al índice) que ya tienen encabezado. Las que crea
  // autoTable al partir una tabla no pasan por `nuevaPagina`: se les dibuja el
  // encabezado antes de insertar el índice.
  const paginasConHeader = new Set<number>();

  function registrarToc(titulo: string, nivel: NivelToc = 1) {
    toc.push({ titulo: limpiarNoFinitos(titulo), nivel, pagina: doc.getNumberOfPages() });
  }

  // ─── Encabezado y pie ───

  function dibujarHeader(pagina: number) {
    doc.setPage(pagina);
    try {
      doc.addImage(cabecera.logoBase64, "PNG", MARGIN_LEFT, 8, 35, 12);
    } catch {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(...COLOR_PRIMARY);
      doc.text("Sievert", MARGIN_LEFT, 15);
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(FONT.headerFooter);
    doc.setTextColor(...COLOR_GRAY);
    doc.text(limpiarNoFinitos(cabecera.textoSuperior), CONTENT_RIGHT, 12, { align: "right" });
    doc.text(
      limpiarNoFinitos(cabecera.textoInferior).substring(0, 60),
      CONTENT_RIGHT,
      12 + lineaSencilla(FONT.headerFooter),
      { align: "right" }
    );
  }

  function dibujarIconoContacto(icono: IconoContacto, x: number, top: number, s: number) {
    doc.setDrawColor(...COLOR_PRIMARY);
    doc.setLineWidth(0.2);
    if (icono === "web") {
      const r = s / 2;
      const cx = x + r;
      const cy = top + r;
      doc.circle(cx, cy, r, "S");
      doc.ellipse(cx, cy, r * 0.45, r, "S");
      doc.line(cx - r, cy, cx + r, cy);
    } else if (icono === "correo") {
      const yTop = top + s * 0.15;
      const h = s * 0.7;
      doc.rect(x, yTop, s, h, "S");
      doc.line(x, yTop, x + s / 2, yTop + h * 0.55);
      doc.line(x + s / 2, yTop + h * 0.55, x + s, yTop);
    } else {
      doc.roundedRect(x + s * 0.2, top, s * 0.6, s, 0.3, 0.3, "S");
      doc.line(x + s * 0.42, top + s * 0.83, x + s * 0.58, top + s * 0.83);
    }
  }

  function dibujarContactosFooter(baseline: number) {
    const anchos = CONTACTOS_FOOTER.map(
      (c) => ICONO_FOOTER + GAP_ICONO_TEXTO + doc.getTextWidth(c.texto)
    );
    const total =
      anchos.reduce((suma, ancho) => suma + ancho, 0) +
      GAP_CONTACTOS * (CONTACTOS_FOOTER.length - 1);
    let x = (PAGE_WIDTH - total) / 2;
    const topIcono = baseline - 2.2;
    CONTACTOS_FOOTER.forEach((contacto, i) => {
      dibujarIconoContacto(contacto.icono, x, topIcono, ICONO_FOOTER);
      doc.setTextColor(...COLOR_GRAY);
      doc.text(contacto.texto, x + ICONO_FOOTER + GAP_ICONO_TEXTO, baseline);
      x += anchos[i] + GAP_CONTACTOS;
    });
  }

  function dibujarFooter(actual: number, total: number) {
    doc.setDrawColor(...COLOR_GRAY);
    doc.setLineWidth(0.1);
    doc.line(MARGIN_LEFT, 286.5, CONTENT_RIGHT, 286.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(FONT.headerFooter);
    doc.setTextColor(...COLOR_GRAY);
    const v = cabecera.numeroVersion;
    const versionTexto =
      v != null
        ? `Versión ${v}${cabecera.esFinal ? "" : " (PRE-INFORME)"}`
        : cabecera.esFinal
          ? "OFICIAL"
          : "PRE-INFORME";
    const fechaGeneracion = new Date().toLocaleDateString("es-CO");
    doc.text(
      `${cabecera.codigoInforme} | ${versionTexto} | Generado: ${fechaGeneracion}`,
      MARGIN_LEFT,
      289.4
    );
    doc.text(`Página ${actual} de ${total}`, CONTENT_RIGHT, 289.4, { align: "right" });
    dibujarContactosFooter(293.6);
    doc.setFillColor(...COLOR_PRIMARY);
    doc.rect(0, 295, PAGE_WIDTH, 2, "F");
  }

  // ─── Paginación ───

  function nuevaPagina() {
    doc.addPage();
    y = CONTENT_TOP;
    dibujarHeader(doc.getNumberOfPages());
    paginasConHeader.add(doc.getNumberOfPages());
  }

  function checkPage(needed: number) {
    if (y + needed > PAGE_BOTTOM) nuevaPagina();
  }

  function enTopeDePagina(): boolean {
    return y <= CONTENT_TOP + 0.01;
  }

  // ─── Texto ───

  function altoParrafo(text: string, fontSize: number = FONT.body, indent = 0): number {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(fontSize);
    const lines: string[] = doc.splitTextToSize(limpiarNoFinitos(text), CONTENT_WIDTH - indent);
    return lines.length * LINE_H + SPACE.paragraph.after;
  }

  /**
   * Línea al ras izquierdo sin salirse de la caja: si un token no rompible la
   * hace más ancha que `width`, se reduce el cuerpo solo para esa línea (≥ 6 pt).
   */
  function drawLineDentroDeCaja(
    line: string,
    x: number,
    lineY: number,
    width: number,
    fontSize: number
  ) {
    const w = doc.getTextWidth(line);
    if (w <= width || w === 0) {
      doc.text(line, x, lineY);
      return;
    }
    const escala = Math.max(6 / fontSize, width / w);
    doc.setFontSize(fontSize * escala);
    doc.text(line, x, lineY);
    doc.setFontSize(fontSize);
  }

  function addParagraph(
    text: string,
    fontSize: number = FONT.body,
    indent = 0,
    color: RGB = COLOR_BLACK
  ) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(fontSize);
    const width = CONTENT_WIDTH - indent;
    const lines: string[] = doc.splitTextToSize(limpiarNoFinitos(text), width);
    checkPage(lines.length * LINE_H + SPACE.paragraph.after);
    // Re-aplicar estilos: checkPage puede agregar página y el encabezado cambia font/color.
    doc.setFont("helvetica", "normal");
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    const x0 = MARGIN_LEFT + indent;
    const base0 = y + baseDesdeTope(fontSize, LINE_H);
    const spaceWidth = doc.getTextWidth(" ");
    // Tope al ensanchado por hueco: más de ~3 espacios se vería como un "río".
    const maxExtraPerGap = spaceWidth * 3;

    // Justificación manual palabra por palabra: solo las líneas intermedias con
    // 3+ palabras y sin huecos excesivos; el resto va al ras izquierdo.
    lines.forEach((line, i) => {
      const lineY = base0 + i * LINE_H;
      const words = line.split(" ").filter(Boolean);
      const isLast = i === lines.length - 1;
      const naturalWidth = doc.getTextWidth(line);
      const extraPerGap =
        words.length > 1 ? Math.max(0, width - naturalWidth) / (words.length - 1) : 0;

      if (isLast || words.length < 3 || extraPerGap > maxExtraPerGap) {
        drawLineDentroDeCaja(line, x0, lineY, width, fontSize);
        return;
      }
      let cx = x0;
      words.forEach((word, wi) => {
        doc.text(word, cx, lineY);
        if (wi < words.length - 1) cx += doc.getTextWidth(word) + spaceWidth + extraPerGap;
      });
    });
    y += lines.length * LINE_H + SPACE.paragraph.after;
  }

  /** Título de sección (nivel 1: 13 pt; nivel 2: 11 pt) con regla; deja `y` bajo la regla. */
  function addSectionTitle(title: string, level: NivelToc = 1, after?: number) {
    const fontSize = level === 1 ? FONT.h1 : FONT.h2;
    const espacio = level === 1 ? SPACE.h1 : SPACE.h2;
    const lineWidth = level === 1 ? 0.5 : 0.3;
    const lineH = lineaSencilla(fontSize);
    if (y > CONTENT_TOP + 0.01) y += espacio.before;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(fontSize);
    doc.setTextColor(...COLOR_PRIMARY);
    const lines: string[] = doc.splitTextToSize(limpiarNoFinitos(title), CONTENT_WIDTH);
    const base = y + baseDesdeTope(fontSize);
    doc.text(lines, MARGIN_LEFT, base, { lineHeightFactor: HELV });
    const yRegla = base + (lines.length - 1) * lineH + TITLE_RULE_GAP;
    doc.setDrawColor(...COLOR_PRIMARY);
    doc.setLineWidth(lineWidth);
    doc.line(MARGIN_LEFT, yRegla, CONTENT_RIGHT, yRegla);
    y = yRegla + (after ?? espacio.after);
  }

  function addSubsectionTitle(number: string, title: string, keepWithMm = 14) {
    // Reservar título + un mínimo de contenido: evita títulos huérfanos al pie.
    const lineH = lineaSencilla(FONT.h3);
    checkPage(SPACE.h3.before + lineH + SPACE.h3.after + keepWithMm);
    if (!enTopeDePagina()) y += SPACE.h3.before;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(FONT.h3);
    doc.setTextColor(...COLOR_BLACK);
    doc.text(limpiarNoFinitos(`${number} ${title}`), MARGIN_LEFT, y + baseDesdeTope(FONT.h3));
    y += lineH + SPACE.h3.after;
  }

  function addSubsectionParagraph(
    number: string,
    title: string,
    text: string,
    fontSize: number = FONT.body,
    indent = 0,
    color: RGB = COLOR_BLACK
  ) {
    // Mide el párrafo ANTES del título y se lo pasa como `keepWithMm`.
    addSubsectionTitle(number, title, altoParrafo(text, fontSize, indent));
    addParagraph(text, fontSize, indent, color);
  }

  function renderNoAplicaCompacto(titulos: string[]) {
    const filas = Math.ceil(titulos.length / 2);
    checkPage(filas * NO_APLICA_ALTO_FILA);
    const anchoColumna = CONTENT_WIDTH / 2;
    titulos.forEach((titulo, i) => {
      const x = MARGIN_LEFT + (i % 2) * anchoColumna;
      const yCelda = y + Math.floor(i / 2) * NO_APLICA_ALTO_FILA;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(FONT.h3);
      doc.setTextColor(...COLOR_BLACK);
      doc.text(limpiarNoFinitos(titulo), x, yCelda + baseDesdeTope(FONT.h3));
      doc.setFont("helvetica", "normal");
      doc.setFontSize(FONT.body);
      doc.setTextColor(...COLOR_GRAY);
      const yTexto = yCelda + lineaSencilla(FONT.h3) + baseDesdeTope(FONT.body, LINE_H);
      doc.text("No aplica.", x, yTexto);
    });
    y += filas * NO_APLICA_ALTO_FILA;
  }

  const ALTO_VEREDICTO = LINE_H + SPACE.paragraph.after;

  function dibujarVeredicto(label: string) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(FONT.body);
    doc.setTextColor(...veredictoColor(label));
    doc.text(limpiarNoFinitos(label), MARGIN_LEFT, y + baseDesdeTope(FONT.body, LINE_H));
    y += ALTO_VEREDICTO;
  }

  // ─── Tarjetas y tablas ───

  /** Estilo de tarjeta único del informe: relleno gris-azulado, esquinas redondeadas. */
  function drawCardBg(x: number, cy: number, w: number, h: number) {
    doc.setFillColor(...COLOR_HEADER_BG);
    doc.roundedRect(x, cy, w, h, 2, 2, "F");
  }

  /** Tarjeta con rótulo + imagen enmarcada. `false` si la imagen no es utilizable. */
  function drawImagenCard(caption: string, dataUrl: string): boolean {
    const imgW = 58;
    const imgH = 44;
    const pad = 5;
    const headerH = 8;
    const cardW = imgW + pad * 2;
    const cardH = headerH + pad + imgH + pad;

    checkPage(cardH + SPACE.table.after);
    drawCardBg(MARGIN_LEFT, y, cardW, cardH);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(...COLOR_PRIMARY);
    doc.text(limpiarNoFinitos(caption).toUpperCase(), MARGIN_LEFT + pad, y + headerH - 3);

    try {
      doc.addImage(dataUrl, MARGIN_LEFT + pad, y + headerH + pad, imgW, imgH);
      y += cardH + SPACE.table.after;
      return true;
    } catch {
      y += headerH + 4;
      return false;
    }
  }

  const lastAutoTableFinalY = () =>
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  /** Alto real (mm) de una tabla, dibujada en un documento descartable. */
  function medirAltoTabla(opciones: OpcionesTabla): number {
    const medidor = protegerTextoWinAnsi(nuevoDocumento());
    autoTable(medidor, { ...opciones, startY: CONTENT_TOP });
    return (
      (medidor as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY -
      CONTENT_TOP
    );
  }

  // ─── Cierre: CONTENIDO, marcas de agua, pies ───

  function insertarContenido() {
    if (toc.length === 0) return;
    const TOC_TOP =
      CONTENT_TOP + baseDesdeTope(FONT.tocTitle) + TITLE_RULE_GAP + SPACE.tocTitle.after;

    const filas: FilaToc[] = toc.map(({ titulo, nivel, pagina }) => {
      doc.setFont("helvetica", nivel === 1 ? "bold" : "normal");
      doc.setFontSize(FONT.tocEntry);
      const indent = nivel === 2 ? TOC_INDENT_L2 : 0;
      const lines: string[] = doc.splitTextToSize(titulo, CONTENT_WIDTH - indent - TOC_PAGE_NUM_W);
      const alto = TOC_PASO_FILA + (lines.length - 1) * lineaSencilla(FONT.tocEntry);
      return { lines, nivel, pagina, alto };
    });

    const paginas: FilaToc[][] = [[]];
    let cursor = TOC_TOP;
    for (const fila of filas) {
      if (cursor + fila.alto > PAGE_BOTTOM) {
        paginas.push([]);
        cursor = TOC_TOP;
      }
      paginas[paginas.length - 1].push(fila);
      cursor += fila.alto;
    }

    // Encabezado en las páginas que autoTable agregó (no pasaron por `nuevaPagina`),
    // antes de insertar el índice, mientras la numeración coincide con el registro.
    for (let p = 2; p <= doc.getNumberOfPages(); p++) {
      if (!paginasConHeader.has(p)) dibujarHeader(p);
    }

    // `insertPage` corre las existentes; insertando en orden ascendente las
    // páginas de CONTENIDO quedan consecutivas tras la portada.
    const n = paginas.length;
    for (let i = 0; i < n; i++) doc.insertPage(2 + i);

    paginas.forEach((filasPagina, i) => {
      dibujarHeader(2 + i);
      y = CONTENT_TOP;
      addSectionTitle("CONTENIDO", 1, SPACE.tocTitle.after);
      let tocY = y;
      for (const fila of filasPagina) {
        const base = tocY + baseDesdeTope(FONT.tocEntry);
        doc.setFont("helvetica", fila.nivel === 1 ? "bold" : "normal");
        doc.setFontSize(FONT.tocEntry);
        doc.setTextColor(...COLOR_BLACK);
        doc.text(fila.lines, MARGIN_LEFT + (fila.nivel === 2 ? TOC_INDENT_L2 : 0), base, {
          lineHeightFactor: HELV,
        });
        doc.setFont("helvetica", "normal");
        doc.setTextColor(...COLOR_PRIMARY);
        doc.text(String(fila.pagina + n), CONTENT_RIGHT, base, { align: "right" });
        tocY += fila.alto;
      }
    });
  }

  function opacidad(valor: number) {
    const GS = (doc as unknown as { GState: GState }).GState;
    doc.setGState(new GS({ opacity: valor }) as never);
  }

  function marcasDeAgua() {
    const total = doc.getNumberOfPages();
    if (!cabecera.esFinal) {
      for (let i = 1; i <= total; i++) {
        doc.setPage(i);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(55);
        doc.setTextColor(130, 90, 242);
        opacidad(0.06);
        doc.text("PRE-INFORME", PAGE_WIDTH / 2, 150, { align: "center", angle: 45 });
        opacidad(1);
      }
      return;
    }
    if (!cabecera.marcaAguaBase64) return;
    try {
      const props = doc.getImageProperties(cabecera.marcaAguaBase64);
      const w = CONTENT_WIDTH;
      const h = (props.height / props.width) * w;
      const x = (PAGE_WIDTH - w) / 2;
      const yImg = (PAGE_HEIGHT - h) / 2;
      for (let i = 1; i <= total; i++) {
        doc.setPage(i);
        opacidad(0.08);
        doc.addImage(cabecera.marcaAguaBase64, x, yImg, w, h);
        opacidad(1);
      }
    } catch {
      // marca de agua no utilizable (asset corrupto o no decodificable): se omite
    }
  }

  function finalizar(): Blob {
    insertarContenido();
    marcasDeAgua();
    const total = doc.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
      doc.setPage(i);
      dibujarFooter(i, total);
    }
    return doc.output("blob");
  }

  return {
    get y() {
      return y;
    },
    set y(valor: number) {
      y = valor;
    },
    doc,
    autoTable,
    ALTO_VEREDICTO,
    nuevaPagina,
    checkPage,
    enTopeDePagina,
    altoParrafo,
    addParagraph,
    addSectionTitle,
    addSubsectionTitle,
    addSubsectionParagraph,
    renderNoAplicaCompacto,
    dibujarVeredicto,
    drawCardBg,
    drawImagenCard,
    medirAltoTabla,
    lastAutoTableFinalY,
    registrarToc,
    finalizar,
  };
}
