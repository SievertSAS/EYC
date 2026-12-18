// ============================================================
//  Generador del informe PERIAPICAL (FT-LEC-6a)
//  Se carga con import() dinámico desde `generarPreInforme` (despacho
//  temprano por `adaptador.formato === "periapical"`). NO importar jsPDF de
//  forma estática. NO importar `generar-pre-informe` (los activos salen de
//  `activos-informe.ts`).
//
//  Carcasa (PR2a): portada, CONTENIDO, INFORMACIÓN DE LA PRÁCTICA, INTRODUCCIÓN,
//  RESUMEN (Tabla 18), CONCEPTO, ACCIONES CORRECTIVAS y FIRMAS. Las pruebas
//  3.A.1-3.A.9 y las Tablas 1-17 llegan en la fase siguiente (PR2b).
// ============================================================

import { logger } from "@/lib/logger";
import { ROL_LABELS } from "@/lib/db/types";
import { textoFechaLarga } from "@/lib/fecha-informe";
import { conceptoEfectivo } from "@/lib/equipos/pruebas/concepto";
import type { Veredicto } from "@/lib/equipos/pruebas/tipos";
import type { SeccionInfoCatalogo } from "@/lib/equipos/catalogo-types";
import { evaluarConceptoPruebaPeri } from "@/lib/equipos/periapical/evaluacion";
import {
  obtenerPlantillaVigente,
  parrafosIntroduccion,
  seccionConPlantilla,
  type PlantillaResuelta,
} from "@/lib/plantillas/resolver";
import { areasFlotantesDeVisita, textoAreaServicio } from "@/lib/ubicaciones/flotantes";
import { descargarEvidencia } from "@/lib/supabase/storage";
import { reducirParaPdf } from "@/lib/pdf/imagen-pdf";
import { protegerTextoWinAnsi } from "@/lib/pdf/texto-winansi";
import type { AdaptadorPdfPeriapical } from "./adaptadores-pdf";
import type { DatosPeriapical } from "./datos-periapical";
import { getLogoBase64, getMarcaAguaBase64 } from "./activos-informe";
import { crearLienzo, type Lienzo } from "./lienzo-informe";
import {
  COLOR_ALT_ROW,
  COLOR_BLACK,
  COLOR_GRAY,
  COLOR_HEADER_BG,
  COLOR_PRIMARY,
  CONTENT_RIGHT,
  CONTENT_WIDTH,
  FONT,
  HELV,
  MARGIN_LEFT,
  PAGE_WIDTH,
  SPACE,
  TABLE_MARGIN,
  TITLE_RULE_GAP,
  baseDesdeTope,
  didParseVeredictoCell,
  lineaSencilla,
  pt,
  veredictoColor,
} from "./estilo-informe";

export interface OpcionesInformePeriapical {
  qrDataUrl?: string;
  usuarioGeneradorId?: string;
  plantilla?: PlantillaResuelta;
  /** Ignorado por PERIAPICAL (existe solo para compartir la firma con CONVENCIONAL). */
  conceptoReferencia28?: boolean;
}

const NO_REPORTA = "No reporta";
const SIN_ACCIONES = "No se requieren acciones correctivas";
const ACCION_NO_EJECUTADA =
  "Corregir la falla que impidió la ejecución de la prueba y reprogramar su realización en una visita posterior.";
const TEXTO_CONCEPTO =
  "Con base en los resultados obtenidos en las pruebas de control de calidad realizadas al equipo de radiografía intraoral, y de acuerdo con los criterios establecidos en los protocolos de control de calidad aplicables, se concluye que el desempeño del equipo evaluado es:";
const VIGENCIA =
  "Vigencia del Informe: Dos (2) años contados a partir de la fecha de emisión, conforme a la Resolución 1811 de 2025";

// ─── Conceptos efectivos ───

interface SeccionEfectiva {
  cat: SeccionInfoCatalogo;
  efectivo: Veredicto;
  incluida: boolean;
}

/**
 * Concepto efectivo de cada sección del catálogo completo (3.A.1-3.A.9): una
 * fila ausente cuenta como incluida (misma regla que `evaluarConceptoGeneral`).
 */
function seccionesEfectivas(datos: DatosPeriapical): SeccionEfectiva[] {
  return datos.catalogo.map((cat) => {
    const fila = datos.secciones.get(cat.codigo);
    const incluida = fila?.incluida ?? true;
    const efectivo = conceptoEfectivo(
      { prueba_codigo: cat.codigo, incluida, concepto: fila?.concepto },
      () => evaluarConceptoPruebaPeri(cat.codigo, datos.tablas)
    );
    return { cat, efectivo, incluida };
  });
}

/** Versión oficial: la visita ya fue aprobada o entregada (misma regla que CONVENCIONAL). */
export function esVersionFinal(datos: DatosPeriapical): boolean {
  return datos.visita.estado_visita === "aprobada" || datos.visita.estado_visita === "enviada";
}

/**
 * Pendiente = una sección incluida sin concepto, o marcada "No favorable no
 * ejecutada" (igual que `hayPendiente` de CONVENCIONAL). Recorre el catálogo
 * completo: una fila ausente cuenta como incluida.
 */
export function hayPruebaPendiente(datos: DatosPeriapical): boolean {
  return seccionesEfectivas(datos).some(
    (s) => s.efectivo === undefined || s.efectivo === "No_favorable_no_ejecutada"
  );
}

/**
 * Concepto general del PDF: misma regla que el PDF del CONVENCIONAL (#120).
 * NO FAVORABLE ante cualquier No conforme; si no, PENDIENTE mientras quede una
 * prueba sin concepto o "no ejecutada" (no es un fallo de conformidad, pero
 * impide dar FAVORABLE); si no, FAVORABLE.
 */
export function conceptoGeneralInforme(
  efectivos: readonly (Veredicto | undefined)[]
): "FAVORABLE" | "NO FAVORABLE" | "PENDIENTE" {
  if (efectivos.some((e) => e === "No_conforme")) return "NO FAVORABLE";
  if (efectivos.some((e) => e === undefined || e === "No_favorable_no_ejecutada")) {
    return "PENDIENTE";
  }
  return "FAVORABLE";
}

function etiquetaConcepto(v: Veredicto): string {
  switch (v) {
    case "Conforme":
      return "FAVORABLE";
    case "No_conforme":
      return "NO FAVORABLE";
    case "No_aplica":
      return "NO APLICA";
    case "No_favorable_no_ejecutada":
      return "NO EJECUTADA";
    default:
      return "PENDIENTE";
  }
}

// ─── Formato de campos ───

function textoCampo(v: string | null | undefined, fallback = NO_REPORTA): string {
  const s = (v ?? "").trim();
  return s === "" ? fallback : s;
}

/** dd/mm/aaaa para fechas ISO de solo día (sin pasar por `Date`: no corre el día). */
function textoFecha(v: string | null | undefined, fallback = NO_REPORTA): string {
  const s = (v ?? "").trim();
  if (s === "") return fallback;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : s;
}

const texto = (v: unknown): string => (v == null || v === "" ? NO_REPORTA : String(v));

function blobADataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("FileReader"));
    reader.readAsDataURL(blob);
  });
}

/** Firma (bucket) -> data URL; `undefined` si no hay o no se puede resolver. */
async function firmaDataUrl(url: string | null | undefined): Promise<string | undefined> {
  if (!url) return undefined;
  try {
    const bajada = await descargarEvidencia(url);
    return bajada ? await blobADataUrl(await reducirParaPdf(bajada)) : undefined;
  } catch (err) {
    logger.warn("pdf", "No se pudo resolver la firma del informe PERIAPICAL", err);
    return undefined;
  }
}

// ─── Bloques de la carcasa ───

interface Ctx {
  datos: DatosPeriapical;
  plantilla: PlantillaResuelta;
  esFinal: boolean;
  opts?: OpcionesInformePeriapical;
  firmaDirector?: string;
  firmaGeneracion?: string;
}

function tablaClaveValor(l: Lienzo, filas: string[][]) {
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

function dibujarPortada(l: Lienzo, c: Ctx, logoBase64: string) {
  const { doc } = l;
  const { datos, plantilla, esFinal, opts } = c;

  doc.setFillColor(...COLOR_PRIMARY);
  doc.rect(0, 0, PAGE_WIDTH, 3, "F");
  try {
    doc.addImage(logoBase64, "PNG", MARGIN_LEFT, 8, 55, 18);
  } catch {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(...COLOR_PRIMARY);
    doc.text("Sievert", MARGIN_LEFT, 20);
    doc.setFontSize(8);
    doc.text("Protección Radiológica", MARGIN_LEFT, 24);
  }

  l.y = 35;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COLOR_GRAY);
  doc.text("Informe Técnico:", MARGIN_LEFT, l.y);
  l.y += 6;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(FONT.coverTitle);
  doc.setTextColor(...COLOR_PRIMARY);
  const lineasTitulo: string[] = doc.splitTextToSize(
    `${plantilla.codigo} ${plantilla.tituloInforme}`,
    CONTENT_WIDTH
  );
  const pasoTitulo = lineaSencilla(FONT.coverTitle);
  l.y += pt(FONT.coverTitle - 13) * 0.72;
  doc.text(lineasTitulo, MARGIN_LEFT, l.y, { lineHeightFactor: HELV });
  l.y += (lineasTitulo.length - 1) * pasoTitulo + 8;

  doc.setFontSize(10);
  doc.setTextColor(...COLOR_BLACK);
  if (datos.informe?.numero_informe) {
    doc.setFont("helvetica", "bold");
    doc.text("N° de Informe:", MARGIN_LEFT, l.y);
    doc.setFont("helvetica", "normal");
    doc.text(datos.informe.numero_informe, MARGIN_LEFT + 40, l.y);
    l.y += 6;
  }
  doc.setFont("helvetica", "bold");
  doc.text("Fecha de Informe:", MARGIN_LEFT, l.y);
  doc.setFont("helvetica", "normal");
  doc.text(textoFechaLarga(datos.visita.fecha_visita), MARGIN_LEFT + 40, l.y);
  l.y += 6;
  doc.setFont("helvetica", "bold");
  doc.text("Versión:", MARGIN_LEFT, l.y);
  doc.setFont("helvetica", "normal");
  const version = datos.informe?.version_actual;
  const textoVersion = esFinal
    ? version != null
      ? String(version)
      : "OFICIAL"
    : version != null
      ? `PRE-INFORME — ${version}`
      : "PRE-INFORME";
  doc.text(textoVersion, MARGIN_LEFT + 40, l.y);

  // QR de verificación (solo si se proveyó, es decir en la versión oficial)
  if (opts?.qrDataUrl) {
    const qrSize = 26;
    const qrX = CONTENT_RIGHT - qrSize;
    try {
      doc.addImage(opts.qrDataUrl, "PNG", qrX, 8, qrSize, qrSize);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6);
      doc.setTextColor(...COLOR_GRAY);
      doc.text("Verificar informe", qrX + qrSize / 2, 8 + qrSize + 3, { align: "center" });
    } catch {
      // QR no utilizable: la portada sigue sin él
    }
  }

  // Recuadro: Identificación de la instalación
  const infoInstalacion = [
    ["Razón social:", datos.cliente?.nombre_cliente ?? NO_REPORTA],
    ["NIT:", `${datos.cliente?.nit ?? NO_REPORTA}-${datos.cliente?.digito_verificacion ?? ""}`],
    ["Sede:", datos.sede?.nombre_sede ?? NO_REPORTA],
    [
      "Área - servicio:",
      textoAreaServicio(
        datos.ubicacion?.nombre_servicio,
        areasFlotantesDeVisita(datos.visita, datos.equipo)
      ),
    ],
    ["Dirección:", datos.sede?.direccion_sede ?? datos.cliente?.direccion ?? NO_REPORTA],
    [
      "Ciudad - Departamento:",
      `${datos.sede?.ciudad ?? NO_REPORTA} - ${datos.sede?.departamento ?? NO_REPORTA}`,
    ],
  ];
  const valueX = MARGIN_LEFT + 50;
  const valueMaxWidth = MARGIN_LEFT + CONTENT_WIDTH - 5 - valueX;
  doc.setFontSize(9);
  const filasInstalacion = infoInstalacion.map(([label, value]) => ({
    label,
    lineas: doc.splitTextToSize(value, valueMaxWidth) as string[],
  }));
  const altoInstalacion = filasInstalacion.reduce((acc, f) => acc + f.lineas.length * 5, 0);

  l.y += 12;
  l.drawCardBg(MARGIN_LEFT, l.y, CONTENT_WIDTH, 20 + altoInstalacion);
  l.y += 7;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COLOR_PRIMARY);
  doc.text("Identificación de la Instalación", MARGIN_LEFT + 5, l.y);
  l.y += 6;
  doc.setFontSize(9);
  for (const { label, lineas } of filasInstalacion) {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...COLOR_BLACK);
    doc.text(label, MARGIN_LEFT + 5, l.y);
    doc.setFont("helvetica", "normal");
    doc.text(lineas, valueX, l.y);
    l.y += lineas.length * 5;
  }

  // Recuadro: Identificación de la unidad evaluada
  l.y += 14;
  l.drawCardBg(MARGIN_LEFT, l.y, CONTENT_WIDTH, 30);
  l.y += 7;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COLOR_PRIMARY);
  doc.text("Identificación de la Unidad evaluada", MARGIN_LEFT + 5, l.y);
  l.y += 6;
  doc.setFontSize(9);
  doc.setTextColor(...COLOR_BLACK);
  doc.setFont("helvetica", "normal");
  doc.text(
    datos.equipo?.tipo_instalacion === "portatil"
      ? "Equipo de radiografía intraoral portátil"
      : "Equipo de radiografía intraoral",
    MARGIN_LEFT + 5,
    l.y
  );
  l.y += 5;
  doc.text(
    `Marca: ${datos.equipo?.gen_marca ?? NO_REPORTA}    Modelo: ${datos.equipo?.gen_modelo ?? NO_REPORTA}    Serie: ${datos.equipo?.gen_numero_serie ?? NO_REPORTA}`,
    MARGIN_LEFT + 5,
    l.y
  );
  l.y += 5;

  // Vigencia (A41)
  l.y += 14;
  doc.setFillColor(255, 251, 235);
  doc.roundedRect(MARGIN_LEFT, l.y, CONTENT_WIDTH, 12, 2, 2, "F");
  doc.setDrawColor(245, 158, 11);
  doc.roundedRect(MARGIN_LEFT, l.y, CONTENT_WIDTH, 12, 2, 2, "S");
  l.y += 7;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(180, 120, 0);
  doc.text(VIGENCIA, MARGIN_LEFT + 5, l.y);
}

function dibujarInformacionPractica(l: Lienzo, c: Ctx) {
  const { datos } = c;
  const contacto = (cargo: string) => datos.contactos.find((x) => x.cargo === cargo);
  const medico = contacto("medico_responsable");
  const tecnologo = contacto("tecnologo");
  const opr = contacto("opr");
  const programar = datos.contactos.find((x) => x.para_programar);
  const naturaleza = datos.cliente?.naturaleza;

  l.nuevaPagina();
  l.addSectionTitle("INFORMACIÓN DE LA PRÁCTICA");
  l.registrarToc("INFORMACIÓN DE LA PRÁCTICA");

  l.addSubsectionTitle("", "Datos Generales");
  tablaClaveValor(l, [
    ["Fecha de Informe", textoFechaLarga(datos.visita.fecha_visita)],
    ["Nombre de la Institución", datos.cliente?.nombre_cliente ?? NO_REPORTA],
    ["Sede de ubicación de la unidad de RX", datos.sede?.nombre_sede ?? NO_REPORTA],
    ["Dirección", datos.sede?.direccion_sede ?? datos.cliente?.direccion ?? NO_REPORTA],
    ["Teléfono(s)", textoCampo(datos.cliente?.telefono)],
    [
      "Naturaleza de la Institución",
      naturaleza === "publico"
        ? "Pública"
        : naturaleza === "privado"
          ? "Privada"
          : (naturaleza ?? NO_REPORTA),
    ],
    ["Nombre del Representante Legal", textoCampo(datos.cliente?.nombre_representante_legal)],
    ["Nombre del Servicio", textoCampo(datos.ubicacion?.nombre_servicio)],
    ["Médico Responsable", medico?.nombre ?? NO_REPORTA],
    ["Tecnólogo Responsable del Servicio", tecnologo?.nombre ?? NO_REPORTA],
    ["Correo Electrónico Tecnólogo", textoCampo(tecnologo?.email)],
    ["Información de Contacto Tecnólogo (Celular / Fijo)", textoCampo(tecnologo?.telefono)],
    [
      "Oficial o encargado de protección radiológica",
      opr?.nombre ?? programar?.nombre ?? NO_REPORTA,
    ],
    ["Correo Electrónico Institución", textoCampo(datos.cliente?.email)],
    ["Responsable de la Visita", datos.responsableVisita?.nombre ?? NO_REPORTA],
    ["Cédula Responsable de la Visita", textoCampo(datos.responsableVisita?.cedula)],
  ]);

  l.checkPage(50);
  l.addSubsectionTitle("", "Datos de la Instalación e Identificación del Equipo");
  const ubic = datos.ubicacion;
  tablaClaveValor(l, [
    ["Número de la licencia para funcionamiento de equipos de RX", textoCampo(ubic?.licencia)],
    [
      "Fecha de expiración de la licencia",
      ubic?.sin_fecha_expiracion_licencia
        ? "No aplica"
        : textoFecha(ubic?.fecha_expiracion_licencia),
    ],
    ["Código de habilitación del servicio", textoCampo(ubic?.codigo_habilitacion)],
    ["Días Laborados por Semana", texto(datos.visita.dias_laborados_semana)],
    ["No. de Pacientes por Semana", texto(datos.visita.pacientes_por_semana)],
    ["kV máximo usado", texto(datos.visita.kv_maximo_usado)],
    ["% de rechazo de Radiografías", texto(datos.visita.porcentaje_rechazo)],
    ["Horas por día", texto(ubic?.horas_x_dia)],
    ["Máximo de disparos/Paciente", texto(datos.visita.max_disparos_paciente)],
    ["mAs máximo usado", texto(datos.visita.mas_maximo_usado)],
    ["No. de radiografías/semana", texto(datos.visita.radiografias_por_semana)],
  ]);
}

function dibujarIntroduccion(l: Lienzo, c: Ctx) {
  l.nuevaPagina();
  l.addSectionTitle("INTRODUCCIÓN");
  l.registrarToc("INTRODUCCIÓN");
  for (const parrafo of parrafosIntroduccion(c.plantilla)) l.addParagraph(parrafo);
}

function dibujarResumenYConcepto(l: Lienzo, c: Ctx, secciones: SeccionEfectiva[]) {
  l.checkPage(60);
  l.addSectionTitle("RESUMEN DE RESULTADOS");
  l.registrarToc("RESUMEN DE RESULTADOS");
  l.addParagraph("Tabla 18. Resumen de resultados de las pruebas de control de calidad.");

  l.autoTable(l.doc, {
    startY: l.y,
    margin: TABLE_MARGIN,
    rowPageBreak: "avoid",
    tableWidth: CONTENT_WIDTH,
    head: [["Prueba realizada", "Concepto"]],
    body: secciones.map((s) => [`${s.cat.codigo} ${s.cat.nombre}`, etiquetaConcepto(s.efectivo)]),
    theme: "grid",
    headStyles: {
      fillColor: COLOR_PRIMARY,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: FONT.tableHead,
    },
    bodyStyles: { fontSize: FONT.tableBody, textColor: COLOR_BLACK },
    alternateRowStyles: { fillColor: COLOR_ALT_ROW },
    columnStyles: { 1: { cellWidth: 34, halign: "center" } },
    didParseCell: didParseVeredictoCell(1),
  });
  l.y = l.lastAutoTableFinalY() + SPACE.table.after;

  const conceptoGeneral = conceptoGeneralInforme(secciones.map((s) => s.efectivo));

  l.checkPage(30);
  l.addSectionTitle("CONCEPTO");
  l.registrarToc("CONCEPTO");
  l.addParagraph(TEXTO_CONCEPTO);

  const { doc } = l;
  l.checkPage(lineaSencilla(14));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(...veredictoColor(conceptoGeneral));
  doc.text(conceptoGeneral, MARGIN_LEFT + CONTENT_WIDTH / 2, l.y + baseDesdeTope(14), {
    align: "center",
  });
  l.y += lineaSencilla(14) + SPACE.paragraph.after;

  if (conceptoGeneral === "PENDIENTE") {
    const sinDatos = secciones.filter((s) => s.efectivo === undefined).length;
    const noEjecutadas = secciones.filter((s) => s.efectivo === "No_favorable_no_ejecutada").length;
    if (sinDatos > 0) {
      l.addParagraph(
        sinDatos === 1
          ? "Queda 1 prueba sin datos suficientes para emitir concepto. El concepto definitivo del equipo se emitirá al completarla."
          : `Quedan ${sinDatos} pruebas sin datos suficientes para emitir concepto. El concepto definitivo del equipo se emitirá al completarlas.`
      );
    }
    if (noEjecutadas > 0) {
      l.addParagraph(
        noEjecutadas === 1
          ? "Queda 1 prueba que no se pudo ejecutar. El concepto definitivo del equipo se emitirá al realizarla."
          : `Quedan ${noEjecutadas} pruebas que no se pudieron ejecutar. El concepto definitivo del equipo se emitirá al realizarlas.`
      );
    }
  }
}

function dibujarAccionesCorrectivas(l: Lienzo, c: Ctx, secciones: SeccionEfectiva[]) {
  const acciones = secciones.flatMap((s) => {
    if (s.efectivo !== "No_conforme" && s.efectivo !== "No_favorable_no_ejecutada") return [];
    const editado = c.datos.secciones.get(s.cat.codigo)?.acciones_correctivas?.trim();
    const predeterminado =
      s.efectivo === "No_conforme"
        ? seccionConPlantilla(s.cat, c.plantilla).accionesNoConforme?.trim()
        : ACCION_NO_EJECUTADA;
    return [{ cat: s.cat, texto: editado || predeterminado || ACCION_NO_EJECUTADA }];
  });

  // Título + primer bloque reservados juntos: sin esto el título puede quedar
  // huérfano al pie de una página.
  const altoTitulo = SPACE.h1.before + baseDesdeTope(FONT.h1) + TITLE_RULE_GAP + SPACE.h1.after;
  const altoPrimero =
    acciones.length === 0
      ? l.altoParrafo(SIN_ACCIONES)
      : SPACE.h3.before +
        lineaSencilla(FONT.h3) +
        SPACE.h3.after +
        l.altoParrafo(acciones[0].texto);
  l.checkPage(altoTitulo + altoPrimero);
  l.addSectionTitle("ACCIONES CORRECTIVAS");
  l.registrarToc("ACCIONES CORRECTIVAS");

  if (acciones.length === 0) {
    l.addParagraph(SIN_ACCIONES);
    return;
  }
  for (const a of acciones) {
    l.addSubsectionParagraph(`${a.cat.codigo}.`, a.cat.nombre, a.texto);
  }
}

function dibujarFirmas(l: Lienzo, c: Ctx) {
  const { doc } = l;
  const { datos } = c;
  // Bloque completo (título + tres responsables): se reserva entero para que no
  // se parta ni se salga por el pie.
  const ALTO_FIRMAS =
    SPACE.h1.before + baseDesdeTope(FONT.h1) + TITLE_RULE_GAP + SPACE.h1.after + 3 + 110 + 2;
  l.checkPage(ALTO_FIRMAS);
  l.addSectionTitle("FIRMAS");
  // Desde acá `y` es la línea base de cada renglón del bloque.
  l.y += baseDesdeTope(FONT.body);

  // Responsable Sievert: Director Técnico configurado por el coordinador
  doc.setDrawColor(...COLOR_GRAY);
  doc.line(MARGIN_LEFT, l.y + 15, MARGIN_LEFT + 70, l.y + 15);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...COLOR_BLACK);
  doc.text("Responsable Sievert S.A.S:", MARGIN_LEFT, l.y);
  const cfg = datos.configuracionInforme;
  const directorNombre = cfg?.director_nombre?.trim();
  if (c.firmaDirector) {
    try {
      doc.addImage(c.firmaDirector, MARGIN_LEFT, l.y + 1, 40, 13);
    } catch {
      // firma no utilizable: la línea queda en blanco, igual que sin firma
    }
  }
  l.y += 20;
  doc.text(directorNombre || "Director Técnico", MARGIN_LEFT, l.y);
  l.y += 4;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COLOR_GRAY);
  const directorCedula = cfg?.director_cedula?.trim();
  if (directorNombre && directorCedula) {
    doc.text(`C.C. ${directorCedula}`, MARGIN_LEFT, l.y);
    l.y += 4;
  }
  doc.text(
    directorNombre
      ? cfg?.director_titulo?.trim() || "Director Técnico"
      : "Sievert Protección Radiológica S.A.S.",
    MARGIN_LEFT,
    l.y
  );
  const directorLicencia = cfg?.director_licencia?.trim();
  if (directorNombre && directorLicencia) {
    l.y += 4;
    doc.text(directorLicencia, MARGIN_LEFT, l.y);
  }

  // Responsable de la visita: contacto del cliente
  l.y += 15;
  doc.setDrawColor(...COLOR_GRAY);
  doc.line(MARGIN_LEFT, l.y + 15, MARGIN_LEFT + 70, l.y + 15);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...COLOR_BLACK);
  doc.text("Responsable de visita:", MARGIN_LEFT, l.y);
  l.y += 20;
  doc.text(datos.responsableVisita?.nombre ?? "—", MARGIN_LEFT, l.y);
  l.y += 4;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COLOR_GRAY);
  doc.text(`C.C. ${datos.responsableVisita?.cedula ?? "—"}`, MARGIN_LEFT, l.y);

  // Responsable de generación del documento: firma tomada del usuario
  l.y += 15;
  doc.setDrawColor(...COLOR_GRAY);
  doc.line(MARGIN_LEFT, l.y + 15, MARGIN_LEFT + 70, l.y + 15);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...COLOR_BLACK);
  doc.text("Responsable de generación de documento:", MARGIN_LEFT, l.y);
  if (c.firmaGeneracion) {
    try {
      doc.addImage(c.firmaGeneracion, MARGIN_LEFT, l.y + 1, 40, 13);
    } catch {
      // firma no utilizable: la línea queda en blanco, igual que sin firma
    }
  }
  l.y += 20;
  const generador = datos.responsableGeneracion;
  doc.text(generador?.nombre ?? "—", MARGIN_LEFT, l.y);
  l.y += 4;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COLOR_GRAY);
  doc.text(
    generador?.titulo_firma?.trim() || (generador ? ROL_LABELS[generador.cargo] : "—"),
    MARGIN_LEFT,
    l.y
  );
}

// ─── Punto de entrada ───

export async function generarInformePeriapical(
  visitaId: string,
  adaptador: AdaptadorPdfPeriapical,
  opts?: OpcionesInformePeriapical
): Promise<Blob | null> {
  const datos = await adaptador.recopilarDatos(visitaId, undefined, {
    usuarioGeneradorId: opts?.usuarioGeneradorId,
  });
  const esFinal = esVersionFinal(datos);

  // Guarda: una versión OFICIAL no puede emitirse con pruebas PENDIENTE
  // (defensa en profundidad; el llamador trata `null` como fallo). Issue #243
  // fuera de alcance: se copia la regla vigente de CONVENCIONAL. En borrador se
  // renderiza y las pruebas pendientes se marcan en el RESUMEN y el CONCEPTO.
  if (esFinal && hayPruebaPendiente(datos)) {
    logger.warn("pdf", "No se genera el informe OFICIAL: hay pruebas PENDIENTE sin concepto", {
      visitaId,
    });
    return null;
  }

  const [{ jsPDF }, { default: autoTable }, logoBase64] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    getLogoBase64(),
  ]);

  const plantilla =
    opts?.plantilla ??
    (await obtenerPlantillaVigente(
      datos.equipo?.tipo_equipo ?? "PERIAPICAL",
      datos.equipo?.tipo_instalacion ?? "fijo"
    ));
  const [firmaDirector, firmaGeneracion, marcaAguaBase64] = await Promise.all([
    firmaDataUrl(datos.configuracionInforme?.director_firma_url),
    firmaDataUrl(datos.responsableGeneracion?.firma_url),
    esFinal ? getMarcaAguaBase64() : Promise.resolve(""),
  ]);

  const nuevoDocumento = () =>
    protegerTextoWinAnsi(
      new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true })
    );
  const doc = nuevoDocumento();
  const l = crearLienzo(
    doc,
    autoTable,
    {
      logoBase64,
      textoSuperior: `Control de Calidad — ${datos.equipo?.gen_marca ?? ""} ${datos.equipo?.gen_modelo ?? ""}`,
      textoInferior: datos.cliente?.nombre_cliente ?? "",
      codigoInforme: plantilla.codigo,
      esFinal,
      numeroVersion: datos.informe?.version_actual,
      marcaAguaBase64,
    },
    () => new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
  );

  const ctx: Ctx = { datos, plantilla, esFinal, opts, firmaDirector, firmaGeneracion };
  const secciones = seccionesEfectivas(datos);

  dibujarPortada(l, ctx, logoBase64);
  dibujarInformacionPractica(l, ctx);
  dibujarIntroduccion(l, ctx);
  // PR2b: 3.A (3.A.1-3.A.9, Tablas 1-17) va aquí, entre la introducción y el resumen.
  dibujarResumenYConcepto(l, ctx, secciones);
  dibujarAccionesCorrectivas(l, ctx, secciones);
  dibujarFirmas(l, ctx);

  return l.finalizar();
}
