// ============================================================
//  Sección 3.A del informe PERIAPICAL: encabezado y las pruebas 3.A.1-3.A.9,
//  cada una con sus nueve subsecciones (`SUBSECCIONES_PRUEBA`), las Tablas 1-17 y
//  la evidencia gráfica. Las ediciones por visita (`conv_informe_secciones`)
//  siguen la semántica del PDF de CONVENCIONAL: `incluida=false` -> No aplica
//  compacto con el motivo; "no ejecutada" conserva el formato completo;
//  `observaciones` reemplaza el Análisis automático; `acciones_correctivas`
//  reemplaza las del catálogo.
// ============================================================

import type { SeccionInfoCatalogo } from "@/lib/equipos/catalogo-types";
import { SUBSECCIONES_PRUEBA } from "@/lib/equipos/periapical/informe-secciones";
import type { Veredicto } from "@/lib/equipos/pruebas/tipos";
import { seccionConPlantilla, type PlantillaResuelta } from "@/lib/plantillas/resolver";
import type { DatosPeriapical, EvidenciaPdf } from "../datos-periapical";
import { FONT, LINE_H, SPACE, lineaSencilla } from "../estilo-informe";
import type { Lienzo } from "../lienzo-informe";
import { tablaClaveValor, tablaConRotulo } from "./dibujo";
import {
  cargaTrabajoLevantamiento,
  notaKerma,
  tabla1,
  tabla2,
  tabla3,
  tabla4,
  tabla5,
  tabla6,
  tabla7,
  tabla8,
  tabla9,
  tabla10,
  tabla11,
  tabla12,
  tabla13,
  tabla14,
  tabla15,
  tabla16,
  tabla17,
  tecnicaColimacion,
  tecnicaLevantamiento,
  tecnicaProcesamiento,
} from "./tablas";
import { analisisPredeterminado, conceptoParrafo, etiquetaConcepto, textoAcciones } from "./textos";

export const TITULO_SECCION_PRUEBAS = "3.A. PRUEBAS DE CONTROL DE CALIDAD EN RADIOLOGÍA INTRAORAL";

/** Sección del catálogo con su concepto efectivo ya resuelto. */
export interface SeccionRender {
  cat: SeccionInfoCatalogo;
  efectivo: Veredicto;
  incluida: boolean;
}

export interface CtxSecciones {
  datos: DatosPeriapical;
  plantilla: PlantillaResuelta;
  secciones: SeccionRender[];
}

type Dibujo = (l: Lienzo, d: DatosPeriapical, cat: SeccionInfoCatalogo) => void;

const mm = (n: number | null | undefined): string | undefined =>
  n == null || !Number.isFinite(n) ? undefined : String(n).replace(".", ",");

/** Descripción de la sala (3.A.2.4) a partir de las dimensiones registradas. */
function textoSala(d: DatosPeriapical): string | undefined {
  const s = d.sala;
  if (!s) return undefined;
  const partes = [
    mm(s.ancho_m) && `Ancho: ${mm(s.ancho_m)} m`,
    mm(s.largo_m) && `Largo: ${mm(s.largo_m)} m`,
    mm(s.alto_m) && `Altura: ${mm(s.alto_m)} m`,
    mm(s.area_m2) && `Área: ${mm(s.area_m2)} m²`,
  ].filter(Boolean);
  return partes.length > 0
    ? `Las dimensiones de la sala donde se encuentra instalado el equipo de rayos X intraoral son las siguientes: ${partes.join(", ")}.`
    : undefined;
}

// ─── Resultados (subsección 4) y tablas del Análisis (subsección 5) por prueba ───

const RESULTADOS: Record<string, Dibujo> = {
  "3.A.1": (l, d) => {
    l.addParagraph(
      "Se registraron las lecturas de tasa de dosis equivalente ambiental H*(10) en los puntos de medición definidos en el diagrama radiométrico. En cada punto se realizaron varias mediciones consecutivas, registrándose el valor máximo obtenido para su posterior análisis. Los resultados se presentan en la Tabla 1."
    );
    l.addParagraph(tecnicaLevantamiento(d));
    tablaConRotulo(
      l,
      1,
      "Registro de lecturas de tasa de dosis equivalente ambiental H*(10)",
      tabla1(d)
    );
  },
  "3.A.2": (l, d, cat) => {
    if (cat.descripcionInstalacion) l.addParagraph(cat.descripcionInstalacion);
    const sala = textoSala(d);
    if (sala) l.addParagraph(sala);
    l.addParagraph("Los resultados de la inspección visual se presentan en las Tablas 3, 4 y 5.");
    tablaConRotulo(l, 3, "Inspección visual del equipo", tabla3(d));
    tablaConRotulo(l, 4, "Condiciones de operación del equipo", tabla4(d));
    tablaConRotulo(l, 5, "Elementos de protección radiológica", tabla5(d));
  },
  "3.A.3": (l, d) => {
    l.addParagraph(tecnicaColimacion(d));
    tablaConRotulo(l, 6, "Parámetros de colimación", tabla6(d));
  },
  "3.A.4": (l, d) => {
    l.addParagraph(
      "Se realizaron mediciones para cada uno de los tiempos nominales seleccionados. Los resultados obtenidos se presentan en la Tabla 7."
    );
    tablaConRotulo(l, 7, "Registro de mediciones de tiempo", tabla7(d));
  },
  "3.A.5": (l, d) => {
    l.addParagraph(
      "Se realizaron mediciones para cada uno de los valores nominales de tensión seleccionados. Los resultados obtenidos se presentan en la Tabla 9."
    );
    tablaConRotulo(l, 9, "Registro de mediciones de tensión del tubo", tabla9(d));
  },
  "3.A.6": (l, d) => {
    l.addParagraph(
      "Los valores obtenidos para la capa hemirreductora se presentan en la Tabla 11."
    );
    tablaConRotulo(l, 11, "Medición de la capa hemirreductora", tabla11(d));
  },
  "3.A.7": (l, d) => {
    l.addParagraph(
      "Los valores obtenidos para la medición del kerma en aire incidente se presentan en la Tabla 13."
    );
    tablaConRotulo(l, 13, "Medición del kerma en aire incidente", tabla13(d));
  },
  "3.A.8": (l, d) => {
    l.addParagraph(
      "Se realizaron mediciones del kerma en aire incidente para diferentes tiempos de exposición. Los resultados obtenidos se presentan en la Tabla 15."
    );
    tablaConRotulo(l, 15, "Registro de mediciones para rendimiento del tubo", tabla15(d));
  },
  "3.A.9": (l, d) => {
    for (const linea of tecnicaProcesamiento(d)) l.addParagraph(linea);
    tablaConRotulo(l, 17, "Evaluación del sistema de procesamiento de películas", tabla17(d));
  },
};

/** Tablas que acompañan al Análisis (cálculos sobre los resultados). */
const TABLAS_ANALISIS: Record<string, Dibujo> = {
  "3.A.1": (l, d) => {
    tablaClaveValor(l, cargaTrabajoLevantamiento(d));
    tablaConRotulo(l, 2, "Cálculo de la dosis equivalente anual (mSv/año)", tabla2(d));
  },
  "3.A.4": (l, d) =>
    tablaConRotulo(
      l,
      8,
      "Cálculo de exactitud y repetibilidad del tiempo de exposición",
      tabla8(d)
    ),
  "3.A.5": (l, d) =>
    tablaConRotulo(
      l,
      10,
      "Cálculo de exactitud y repetibilidad de la tensión del tubo",
      tabla10(d)
    ),
  "3.A.6": (l, d) => tablaConRotulo(l, 12, "Comparación de la capa hemirreductora", tabla12(d)),
  "3.A.7": (l, d) => {
    tablaConRotulo(l, 14, "Evaluación del kerma en aire incidente", tabla14(d));
    const nota = notaKerma(d);
    if (nota) l.addParagraph(nota);
  },
  "3.A.8": (l, d) =>
    tablaConRotulo(
      l,
      16,
      "Cálculo de rendimiento del tubo, repetibilidad y linealidad",
      tabla16(d)
    ),
};

// ─── Evidencia gráfica ───

interface FotoEvidencia {
  caption: string;
  dataUrl: string;
}

function fotosDe(d: DatosPeriapical, codigo: string): FotoEvidencia[] {
  const delCodigo = d.evidencias.filter((e) => e.prueba_codigo === codigo);
  const rotulo = (e: EvidenciaPdf): string => {
    if (e.slot === "plano_radiometrico") return "Diagrama radiométrico de la instalación";
    if (e.slot === "equipo_rayos_x") return "Equipo de rayos X";
    const elemento = d.tablas.elementos.find((x) => `elemento_${x.id}` === e.slot);
    if (elemento) return `Elemento de protección: ${elemento.descripcion}`;
    return e.descripcion?.trim() || "Evidencia gráfica";
  };
  const orden = (e: EvidenciaPdf): number =>
    e.slot === "plano_radiometrico" ? 0 : e.slot === "equipo_rayos_x" ? 1 : 2;
  return [...delCodigo]
    .sort((a, b) => orden(a) - orden(b))
    .map((e) => ({ caption: rotulo(e), dataUrl: e.dataUrl }));
}

const SIN_EVIDENCIA: Record<string, string> = {
  "3.A.1": "No se adjuntó el plano radiométrico de la instalación.",
  "3.A.2": "No se adjuntó evidencia gráfica de la inspección visual.",
};

// ─── Dibujo de una prueba ───

/** Alto de una fila de la grilla "No aplica" (título + "No aplica." + aire). */
const ALTO_FILA_NO_APLICA = lineaSencilla(FONT.h3) + LINE_H + SPACE.paragraph.after;

function parrafos(texto: string): string[] {
  return texto
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function dibujarPrueba(l: Lienzo, c: CtxSecciones, s: SeccionRender) {
  const { datos } = c;
  const codigo = s.cat.codigo;
  const cat = seccionConPlantilla(s.cat, c.plantilla);
  const fila = datos.secciones.get(codigo);
  const num = (n: number) => `${codigo}.${n}.`;
  const titulo = (n: number) => SUBSECCIONES_PRUEBA[n - 1];
  const noEjecutada = fila?.concepto === "No_favorable_no_ejecutada";
  // "No ejecutada" gana sobre el switch `incluida`: conserva el formato completo (#120).
  const noAplica = !s.incluida && !noEjecutada;

  l.checkPage(60);
  l.addSectionTitle(`${codigo} ${s.cat.nombre}`, 2);
  l.registrarToc(`${codigo} ${s.cat.nombre}`, 2);

  l.addSubsectionParagraph(num(1), titulo(1), cat.objetivo);
  l.addSubsectionParagraph(num(2), titulo(2), cat.instrumentacion);

  if (noAplica) {
    const motivo = fila?.metodologia_no_aplica?.trim() || cat.metodologiaNoAplica;
    const grilla = SUBSECCIONES_PRUEBA.slice(3).map((t, i) => `${num(i + 4)} ${t}`);
    const altoTitulo = SPACE.h3.before + lineaSencilla(FONT.h3) + SPACE.h3.after;
    // Metodología + grilla reservadas como un solo bloque.
    l.checkPage(
      altoTitulo + l.altoParrafo(motivo) + Math.ceil(grilla.length / 2) * ALTO_FILA_NO_APLICA
    );
    l.addSubsectionParagraph(num(3), titulo(3), motivo);
    l.renderNoAplicaCompacto(grilla);
    return;
  }

  l.addSubsectionParagraph(num(3), titulo(3), cat.metodologia);

  l.addSubsectionTitle(num(4), titulo(4), 14);
  RESULTADOS[codigo]?.(l, datos, cat);

  const textoAnalisis =
    fila?.observaciones?.trim() || cat.analisis?.trim() || analisisPredeterminado(codigo, datos);
  const [primero, ...resto] = parrafos(textoAnalisis);
  l.addSubsectionParagraph(num(5), titulo(5), primero ?? "");
  for (const p of resto) l.addParagraph(p);
  TABLAS_ANALISIS[codigo]?.(l, datos, cat);

  l.addSubsectionParagraph(num(6), titulo(6), cat.criterio);

  const fotos = fotosDe(datos, codigo);
  l.addSubsectionTitle(num(7), titulo(7), fotos.length > 0 ? 62 + SPACE.table.after : 14);
  if (fotos.length === 0) {
    l.addParagraph(SIN_EVIDENCIA[codigo] ?? "No se adjuntó evidencia gráfica de esta prueba.");
  }
  for (const f of fotos) l.drawImagenCard(f.caption, f.dataUrl);

  const parrafo = conceptoParrafo(codigo, s.efectivo, fila);
  l.addSubsectionTitle(
    num(8),
    titulo(8),
    l.ALTO_VEREDICTO + (parrafo ? l.altoParrafo(parrafo) : 0)
  );
  l.dibujarVeredicto(etiquetaConcepto(s.efectivo));
  if (parrafo) l.addParagraph(parrafo);

  l.addSubsectionParagraph(
    num(9),
    titulo(9),
    textoAcciones(fila?.acciones_correctivas, cat, s.efectivo, fila)
  );
}

export function dibujarPruebas(l: Lienzo, c: CtxSecciones) {
  l.checkPage(75);
  l.addSectionTitle(TITULO_SECCION_PRUEBAS);
  l.registrarToc(TITULO_SECCION_PRUEBAS);
  for (const s of c.secciones) dibujarPrueba(l, c, s);
}
