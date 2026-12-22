import type { jsPDF } from "jspdf";
import type autoTableType from "jspdf-autotable";
import type { RowInput, Styles } from "jspdf-autotable";
import { db } from "@/lib/db";
import { formatCapturado, formatDecimal } from "@/lib/decimal";
import type {
  Equipo,
  ParametroConsola,
  TipoInstalacion,
  VisitaEjecucion,
  UbicacionRx,
} from "@/lib/db/types";
import { muestraParametro } from "@/lib/equipos/parametros-consola";
import type { TextosPrueba } from "@/lib/plantillas/types";
import type {
  ConvLevantamientoSetup,
  ConvMedicionRadiometrica,
  ConvInspeccionItem,
  ConvElementoProteccion,
  ConvEvidencia,
  ConvResultadoPrueba,
  ConvInformeSeccion,
  ConvColimacion,
  ConvRaysafeSetup,
  ConvRaysafeMedicion,
  ConvCaeSetup,
  ConvCaeMedicion,
  ConvDdiMedicion,
  ConvUniformidadDetector,
  ConvResolucion,
  ConvBajoContraste,
  ConvCassetteInspeccion,
  ConvUniformidadCr,
  ConvMtf,
} from "@/lib/equipos/convencional/db/types";
import {
  itemsInspeccionEquipo,
  ITEMS_CONDICIONES_OPERACION,
} from "@/lib/equipos/convencional/inspeccion-items";
import { CATALOGO_SECCIONES } from "@/lib/equipos/convencional/informe-secciones";
import {
  detalle213,
  incluidaPorDefecto,
  tolerancia211Default,
  CHR_MIN,
  GRUPOS_LINEALIDAD_27,
  calcularResultado24,
  calcularResultado25,
  calcularResultado26,
  calcularResultado27,
  calcularResultado221,
  calcularResultado28,
  exactitudTiempoAplica,
  MOTIVO_NO_APLICA_EXACTITUD_TIEMPO,
  type Resultado24Grupo,
} from "@/lib/equipos/convencional/evaluacion";
import { LABEL_UNIDAD_DAP, LABEL_UNIDAD_KERMA } from "@/lib/equipos/convencional/unidades-raysafe";
import { nyquistDesdePixel } from "@/lib/equipos/convencional/nyquist";
import { promedio, desviacion } from "@/lib/equipos/convencional/estadistica";
import { mayorOIgual, menor, menorOIgual } from "@/lib/equipos/pruebas/comparar";
import { descargarEvidencia } from "@/lib/supabase/storage";
import { reducirParaPdf } from "@/lib/pdf/imagen-pdf";
import { areasFlotantesDeVisita, textoAreasFlotantes } from "@/lib/ubicaciones/flotantes";
import {
  COLOR_GRAY,
  COLOR_BLACK,
  COLOR_ALT_ROW,
  COLOR_OK,
  COLOR_BAD,
  MARGIN_LEFT,
  CONTENT_WIDTH,
  CONTENT_TOP,
  FONT,
  SPACE,
  HELV,
  TABLE_MARGIN,
  TABLE_STYLE,
  baseDesdeTope,
  lineaSencilla,
  didParseVeredictoCell,
} from "./estilo-informe";

// ============================================================
//  Secciones del pre-informe para el equipo CONVENCIONAL
//  Estructura basada en la hoja CE_NIT de la plantilla Excel.
//  Cada prueba 2.X renderiza sus resultados desde las tablas
//  conv_*; 2.1 y 2.2 tienen renderizador completo, el resto
//  usa el esqueleto genérico hasta que se implemente el suyo.
// ============================================================

// ─── Estilo ───
// Fuente única en `./estilo-informe`.

/** Contexto que el generador comparte con los renderizadores */
export interface InformeCtx {
  doc: jsPDF;
  autoTable: typeof autoTableType;
  /** Cursor vertical — getter/setter sobre la variable del generador */
  y: number;
  checkPage: (needed: number) => void;
  addParagraph: (text: string, fontSize?: number, indent?: number) => void;
  addSubsectionTitle: (number: string, title: string, keepWithMm?: number) => void;
}

// ─── Datos convencionales ───

export interface DatosConvencional {
  /** `equipo.sistema_adquisicion` (#116) -- inyectado por el caller, no se carga acá. */
  sistema_adquisicion?: string;
  /** `equipo.reporta_di`/`reporta_tei` (#111) -- inyectados por el caller. */
  reporta_di?: boolean;
  reporta_tei?: boolean;
  /** `equipo.tipo_instalacion` (#187) -- inyectado por el caller; sin marcar = fijo. */
  tipo_instalacion?: TipoInstalacion;
  /**
   * `equipo.parametros_consola` (#189) -- inyectado por el caller. Qué
   * parámetros nominales (kV, mA, tiempo, mAs) muestra el informe; null o
   * vacío = los cuatro. Solo presentación: los cálculos usan todos los valores.
   */
  parametros_consola?: ParametroConsola[] | null;
  secciones: ConvInformeSeccion[];
  setup?: ConvLevantamientoSetup;
  mediciones: ConvMedicionRadiometrica[];
  inspeccion: ConvInspeccionItem[];
  elementos: ConvElementoProteccion[];
  resultados: Map<string, ConvResultadoPrueba>;
  colimacion?: ConvColimacion;
  /** Imagen del plano radiométrico (2.1) como dataURL, si existe */
  planoRadiometrico?: { dataUrl: string; width: number; height: number };
  /** Fotografías de la 2.2 (equipo, consola, avisos, elementos) para la sección 2.2.8 */
  fotos22?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Imágenes de la 2.3 (montaje y patrón) para la sección 2.3.7 */
  fotos23?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Fotografía de montaje RaySafe para la sección 2.4.7 */
  fotos24?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Fotografía de montaje RaySafe para la sección 2.5.7 (misma imagen que 2.4) */
  fotos25?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Fotografía de montaje RaySafe para la sección 2.6.7 (misma imagen que 2.4) */
  fotos26?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Fotografía de montaje RaySafe para la sección 2.7.7 (misma imagen que 2.4) */
  fotos27?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Fotografía de montaje RaySafe para la sección 2.8.7 (misma imagen que 2.4) */
  fotos28?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Fotografía de montaje DDI para la sección 2.9.7 */
  fotos29?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Fotografía de montaje DDI para la sección 2.10.7 (misma imagen que 2.9) */
  fotos210?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Fotografías de imágenes DICOM para la sección 2.11.7 (0° y 180°) */
  fotos211?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Setup y mediciones del RaySafe (pruebas 2.4–2.8) */
  raysafeSetup?: ConvRaysafeSetup;
  raysafeMediciones: ConvRaysafeMedicion[];
  /** Mediciones DDI/EI (pruebas 2.9 y 2.10) */
  ddiMediciones: ConvDdiMedicion[];
  /** Mediciones de uniformidad del detector (prueba 2.11) */
  uniformidadDetector: ConvUniformidadDetector[];
  /** Fotografía del patrón de resolución para la sección 2.12.7 */
  fotos212?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Medición de resolución espacial (prueba 2.12) */
  resolucion?: ConvResolucion;
  /** Fotografía del patrón de bajo contraste para la sección 2.13.7 */
  fotos213?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Medición de bajo contraste (prueba 2.13) */
  bajoContraste?: ConvBajoContraste;
  /** Inspecciones de cassettes/pantallas IP (prueba 2.14) */
  cassettes: ConvCassetteInspeccion[];
  /** Mediciones de uniformidad CR por cassette (prueba 2.15) */
  uniformidadCr: ConvUniformidadCr[];
  /** Datos MTF (prueba 2.16) */
  mtf?: ConvMtf;
  /** Imagen DICOM para MTF (2.16.7) */
  fotos216?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Valores base del CAE (precarga para 2.17 y 2.20) */
  caeSetup?: ConvCaeSetup;
  /** Mediciones CAE (pruebas 2.17–2.20) */
  caeMediciones: ConvCaeMedicion[];
  /** Foto montaje CAE (2.17.7) */
  fotos217?: { label: string; dataUrl: string; width: number; height: number }[];
  /** Fotografía de montaje RaySafe para la sección 2.21.7 (misma imagen que 2.4) */
  fotos221?: { label: string; dataUrl: string; width: number; height: number }[];
}

async function blobADataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function cargarImagen(
  evidencia: ConvEvidencia | undefined
): Promise<DatosConvencional["planoRadiometrico"]> {
  if (!evidencia) return undefined;
  // El blob local solo existe en el dispositivo que capturó la foto; en
  // cualquier otro hay que bajarla del bucket con el `url_storage` del sync.
  const original =
    evidencia.blob_local instanceof Blob
      ? evidencia.blob_local
      : await descargarEvidencia(evidencia.url_storage);
  if (!original) return undefined;
  try {
    // La foto local viene a resolución de cámara: se reduce al tamaño útil (#123).
    const blob = await reducirParaPdf(original);
    const bitmap = await createImageBitmap(blob);
    const dataUrl = await blobADataUrl(blob);
    return { dataUrl, width: bitmap.width, height: bitmap.height };
  } catch {
    return undefined;
  }
}

/**
 * Deduplica filas con la misma clave natural, quedándose con la que tenga
 * más información — protege el PDF contra inserts duplicados causados por
 * la condición de carrera ya corregida en los efectos de inicialización de
 * los formularios de captura (ver grupo-a..e/page.tsx).
 */
function dedupePorClave<T>(
  rows: T[],
  claveDe: (r: T) => string,
  tieneDato: (r: T) => boolean
): T[] {
  const porClave = new Map<string, T>();
  for (const r of rows) {
    const k = claveDe(r);
    const actual = porClave.get(k);
    if (!actual || (!tieneDato(actual) && tieneDato(r))) porClave.set(k, r);
  }
  return [...porClave.values()];
}

/** Excluye filas soft-deleted de las lecturas conv_* (#51). */
const vivoConv = (r: { deleted_at?: string | null }): boolean => !r.deleted_at;

/** Opciones de `recopilarDatosConv`. */
export interface OpcionesRecopilarConv {
  /**
   * Omite la lectura de `conv_evidencias` y la resolución de imágenes (blob
   * local o descarga del bucket). Para consumidores que solo necesitan los
   * datos medidos, como el texto del "Análisis" en el editor del pre-informe.
   */
  sinImagenes?: boolean;
}

export async function recopilarDatosConv(
  visitaId: string,
  opciones: OpcionesRecopilarConv = {}
): Promise<DatosConvencional> {
  const sinImagenes = opciones.sinImagenes === true;
  const resolverImagen: typeof cargarImagen = sinImagenes ? async () => undefined : cargarImagen;
  const [
    secciones,
    setup,
    mediciones,
    inspeccionRaw,
    elementos,
    resultadosArr,
    evidencias,
    colimacion,
    raysafeSetup,
    raysafeMediciones,
    ddiMediciones,
    uniformidadDetector,
    resolucion,
    bajoContraste,
    cassettes,
    uniformidadCr,
    mtf,
    caeSetup,
    caeMediciones,
  ] = await Promise.all([
    db.conv_informe_secciones.where("visita_id").equals(visitaId).sortBy("orden"),
    // #51: el filtro de `deleted_at` estaba solo en 5 de las 17 lecturas — una
    // medición borrada de RaySafe/CAE/DDI o un ítem de inspección borrado
    // seguía saliendo en el PDF oficial. Ahora se filtra en TODAS.
    db.conv_levantamiento_setup.where("visita_id").equals(visitaId).filter(vivoConv).first(),
    db.conv_mediciones.where("visita_id").equals(visitaId).filter(vivoConv).sortBy("punto_numero"),
    db.conv_inspeccion_items.where("visita_id").equals(visitaId).filter(vivoConv).toArray(),
    db.conv_elementos_proteccion.where("visita_id").equals(visitaId).filter(vivoConv).toArray(),
    db.conv_resultados_prueba.where("visita_id").equals(visitaId).filter(vivoConv).toArray(),
    sinImagenes
      ? Promise.resolve<ConvEvidencia[]>([])
      : db.conv_evidencias.where("visita_id").equals(visitaId).filter(vivoConv).toArray(),
    db.conv_colimacion.where("visita_id").equals(visitaId).filter(vivoConv).first(),
    db.conv_raysafe_setup.where("visita_id").equals(visitaId).filter(vivoConv).first(),
    db.conv_raysafe_mediciones
      .where("visita_id")
      .equals(visitaId)
      .filter(vivoConv)
      .sortBy("toma_numero"),
    db.conv_ddi_mediciones
      .where("visita_id")
      .equals(visitaId)
      .filter(vivoConv)
      .sortBy("toma_numero"),
    db.conv_uniformidad_detector
      .where("visita_id")
      .equals(visitaId)
      .filter(vivoConv)
      .sortBy("item_numero"),
    db.conv_resolucion.where("visita_id").equals(visitaId).filter(vivoConv).first(),
    db.conv_bajo_contraste.where("visita_id").equals(visitaId).filter(vivoConv).first(),
    db.conv_cassette_inspeccion
      .where("visita_id")
      .equals(visitaId)
      .filter(vivoConv)
      .sortBy("item_numero"),
    db.conv_uniformidad_cr
      .where("visita_id")
      .equals(visitaId)
      .filter(vivoConv)
      .sortBy("item_numero"),
    db.conv_mtf.where("visita_id").equals(visitaId).filter(vivoConv).first(),
    db.conv_cae_setup.where("visita_id").equals(visitaId).filter(vivoConv).first(),
    db.conv_cae_mediciones
      .where("visita_id")
      .equals(visitaId)
      .filter(vivoConv)
      .sortBy("toma_numero"),
  ]);

  // Deduplica ítems de inspección con el mismo (sección, número) — ver
  // dedupePorClave arriba. Se queda con la fila que tenga concepto evaluado.
  const inspeccion = dedupePorClave(
    inspeccionRaw,
    (i) => `${i.seccion}-${i.item_numero}`,
    (i) => Boolean(i.concepto)
  );

  // Si el físico nunca abrió la página de pre-informe, usar el catálogo completo
  const seccionesEfectivas: ConvInformeSeccion[] =
    secciones.length > 0
      ? secciones
      : CATALOGO_SECCIONES.map((c) => ({
          visita_id: visitaId,
          prueba_codigo: c.codigo,
          orden: c.orden,
          incluida: true,
        }));

  const planoEv = evidencias.find(
    (e) => e.prueba_codigo === "2.1" && e.slot === "plano_radiometrico"
  );

  // Fotografías de la 2.2 (sección 2.2.8): slots fijos + avisos (lista dinámica) + una por elemento
  const SLOTS_FOTOS_22: [string, string][] = [
    ["equipo_rayos_x", "Equipo de rayos X"],
    ["consola", "Consola del equipo"],
  ];
  const fotos22: NonNullable<DatosConvencional["fotos22"]> = [];
  for (const [slot, label] of SLOTS_FOTOS_22) {
    const ev = evidencias.find((e) => e.prueba_codigo === "2.2" && e.slot === slot);
    const img = await resolverImagen(ev);
    if (img) fotos22.push({ label, ...img });
  }
  // Avisos de protección — lista dinámica (#66): una evidencia por aviso,
  // `slot` empieza en "aviso_", `descripcion` = título.
  const avisos = evidencias
    .filter((e) => e.prueba_codigo === "2.2" && e.slot?.startsWith("aviso_"))
    .sort((a, b) => (a.creado_en ?? "").localeCompare(b.creado_en ?? ""));
  for (const ev of avisos) {
    const img = await resolverImagen(ev);
    if (img) {
      fotos22.push({ label: ev.descripcion?.trim() || "Aviso de protección radiológica", ...img });
    }
  }
  for (const elem of elementos) {
    const ev = evidencias.find(
      (e) => e.prueba_codigo === "2.2" && e.slot === `elemento_${elem.id}`
    );
    const img = await resolverImagen(ev);
    if (img) fotos22.push({ label: "Elementos de protección radiológica", ...img });
  }

  // Fotografías de la 2.3 (sección 2.3.7): montaje y patrón de colimación
  const SLOTS_FOTOS_23: [string, string][] = [
    ["montaje_colimacion", "Montaje experimental para la verificación del sistema de colimación"],
    [
      "patron_colimacion",
      "Imagen radiográfica del patrón de colimación con la posición del rayo central",
    ],
  ];
  const fotos23: NonNullable<DatosConvencional["fotos23"]> = [];
  for (const [slot, label] of SLOTS_FOTOS_23) {
    const ev = evidencias.find((e) => e.prueba_codigo === "2.3" && e.slot === slot);
    const img = await resolverImagen(ev);
    if (img) fotos23.push({ label, ...img });
  }
  // 2.12/2.13 tienen sus propias fotos de montaje y patrón. Entre #117 y su
  // reversión se reutilizaban las de la 2.3: si la prueba no tiene foto
  // propia, la de la 2.3 queda de respaldo para no vaciar esos informes.
  const fotoPropiaO23 = (prueba: string, slot: string, slot23: string) =>
    resolverImagen(
      evidencias.find((e) => e.prueba_codigo === prueba && e.slot === slot) ??
        evidencias.find((e) => e.prueba_codigo === "2.3" && e.slot === slot23)
    );

  // Fotografía de montaje RaySafe (secciones 2.4.7 y 2.5.7 — misma imagen)
  const ev24 = evidencias.find((e) => e.prueba_codigo === "2.4" && e.slot === "montaje_raysafe");
  const img24 = await resolverImagen(ev24);
  const LABEL_MONTAJE_RAYSAFE = "Implementación de instrumentación en la prueba";
  const fotos24: NonNullable<DatosConvencional["fotos24"]> = [];
  if (img24) fotos24.push({ label: LABEL_MONTAJE_RAYSAFE, ...img24 });
  const fotos25: NonNullable<DatosConvencional["fotos25"]> = [];
  if (img24) fotos25.push({ label: LABEL_MONTAJE_RAYSAFE, ...img24 });
  const fotos26: NonNullable<DatosConvencional["fotos26"]> = [];
  if (img24) fotos26.push({ label: LABEL_MONTAJE_RAYSAFE, ...img24 });
  const fotos27: NonNullable<DatosConvencional["fotos27"]> = [];
  if (img24) fotos27.push({ label: LABEL_MONTAJE_RAYSAFE, ...img24 });
  const fotos28: NonNullable<DatosConvencional["fotos28"]> = [];
  if (img24) fotos28.push({ label: LABEL_MONTAJE_RAYSAFE, ...img24 });
  const fotos221: NonNullable<DatosConvencional["fotos221"]> = [];
  if (img24) fotos221.push({ label: LABEL_MONTAJE_RAYSAFE, ...img24 });

  // Fotografía de montaje DDI (secciones 2.9.7 y 2.10.7)
  const ev29 = evidencias.find((e) => e.prueba_codigo === "2.9" && e.slot === "montaje_ddi");
  const img29 = await resolverImagen(ev29);
  const fotos29: NonNullable<DatosConvencional["fotos29"]> = [];
  if (img29) fotos29.push({ label: "Montaje experimental para la prueba DDI/EI", ...img29 });
  const fotos210: NonNullable<DatosConvencional["fotos210"]> = [];
  if (img29)
    fotos210.push({
      label: "Montaje experimental para la prueba de repetibilidad DDI/EI",
      ...img29,
    });

  // Fotografías patrón bajo contraste para 2.13.7: montaje y patrón. El slot
  // del patrón conserva su nombre histórico (`montaje_bajo_contraste`).
  const fotos213: NonNullable<DatosConvencional["fotos213"]> = [];
  const imgMontaje213 = await fotoPropiaO23(
    "2.13",
    "montaje_experimental_bajo_contraste",
    "montaje_colimacion"
  );
  if (imgMontaje213) fotos213.push({ label: "Foto montaje experimental", ...imgMontaje213 });
  const imgPatron213 = await fotoPropiaO23("2.13", "montaje_bajo_contraste", "patron_colimacion");
  if (imgPatron213) fotos213.push({ label: "Patrón de bajo contraste", ...imgPatron213 });

  // Fotografías patrón resolución para 2.12.7: montaje + DICOM
  const fotos212: NonNullable<DatosConvencional["fotos212"]> = [];
  const imgMontaje212 = await fotoPropiaO23("2.12", "montaje_resolucion", "montaje_colimacion");
  if (imgMontaje212) fotos212.push({ label: "Foto montaje experimental", ...imgMontaje212 });
  const evDicomResolucion = evidencias.find(
    (e) => e.prueba_codigo === "2.12" && e.slot === "dicom_resolucion"
  );
  const imgDicomResolucion = await resolverImagen(evDicomResolucion);
  if (imgDicomResolucion)
    fotos212.push({
      label: "Radiografía del patrón de resolución espacial",
      ...imgDicomResolucion,
    });

  // Evidencia gráfica MTF para 2.16.7: curva horizontal, objeto borde
  // (imagen DICOM ya capturada), curva vertical -- en ese orden.
  const evCurvaH = evidencias.find(
    (e) => e.prueba_codigo === "2.16" && e.slot === "curva_mtf_horizontal"
  );
  const evObjetoBorde = evidencias.find(
    (e) => e.prueba_codigo === "2.16" && e.slot === "dicom_mtf"
  );
  const evCurvaV = evidencias.find(
    (e) => e.prueba_codigo === "2.16" && e.slot === "curva_mtf_vertical"
  );
  const [imgCurvaH, imgObjetoBorde, imgCurvaV] = await Promise.all([
    resolverImagen(evCurvaH),
    resolverImagen(evObjetoBorde),
    resolverImagen(evCurvaV),
  ]);
  const fotos216: NonNullable<DatosConvencional["fotos216"]> = [];
  if (imgCurvaH) fotos216.push({ label: "MTF Horizontal", ...imgCurvaH });
  if (imgObjetoBorde) fotos216.push({ label: "Objeto borde", ...imgObjetoBorde });
  if (imgCurvaV) fotos216.push({ label: "MTF vertical", ...imgCurvaV });

  // Foto montaje CAE para 2.17.7
  const ev217 = evidencias.find((e) => e.prueba_codigo === "2.17" && e.slot === "montaje_cae");
  const img217 = await resolverImagen(ev217);
  const fotos217: NonNullable<DatosConvencional["fotos217"]> = [];
  if (img217)
    fotos217.push({
      label: "Montaje experimental para la prueba de sensibilidad del CAE",
      ...img217,
    });

  // Fotografías DICOM para 2.11.7 (0° y 180°)
  const SLOTS_FOTOS_211: [string, string][] = [
    ["dicom_0", "Orientación inicial 0°"],
    ["dicom_180", "Orientación final 180°"],
  ];
  const fotos211: NonNullable<DatosConvencional["fotos211"]> = [];
  for (const [slot, label] of SLOTS_FOTOS_211) {
    const ev = evidencias.find((e) => e.prueba_codigo === "2.11" && e.slot === slot);
    const img = await resolverImagen(ev);
    if (img) fotos211.push({ label, ...img });
  }

  return {
    secciones: seccionesEfectivas,
    setup,
    mediciones,
    inspeccion,
    elementos,
    resultados: new Map(resultadosArr.map((r) => [r.prueba_codigo, r])),
    colimacion,
    planoRadiometrico: await resolverImagen(planoEv),
    fotos22,
    fotos23,
    fotos24,
    fotos25,
    fotos26,
    fotos27,
    fotos28,
    fotos29,
    fotos210,
    fotos211,
    fotos212,
    fotos213,
    raysafeSetup,
    raysafeMediciones,
    ddiMediciones,
    uniformidadDetector,
    resolucion,
    bajoContraste,
    cassettes,
    uniformidadCr,
    mtf,
    fotos216,
    caeSetup,
    caeMediciones: caeMediciones ?? [],
    fotos217,
    fotos221,
  };
}

/**
 * Inyecta en `conv` los datos que viven en el equipo y no en las tablas conv_*.
 * #116: `sistema_adquisicion` determina la tolerancia de la 2.11 y la
 * aplicabilidad de 2.14/2.15. #187: `tipo_instalacion` (portátil) cambia el
 * valor inicial del switch del CAE y algunos textos. #111: `reporta_di`/`reporta_tei` controlan si se
 * muestran las columnas D.I./TEI de 2.9/2.10 y 2.15 (por defecto, sí).
 * #189: `parametros_consola` decide qué parámetros nominales cita el informe.
 */
export function inyectarDatosEquipo(
  conv: DatosConvencional,
  equipo:
    | Pick<
        Equipo,
        | "sistema_adquisicion"
        | "reporta_di"
        | "reporta_tei"
        | "tipo_instalacion"
        | "parametros_consola"
      >
    | undefined
): void {
  conv.sistema_adquisicion = equipo?.sistema_adquisicion;
  conv.reporta_di = equipo?.reporta_di ?? true;
  conv.reporta_tei = equipo?.reporta_tei ?? true;
  conv.tipo_instalacion = equipo?.tipo_instalacion ?? "fijo";
  conv.parametros_consola = equipo?.parametros_consola ?? null;
  // #187: si el pre-informe nunca se abrió, las secciones son las del
  // catálogo (sin id): se les aplica el valor inicial del switch según el
  // equipo, el mismo con el que el editor las crearía.
  for (const s of conv.secciones) {
    if (!s.id) s.incluida = incluidaPorDefecto(s.prueba_codigo, conv);
  }
}

// ─── Helpers de render ───

/** #189: `true` si el informe muestra el parámetro nominal `p` para este equipo. */
function ver(conv: DatosConvencional, p: ParametroConsola): boolean {
  return muestraParametro(conv.parametros_consola, p);
}

/**
 * Columna de una tabla que puede ocultarse según los parámetros de la consola
 * (#189). Sin `param`, la columna siempre se muestra.
 */
interface ColumnaParam<T> {
  head: string;
  valor: (fila: T) => string;
  param?: ParametroConsola;
}

/** Columnas visibles para el equipo, en el orden dado. */
function columnasVisibles<T>(conv: DatosConvencional, cols: ColumnaParam<T>[]): ColumnaParam<T>[] {
  return cols.filter((c) => !c.param || ver(conv, c.param));
}

function num(v: number | undefined | null): number {
  return v == null || isNaN(v) ? 0 : v;
}

function fmt(v: number | undefined | null, decimals = 1): string {
  return formatDecimal(v, decimals);
}

function capitalizar(s: string | undefined): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "—";
}

function conceptoLabel(c: string | undefined): string {
  if (c === "Conforme") return "Conforme";
  if (c === "No_conforme") return "No conforme";
  if (c === "No_aplica") return "No aplica";
  return "—";
}

/** `true` si el cursor está al inicio del área de contenido (se omite el aire "antes"). */
function enTopeDePagina(ctx: InformeCtx): boolean {
  return ctx.y <= CONTENT_TOP + 0.01;
}

/**
 * Rótulo de tabla en negrita (estilo CE_NIT). `ctx.y` es el tope de la caja:
 * aplica el aire antes/después del rótulo y deja el cursor en el tope de la tabla.
 */
function addCaption(ctx: InformeCtx, text: string) {
  const { doc } = ctx;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(FONT.tableCaption);
  const lineas: string[] = doc.splitTextToSize(text, CONTENT_WIDTH);
  const lineH = lineaSencilla(FONT.tableCaption);
  ctx.checkPage(SPACE.tableCaption.before + lineas.length * lineH + SPACE.tableCaption.after);
  if (!enTopeDePagina(ctx)) ctx.y += SPACE.tableCaption.before;
  // checkPage puede agregar página nueva y addHeader cambia font/color
  doc.setFont("helvetica", "bold");
  doc.setFontSize(FONT.tableCaption);
  doc.setTextColor(...COLOR_GRAY);
  doc.text(lineas, MARGIN_LEFT, ctx.y + baseDesdeTope(FONT.tableCaption), {
    lineHeightFactor: HELV,
  });
  ctx.y += lineas.length * lineH + SPACE.tableCaption.after;
}

/**
 * Rótulo intermedio en negrita dentro de una subsección (p. ej. "a) Evaluación
 * del rendimiento…" en la 2.7). Mismo aire que un título 3, cuerpo de párrafo.
 */
function addEtiqueta(ctx: InformeCtx, text: string) {
  const { doc } = ctx;
  const lineH = lineaSencilla(FONT.body);
  ctx.checkPage(SPACE.h3.before + lineH + SPACE.h3.after + 8);
  if (!enTopeDePagina(ctx)) ctx.y += SPACE.h3.before;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(FONT.body);
  doc.setTextColor(...COLOR_BLACK);
  doc.text(text, MARGIN_LEFT, ctx.y + baseDesdeTope(FONT.body));
  ctx.y += lineH + SPACE.h3.after;
}

/** Pie de figura ya partido en líneas, con su alto total (aire antes y después incluido). */
interface PieFigura {
  lineas: string[];
  alto: number;
}

function prepararPieFigura(doc: jsPDF, texto: string, ancho: number): PieFigura {
  doc.setFont("helvetica", "italic");
  doc.setFontSize(FONT.figureCaption);
  const lineas: string[] = doc.splitTextToSize(texto, ancho);
  const alto =
    SPACE.figureCaption.before +
    lineas.length * lineaSencilla(FONT.figureCaption) +
    SPACE.figureCaption.after;
  return { lineas, alto };
}

/** Dibuja el pie de figura (itálica gris) bajo una imagen cuyo borde inferior es `yImagenFin`. */
function dibujarPieFigura(
  doc: jsPDF,
  pie: PieFigura,
  x: number,
  yImagenFin: number,
  align: "left" | "center"
) {
  doc.setFont("helvetica", "italic");
  doc.setFontSize(FONT.figureCaption);
  doc.setTextColor(...COLOR_GRAY);
  const base = yImagenFin + SPACE.figureCaption.before + baseDesdeTope(FONT.figureCaption);
  doc.text(pie.lineas, x, base, { align, lineHeightFactor: HELV });
}

/**
 * Rótulo de figura, numerado por prueba: `Fig. 2.3.1. Montaje experimental…`.
 * `n` arranca en 1 dentro de cada prueba. `desc` es solo la descripción (sin
 * prefijo "Fig." ni número — eso lo pone esta función).
 */
function figCaption(codigo: string, n: number, desc: string): string {
  const limpio = desc.replace(/^Fig\.?\s*(\d+(\.\d+)*\.?\s*)?/i, "").trim();
  return `Fig. ${codigo}.${n}. ${limpio}`;
}

function finalY(doc: jsPDF): number {
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}

/**
 * Colorea las celdas de concepto de una tabla (verde/rojo/ámbar).
 * Alias de `didParseVeredictoCell` (fuente única en `estilo-informe`).
 */
const colorearConcepto = didParseVeredictoCell;

// ─── Renderizador 2.1: Levantamiento radiométrico ───

function render21(ctx: InformeCtx, visita: VisitaEjecucion, conv: DatosConvencional): number {
  const { doc, autoTable } = ctx;
  const setup = conv.setup;
  const cod = "2.1";

  // .4 Resultados
  ctx.addSubsectionTitle(`${cod}.4.`, "Resultados");
  ctx.addParagraph(
    "Se registraron las lecturas de tasa de dosis equivalente ambiental H*(10) en los puntos de medición definidos en el diagrama radiométrico. Las mediciones se realizaron utilizando la técnica radiográfica máxima empleada en la práctica clínica del equipo evaluado."
  );

  // Técnica utilizada y fondo natural — tabla compacta de 4 columnas (clave/valor).
  // #189: solo los parámetros que muestra la consola, reacomodados de a dos por
  // fila (sin huecos); si queda uno solo en la última fila, ocupa el ancho completo.
  const tecnica = (
    [
      ["kv", "Tensión (kV)", setup?.tecnica_kv],
      ["tiempo", "Tiempo (s)", setup?.tecnica_tiempo_s],
      ["ma", "Corriente (mA)", setup?.tecnica_ma],
      ["mas", "Exposición (mAs)", setup?.tecnica_mas],
    ] as const
  )
    .filter(([p]) => ver(conv, p))
    .map(([, label, v]) => [label, formatCapturado(v)] as const);
  const filasTecnica: RowInput[] = [];
  for (let i = 0; i < tecnica.length; i += 2) {
    const [a, b] = [tecnica[i], tecnica[i + 1]];
    filasTecnica.push(
      b
        ? [a[0], a[1], b[0], b[1]]
        : [
            a[0],
            {
              content: a[1],
              colSpan: 3,
              styles: { fontStyle: "normal", fillColor: [255, 255, 255] },
            },
          ]
    );
  }
  ctx.checkPage(24);
  addCaption(ctx, "Técnica radiográfica utilizada en la prueba");
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    body: [
      ...filasTecnica,
      [
        "Fondo natural (mSv/h)",
        {
          content:
            setup?.fondo_natural_usv_h != null
              ? formatCapturado(setup.fondo_natural_usv_h / 1000)
              : "—",
          colSpan: 3,
          styles: { fontStyle: "normal", fillColor: [255, 255, 255] },
        },
      ],
    ],
    columnStyles: {
      0: { cellWidth: 45, fontStyle: "bold", fillColor: COLOR_ALT_ROW },
      1: { cellWidth: 40 },
      2: { cellWidth: 45, fontStyle: "bold", fillColor: COLOR_ALT_ROW },
      3: { cellWidth: 40 },
    },
  });
  ctx.y = finalY(doc) + SPACE.table.after;
  ctx.addParagraph(
    "En cada punto se realizaron varias mediciones consecutivas, registrándose el valor máximo obtenido para su posterior análisis. Los resultados se presentan a continuación."
  );

  if (conv.mediciones.length === 0) {
    ctx.addParagraph("Sin mediciones registradas.");
  } else {
    ctx.checkPage(30);
    addCaption(
      ctx,
      "Tabla 2.1.1. Registro de lecturas de tasa de dosis equivalente ambiental H*(10)"
    );
    autoTable(doc, {
      ...TABLE_STYLE,
      startY: ctx.y,
      head: [["Sitio", "Punto de Medición", "Lectura (mSv/h)"]],
      body: conv.mediciones.map((m) => [
        String(m.punto_numero),
        m.ubicacion_descripcion || "—",
        formatCapturado(m.tasa_dosis_msv_h),
      ]),
      columnStyles: { 0: { cellWidth: 14 } },
    });
    ctx.y = finalY(doc) + SPACE.table.after;
  }

  // .5 Análisis (carga de trabajo + tabla de dosis anual)
  ctx.addSubsectionTitle(`${cod}.5.`, "Análisis");
  ctx.addParagraph(
    "Las lecturas de tasa de dosis equivalente ambiental H*(10) obtenidas en los puntos de medición fueron utilizadas para estimar la dosis equivalente anual en cada una de las áreas evaluadas. La estimación se realizó considerando la carga de trabajo del equipo, el factor de uso del haz y el factor de ocupación de cada área, siguiendo la metodología descrita en el documento IAEA-TECDOC-1958."
  );

  const nr = num(visita.radiografias_por_semana);
  const masMax = num(visita.mas_maximo_usado);
  const wEstimada = (nr * masMax) / 60;
  const wEstandar = setup?.w_estandar ?? 160;
  const wUsado = Math.max(wEstimada, wEstandar);
  const semanas = setup?.semanas_laborales ?? 50;

  ctx.checkPage(34);
  addCaption(ctx, "Carga de trabajo");
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [["Parámetro", "Valor"]],
    body: [
      ["Radiografías por semana (NR)", formatCapturado(nr)],
      ["Exposición máxima clínica (mAs)", formatCapturado(masMax)],
      ["Carga de trabajo W estimada (mA·min/sem)", fmt(wEstimada)],
      ["Carga de trabajo estándar (mA·min/sem)", fmt(wEstandar, 0)],
      ["Carga de trabajo W usada = max(estimada, estándar)", fmt(wUsado)],
      // #189: si la consola no muestra la corriente se cita la exposición (mAs)
      // de la técnica de la prueba. Solo presentación: el cálculo sigue con mA.
      ...(ver(conv, "ma")
        ? [["Corriente utilizada en la prueba I (mA)", formatCapturado(setup?.tecnica_ma)]]
        : ver(conv, "mas")
          ? [["Exposición utilizada en la prueba (mAs)", formatCapturado(setup?.tecnica_mas)]]
          : []),
      ["Factor de uso (U)", "Según punto de medición (Tabla 2.1.2)"],
      ["Semanas laborales", fmt(semanas, 0)],
    ],
    columnStyles: { 0: { cellWidth: 110 } },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  if (conv.mediciones.length > 0) {
    ctx.checkPage(30);
    addCaption(ctx, "Tabla 2.1.2. Cálculo de la dosis equivalente anual (mSv/año)");
    autoTable(doc, {
      ...TABLE_STYLE,
      startY: ctx.y,
      head: [
        [
          "Sitio",
          "Punto de Medición",
          "T",
          "U",
          "Dosis Anual (mSv/año)",
          "Tipo de área",
          "Concepto",
        ],
      ],
      body: conv.mediciones.map((m) => [
        String(m.punto_numero),
        m.ubicacion_descripcion || "—",
        // T con hasta 3 decimales y sin ceros de relleno. `formatDecimal` sin
        // `decimals` ya lo hace (maximumFractionDigits 3, minimum 0); el
        // `.replace(/\.?0+$/)` anterior asumía punto decimal y dejaba "1," con
        // valores enteros ahora que se formatea con coma (es-CO).
        formatCapturado(m.factor_ocupacion_t),
        formatCapturado(m.factor_uso_u),
        m.dosis_anual_msv != null ? formatDecimal(m.dosis_anual_msv, 6) : "—",
        capitalizar(m.tipo_area),
        conceptoLabel(m.concepto),
      ]),
      columnStyles: { 0: { cellWidth: 12 } },
      didParseCell: colorearConcepto(6),
    });
    ctx.y = finalY(doc) + SPACE.table.after;
  }

  // .6 Criterio (lo agrega el generador con el texto del catálogo)
  // .7 Diagrama radiométrico
  return 6;
}

/** Subsección extra de la 2.1: diagrama radiométrico (después del criterio) */
export function renderDiagramaRadiometrico(ctx: InformeCtx, conv: DatosConvencional, sub: number) {
  const plano = conv.planoRadiometrico;
  if (!plano) {
    ctx.addSubsectionTitle(`2.1.${sub}.`, "Diagrama radiométrico");
    ctx.addParagraph("No se adjuntó el plano radiométrico de la instalación.");
    return;
  }
  const maxW = 130;
  const maxH = 90;
  const scale = Math.min(maxW / plano.width, maxH / plano.height);
  const w = plano.width * scale;
  const h = plano.height * scale;
  const pie = prepararPieFigura(
    ctx.doc,
    figCaption("2.1", 1, "Diagrama Radiométrico"),
    CONTENT_WIDTH
  );
  // Título + imagen + pie se reservan como un solo bloque: sin esto el título
  // queda huérfano al final de la página y el diagrama salta a la siguiente.
  ctx.addSubsectionTitle(`2.1.${sub}.`, "Diagrama radiométrico", h + pie.alto);
  try {
    const x = MARGIN_LEFT + (CONTENT_WIDTH - w) / 2;
    ctx.doc.addImage(plano.dataUrl, x, ctx.y, w, h);
    dibujarPieFigura(ctx.doc, pie, MARGIN_LEFT + CONTENT_WIDTH / 2, ctx.y + h, "center");
    ctx.y += h + pie.alto;
  } catch {
    ctx.addParagraph("No fue posible incluir la imagen del plano radiométrico.");
  }
}

/** Subsección de evidencia de la 2.2: fotos de la inspección (equipo, consola, avisos, elementos) */
export function renderFotos22(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.2") {
  const { doc } = ctx;
  const fotos = conv.fotos22 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica de la inspección visual.");
    return;
  }

  const gap = 6;
  const colW = (CONTENT_WIDTH - gap) / 2; // ancho por columna (mm)
  const maxImgH = 55;

  for (let i = 0; i < fotos.length; i += 2) {
    const pair = fotos.slice(i, i + 2).map((f) => {
      const scale = Math.min(colW / f.width, maxImgH / f.height);
      return { ...f, w: f.width * scale, h: f.height * scale };
    });
    const pies = pair.map((r, idx) =>
      prepararPieFigura(doc, figCaption(codigo, i + idx + 1, r.label), colW)
    );
    // imagen + rótulo
    const rowH = Math.max(...pair.map((r) => r.h)) + Math.max(...pies.map((pie) => pie.alto));
    ctx.checkPage(rowH);
    const startY = ctx.y;

    pair.forEach((r, idx) => {
      const x = MARGIN_LEFT + idx * (colW + gap);
      try {
        doc.addImage(r.dataUrl, x, startY, r.w, r.h);
      } catch {
        // imagen no renderizable — se omite el cuadro
      }
      dibujarPieFigura(doc, pies[idx], x, startY + r.h, "left");
    });

    ctx.y = startY + rowH;
  }
}

/** Subsección de evidencia de la 2.3: montaje experimental y patrón radiográfico de colimación */
export function renderFotos23(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.3") {
  const { doc } = ctx;
  const fotos = conv.fotos23 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica del montaje experimental.");
    return;
  }

  const gap = 6;
  const colW = (CONTENT_WIDTH - gap) / 2;
  const maxImgH = 70;

  for (let i = 0; i < fotos.length; i += 2) {
    const pair = fotos.slice(i, i + 2).map((f) => {
      const scale = Math.min(colW / f.width, maxImgH / f.height);
      return { ...f, w: f.width * scale, h: f.height * scale };
    });
    const pies = pair.map((r, idx) =>
      prepararPieFigura(doc, figCaption(codigo, i + idx + 1, r.label), colW)
    );
    // imagen + rótulo
    const rowH = Math.max(...pair.map((r) => r.h)) + Math.max(...pies.map((pie) => pie.alto));
    ctx.checkPage(rowH);
    const startY = ctx.y;

    pair.forEach((r, idx) => {
      const x = MARGIN_LEFT + idx * (colW + gap);
      try {
        doc.addImage(r.dataUrl, x, startY, r.w, r.h);
      } catch {
        // imagen no renderizable
      }
      dibujarPieFigura(doc, pies[idx], x, startY + r.h, "left");
    });

    ctx.y = startY + rowH;
  }
}

/** Subsección de evidencia de la 2.4: fotografía del montaje con sensor RaySafe */
export function renderFotos24(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.4") {
  const { doc } = ctx;
  const fotos = conv.fotos24 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica del montaje experimental.");
    return;
  }
  let nFig = 0;
  for (const f of fotos) {
    const maxW = CONTENT_WIDTH * 0.5;
    const maxH = 80;
    const scale = Math.min(maxW / f.width, maxH / f.height, 1);
    const w = f.width * scale;
    const h = f.height * scale;
    const pie = prepararPieFigura(doc, figCaption(codigo, ++nFig, f.label), CONTENT_WIDTH);
    ctx.checkPage(h + pie.alto);
    const x = MARGIN_LEFT + (CONTENT_WIDTH - w) / 2;
    try {
      doc.addImage(f.dataUrl, x, ctx.y, w, h);
    } catch {
      // imagen no renderizable
    }
    dibujarPieFigura(doc, pie, MARGIN_LEFT + CONTENT_WIDTH / 2, ctx.y + h, "center");
    ctx.y += h + pie.alto;
  }
}

/** Subsección 2.8.7: fotografía del montaje con sensor RaySafe */
export function renderFotos28(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.8") {
  const { doc } = ctx;
  const fotos = conv.fotos28 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica del montaje experimental.");
    return;
  }
  let nFig = 0;
  for (const f of fotos) {
    const maxW = CONTENT_WIDTH * 0.5;
    const maxH = 80;
    const scale = Math.min(maxW / f.width, maxH / f.height, 1);
    const w = f.width * scale;
    const h = f.height * scale;
    const pie = prepararPieFigura(doc, figCaption(codigo, ++nFig, f.label), CONTENT_WIDTH);
    ctx.checkPage(h + pie.alto);
    const x = MARGIN_LEFT + (CONTENT_WIDTH - w) / 2;
    try {
      doc.addImage(f.dataUrl, x, ctx.y, w, h);
    } catch {
      // imagen no renderizable
    }
    dibujarPieFigura(doc, pie, MARGIN_LEFT + CONTENT_WIDTH / 2, ctx.y + h, "center");
    ctx.y += h + pie.alto;
  }
}

/** Subsección 2.9.7: fotografía del montaje DDI/EI */
export function renderFotos29(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.9") {
  const { doc } = ctx;
  const fotos = conv.fotos29 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica del montaje experimental.");
    return;
  }
  let nFig = 0;
  for (const f of fotos) {
    const maxW = CONTENT_WIDTH * 0.5;
    const maxH = 80;
    const scale = Math.min(maxW / f.width, maxH / f.height, 1);
    const w = f.width * scale;
    const h = f.height * scale;
    const pie = prepararPieFigura(doc, figCaption(codigo, ++nFig, f.label), CONTENT_WIDTH);
    ctx.checkPage(h + pie.alto);
    const x = MARGIN_LEFT + (CONTENT_WIDTH - w) / 2;
    try {
      doc.addImage(f.dataUrl, x, ctx.y, w, h);
    } catch {
      // imagen no renderizable
    }
    dibujarPieFigura(doc, pie, MARGIN_LEFT + CONTENT_WIDTH / 2, ctx.y + h, "center");
    ctx.y += h + pie.alto;
  }
}

/** Subsección 2.13.7: fotografía del patrón de bajo contraste */
export function renderFotos213(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.13") {
  const { doc } = ctx;
  const fotos = conv.fotos213 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica del patrón de bajo contraste.");
    return;
  }
  let nFig = 0;
  for (const f of fotos) {
    const maxW = CONTENT_WIDTH * 0.7;
    const scale = Math.min(maxW / f.width, 100 / f.height, 1);
    const w = f.width * scale;
    const h = f.height * scale;
    const pie = prepararPieFigura(doc, figCaption(codigo, ++nFig, f.label), CONTENT_WIDTH);
    ctx.checkPage(h + pie.alto);
    const x = MARGIN_LEFT + (CONTENT_WIDTH - w) / 2;
    try {
      doc.addImage(f.dataUrl, x, ctx.y, w, h);
    } catch {
      /* no renderizable */
    }
    dibujarPieFigura(doc, pie, MARGIN_LEFT + CONTENT_WIDTH / 2, ctx.y + h, "center");
    ctx.y += h + pie.alto;
  }
}

/** Subsección de evidencia de la 2.12: fotografía del patrón de resolución espacial */
export function renderFotos212(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.12") {
  const { doc } = ctx;
  const fotos = conv.fotos212 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica del patrón de resolución.");
    return;
  }
  const fotosPerRow = 2;
  const colW = CONTENT_WIDTH / fotosPerRow;
  for (let i = 0; i < fotos.length; i += fotosPerRow) {
    const grupo = fotos.slice(i, i + fotosPerRow);
    const maxH = 80;
    const scales = grupo.map((f) => Math.min((colW * 0.9) / f.width, maxH / f.height, 1));
    const rowH = Math.max(...grupo.map((f, j) => f.height * scales[j]));
    const pies = grupo.map((f, j) =>
      prepararPieFigura(doc, figCaption(codigo, i + j + 1, f.label), colW - 4)
    );
    const altoPies = Math.max(...pies.map((pie) => pie.alto));
    ctx.checkPage(rowH + altoPies);
    grupo.forEach((f, j) => {
      const scale = scales[j];
      const w = f.width * scale;
      const h = f.height * scale;
      const x = MARGIN_LEFT + j * colW + (colW - w) / 2;
      try {
        doc.addImage(f.dataUrl, x, ctx.y, w, h);
      } catch {
        /* no renderizable */
      }
      dibujarPieFigura(doc, pies[j], MARGIN_LEFT + j * colW + colW / 2, ctx.y + rowH, "center");
    });
    ctx.y += rowH + altoPies;
  }
}

/** Subsección de evidencia de la 2.11: imágenes DICOM de uniformidad (0° y 180°) */
export function renderFotos211(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.11") {
  const { doc } = ctx;
  const fotos = conv.fotos211 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntaron imágenes DICOM de la prueba de uniformidad.");
    return;
  }
  const fotosPerRow = 2;
  const colW = CONTENT_WIDTH / fotosPerRow;
  for (let i = 0; i < fotos.length; i += fotosPerRow) {
    const grupo = fotos.slice(i, i + fotosPerRow);
    const maxH = 80;
    const scales = grupo.map((f) => Math.min((colW * 0.9) / f.width, maxH / f.height, 1));
    const rowH = Math.max(...grupo.map((f, j) => f.height * scales[j]));
    const pies = grupo.map((f, j) =>
      prepararPieFigura(doc, figCaption(codigo, i + j + 1, f.label), colW - 4)
    );
    const altoPies = Math.max(...pies.map((pie) => pie.alto));
    ctx.checkPage(rowH + altoPies);
    grupo.forEach((f, j) => {
      const scale = scales[j];
      const w = f.width * scale;
      const h = f.height * scale;
      const x = MARGIN_LEFT + j * colW + (colW - w) / 2;
      try {
        doc.addImage(f.dataUrl, x, ctx.y, w, h);
      } catch {
        /* no renderizable */
      }
      dibujarPieFigura(doc, pies[j], MARGIN_LEFT + j * colW + colW / 2, ctx.y + rowH, "center");
    });
    ctx.y += rowH + altoPies;
  }
}

/** Subsección de evidencia de la 2.10: fotografía del montaje DDI/EI (repetibilidad) */
export function renderFotos210(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.10") {
  const { doc } = ctx;
  const fotos = conv.fotos210 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica del montaje experimental.");
    return;
  }
  let nFig = 0;
  for (const f of fotos) {
    const maxW = CONTENT_WIDTH * 0.5;
    const maxH = 80;
    const scale = Math.min(maxW / f.width, maxH / f.height, 1);
    const w = f.width * scale;
    const h = f.height * scale;
    const pie = prepararPieFigura(doc, figCaption(codigo, ++nFig, f.label), CONTENT_WIDTH);
    ctx.checkPage(h + pie.alto);
    const x = MARGIN_LEFT + (CONTENT_WIDTH - w) / 2;
    try {
      doc.addImage(f.dataUrl, x, ctx.y, w, h);
    } catch {
      // imagen no renderizable
    }
    dibujarPieFigura(doc, pie, MARGIN_LEFT + CONTENT_WIDTH / 2, ctx.y + h, "center");
    ctx.y += h + pie.alto;
  }
}

/** Subsección 2.7.7: fotografía del montaje con sensor RaySafe */
export function renderFotos27(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.7") {
  const { doc } = ctx;
  const fotos = conv.fotos27 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica del montaje experimental.");
    return;
  }
  let nFig = 0;
  for (const f of fotos) {
    const maxW = CONTENT_WIDTH * 0.5;
    const maxH = 80;
    const scale = Math.min(maxW / f.width, maxH / f.height, 1);
    const w = f.width * scale;
    const h = f.height * scale;
    const pie = prepararPieFigura(doc, figCaption(codigo, ++nFig, f.label), CONTENT_WIDTH);
    ctx.checkPage(h + pie.alto);
    const x = MARGIN_LEFT + (CONTENT_WIDTH - w) / 2;
    try {
      doc.addImage(f.dataUrl, x, ctx.y, w, h);
    } catch {
      // imagen no renderizable
    }
    dibujarPieFigura(doc, pie, MARGIN_LEFT + CONTENT_WIDTH / 2, ctx.y + h, "center");
    ctx.y += h + pie.alto;
  }
}

/** Subsección 2.21.7: fotografía del montaje con sensor RaySafe (misma imagen que 2.4) */
export function renderFotos221(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.21") {
  const { doc } = ctx;
  const fotos = conv.fotos221 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica del montaje experimental.");
    return;
  }
  let nFig = 0;
  for (const f of fotos) {
    const maxW = CONTENT_WIDTH * 0.5;
    const maxH = 80;
    const scale = Math.min(maxW / f.width, maxH / f.height, 1);
    const w = f.width * scale;
    const h = f.height * scale;
    const pie = prepararPieFigura(doc, figCaption(codigo, ++nFig, f.label), CONTENT_WIDTH);
    ctx.checkPage(h + pie.alto);
    const x = MARGIN_LEFT + (CONTENT_WIDTH - w) / 2;
    try {
      doc.addImage(f.dataUrl, x, ctx.y, w, h);
    } catch {
      // imagen no renderizable
    }
    dibujarPieFigura(doc, pie, MARGIN_LEFT + CONTENT_WIDTH / 2, ctx.y + h, "center");
    ctx.y += h + pie.alto;
  }
}

/** Subsección 2.6.7: fotografía del montaje con sensor RaySafe */
export function renderFotos26(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.6") {
  const { doc } = ctx;
  const fotos = conv.fotos26 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica del montaje experimental.");
    return;
  }
  let nFig = 0;
  for (const f of fotos) {
    const maxW = CONTENT_WIDTH * 0.5;
    const maxH = 80;
    const scale = Math.min(maxW / f.width, maxH / f.height, 1);
    const w = f.width * scale;
    const h = f.height * scale;
    const pie = prepararPieFigura(doc, figCaption(codigo, ++nFig, f.label), CONTENT_WIDTH);
    ctx.checkPage(h + pie.alto);
    const x = MARGIN_LEFT + (CONTENT_WIDTH - w) / 2;
    try {
      doc.addImage(f.dataUrl, x, ctx.y, w, h);
    } catch {
      // imagen no renderizable
    }
    dibujarPieFigura(doc, pie, MARGIN_LEFT + CONTENT_WIDTH / 2, ctx.y + h, "center");
    ctx.y += h + pie.alto;
  }
}

/** Subsección 2.5.7: fotografía del montaje con sensor RaySafe */
export function renderFotos25(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.5") {
  const { doc } = ctx;
  const fotos = conv.fotos25 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica del montaje experimental.");
    return;
  }
  let nFig = 0;
  for (const f of fotos) {
    const maxW = CONTENT_WIDTH * 0.5;
    const maxH = 80;
    const scale = Math.min(maxW / f.width, maxH / f.height, 1);
    const w = f.width * scale;
    const h = f.height * scale;
    const pie = prepararPieFigura(doc, figCaption(codigo, ++nFig, f.label), CONTENT_WIDTH);
    ctx.checkPage(h + pie.alto);
    const x = MARGIN_LEFT + (CONTENT_WIDTH - w) / 2;
    try {
      doc.addImage(f.dataUrl, x, ctx.y, w, h);
    } catch {
      // imagen no renderizable
    }
    dibujarPieFigura(doc, pie, MARGIN_LEFT + CONTENT_WIDTH / 2, ctx.y + h, "center");
    ctx.y += h + pie.alto;
  }
}

// ─── Renderizador 2.2: Inspección visual ───

/**
 * Párrafo de ubicación física de 2.2.4: el texto del ingeniero tal cual, sin
 * prefijo ni puntuación agregada — él redacta el párrafo completo y puede
 * terminarlo como quiera (ej. "…son las siguientes:") (#197).
 */
export function textoUbicacionFisica(texto: string | null | undefined): string | undefined {
  return texto?.trim() || undefined;
}

/** Párrafo inicial de 2.2.4 del catálogo (si la plantilla no trae uno). */
const DESCRIPCION_INSTALACION_22 =
  CATALOGO_SECCIONES.find((c) => c.codigo === "2.2")?.descripcionInstalacion ?? "";

/** Zonas colindantes (A–D, piso, techo) y dimensiones de la sala de la 2.2.4. */
function renderSala22(ctx: InformeCtx, ubicacion: UbicacionRx | undefined): void {
  const { doc, autoTable } = ctx;
  // Zonas colindantes en tabla (en vez de párrafos sueltos)
  const zonas = (
    [
      ["A", ubicacion?.zona_a_desc],
      ["B", ubicacion?.zona_b_desc],
      ["C", ubicacion?.zona_c_desc],
      ["D", ubicacion?.zona_d_desc],
      ["Piso", ubicacion?.piso_desc],
      ["Techo", ubicacion?.techo_desc],
    ] as const
  )
    .filter(([, desc]) => desc?.trim())
    .map(([z, desc]) => [z, desc!.trim()]);

  if (zonas.length > 0) {
    ctx.checkPage(14 + zonas.length * 8);
    addCaption(ctx, "Áreas colindantes y barreras estructurales");
    autoTable(doc, {
      ...TABLE_STYLE,
      startY: ctx.y,
      head: [["Zona", "Descripción de la colindancia y barreras"]],
      body: zonas,
      columnStyles: { 0: { cellWidth: 16, halign: "center", fontStyle: "bold" } },
    });
    ctx.y = finalY(doc) + SPACE.table.after;
  }

  // Dimensiones de la sala en mini-tabla horizontal
  if (ubicacion?.ancho_m || ubicacion?.largo_m || ubicacion?.alto_m) {
    const area =
      ubicacion.area_m2 != null
        ? `${formatDecimal(ubicacion.area_m2, 2)} m²`
        : ubicacion.ancho_m && ubicacion.largo_m
          ? `${formatDecimal(ubicacion.ancho_m * ubicacion.largo_m, 2)} m²`
          : "—";
    ctx.checkPage(20);
    addCaption(ctx, "Dimensiones de la sala");
    autoTable(doc, {
      ...TABLE_STYLE,
      startY: ctx.y,
      head: [["Ancho", "Largo", "Altura", "Área"]],
      body: [
        [
          `${formatCapturado(ubicacion.ancho_m)} m`,
          `${formatCapturado(ubicacion.largo_m)} m`,
          `${formatCapturado(ubicacion.alto_m)} m`,
          area,
        ],
      ],
      bodyStyles: { ...TABLE_STYLE.bodyStyles, halign: "center" },
      headStyles: { ...TABLE_STYLE.headStyles, halign: "center" },
    });
    ctx.y = finalY(doc) + SPACE.table.after;
  }
}

function render22(
  ctx: InformeCtx,
  conv: DatosConvencional,
  ubicacion: UbicacionRx | undefined,
  visita: VisitaEjecucion,
  textos?: TextosRender
): number {
  const { doc, autoTable } = ctx;
  const cod = "2.2";

  // .4 Descripción de la instalación y blindajes — el párrafo inicial sale de
  // la plantilla (el portátil tiene el suyo, #187).
  ctx.addSubsectionTitle(`${cod}.4.`, "Descripción de la instalación y blindajes");
  ctx.addParagraph(textos?.descripcionInstalacion?.trim() || DESCRIPCION_INSTALACION_22);
  // #188: portátil en áreas flotantes → la lista de áreas elegidas del
  // catálogo reemplaza al párrafo libre de ubicación física. Sala fija (y el
  // fijo) → el párrafo del ingeniero, como siempre.
  const areasFlotantes = areasFlotantesDeVisita(visita, {
    tipo_equipo: "CONVENCIONAL",
    tipo_instalacion: conv.tipo_instalacion,
  });
  if (areasFlotantes) {
    if (areasFlotantes.length > 0) {
      for (const parrafo of textoAreasFlotantes(areasFlotantes)) ctx.addParagraph(parrafo);
    }
  } else {
    const textoUbicacion = textoUbicacionFisica(ubicacion?.ubicacion_fisica);
    if (textoUbicacion) ctx.addParagraph(textoUbicacion);
  }

  // Flotante no tiene sala (#188): sin zonas A–D, piso/techo ni dimensiones.
  // Los valores guardados de la ubicación se conservan; solo no se imprimen.
  if (!areasFlotantes) renderSala22(ctx, ubicacion);

  // .5 Resultados
  ctx.addSubsectionTitle(`${cod}.5.`, "Resultados");

  const equipoItems = conv.inspeccion
    .filter((i) => i.seccion === "equipo")
    .sort((a, b) => a.item_numero - b.item_numero);
  const operacionItems = conv.inspeccion
    .filter((i) => i.seccion === "condiciones_operacion")
    .sort((a, b) => a.item_numero - b.item_numero);

  const tablaInspeccion = (
    caption: string,
    items: ConvInspeccionItem[],
    descripciones: string[]
  ) => {
    if (items.length === 0) return;
    ctx.checkPage(30);
    addCaption(ctx, caption);
    autoTable(doc, {
      ...TABLE_STYLE,
      startY: ctx.y,
      head: [["No.", "Descripción", "Concepto", "Observaciones"]],
      body: items.map((i) => [
        String(i.item_numero),
        descripciones[i.item_numero - 1] ?? "—",
        conceptoLabel(i.concepto),
        i.observacion?.trim() || "Ninguna.",
      ]),
      columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 95 }, 2: { cellWidth: 22 } },
      didParseCell: colorearConcepto(2),
    });
    ctx.y = finalY(doc) + SPACE.table.after;
  };

  if (equipoItems.length === 0 && operacionItems.length === 0) {
    ctx.addParagraph("Sin datos de inspección registrados.");
  } else {
    tablaInspeccion(
      "Tabla 2.2.1. Inspección visual del equipo",
      equipoItems,
      itemsInspeccionEquipo(conv.tipo_instalacion)
    );
    tablaInspeccion(
      "Tabla 2.2.2. Condiciones de operación del equipo",
      operacionItems,
      ITEMS_CONDICIONES_OPERACION
    );
  }

  if (conv.elementos.length > 0) {
    ctx.checkPage(30);
    addCaption(ctx, "Tabla 2.2.3. Elementos de protección radiológica");
    autoTable(doc, {
      ...TABLE_STYLE,
      startY: ctx.y,
      head: [["No.", "Descripción", "Cantidad", "Tipo", "Concepto", "Observaciones"]],
      body: conv.elementos.map((e, i) => [
        String(i + 1),
        e.descripcion || "—",
        e.cantidad != null ? String(e.cantidad) : "—",
        e.tipo_paciente === "adulto"
          ? "Adulto"
          : e.tipo_paciente === "pediatrico"
            ? "Pediátrico"
            : "—",
        conceptoLabel(e.concepto),
        e.observacion?.trim() || "Ninguna.",
      ]),
      columnStyles: { 0: { cellWidth: 10 }, 2: { cellWidth: 16 }, 3: { cellWidth: 18 } },
      didParseCell: colorearConcepto(4),
    });
    ctx.y = finalY(doc) + SPACE.table.after;
  }

  return 6;
}

// ─── Renderizador 2.3: Colimación y perpendicularidad ───

function render23(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable } = ctx;
  const c = conv.colimacion;

  ctx.addSubsectionTitle("2.3.4.", "Resultados");

  if (!c) {
    ctx.addParagraph("Sin datos registrados para esta prueba.");
    return 5;
  }

  ctx.addParagraph("La prueba se llevó a cabo bajo las siguientes condiciones de medición:");
  // Pares rótulo/valor con su ancho (mm). Con los tres pares las seis columnas
  // suman el ancho útil de 169 mm (51, no 52, en la SID). #189: los pares que
  // la consola no muestra se quitan y los restantes se escalan en proporción
  // para seguir llenando los 169 mm.
  const pares = (
    [
      ["kv", "Tensión (kV)", c.tecnica_kv, 28, 20],
      ["mas", "Exposición (mAs)", c.tecnica_mas, 32, 20],
      [null, "Distancia foco-receptor, SID (cm)", c.sid_cm, 51, 18],
    ] as const
  ).filter(([p]) => p == null || ver(conv, p));
  const anchoPares = pares.reduce((a, [, , , wl, wv]) => a + wl + wv, 0);
  const escala = pares.length === 3 ? 1 : CONTENT_WIDTH / anchoPares;
  const columnStyles23: Record<number, Partial<Styles>> = {};
  pares.forEach(([, , , wl, wv], i) => {
    columnStyles23[2 * i] = { cellWidth: wl * escala, fontStyle: "bold", fillColor: COLOR_ALT_ROW };
    columnStyles23[2 * i + 1] = { cellWidth: wv * escala };
  });
  ctx.checkPage(14);
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    body: [pares.flatMap(([, label, v]) => [label, formatCapturado(v)])],
    columnStyles: columnStyles23,
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  const sid = c.sid_cm || 100;
  const DIRS = [
    { label: "Ánodo (cabeza)", nom: c.anodo_nominal, med: c.anodo_medido },
    { label: "Cátodo (pies)", nom: c.catodo_nominal, med: c.catodo_medido },
    { label: "Izquierda", nom: c.izquierda_nominal, med: c.izquierda_medido },
    { label: "Derecha", nom: c.derecha_nominal, med: c.derecha_medido },
  ];

  // Se guardan los números crudos (varPct) junto a las celdas ya formateadas
  // con coma decimal ("1,5 %"): `totalVar`/`conceptoTotal` deben calcularse a
  // partir de los números, nunca re-parseando el texto formateado — un
  // `parseFloat("1,5 %")` corta en la coma y siempre da 0 (#bug real).
  const items = DIRS.map(({ label, nom, med }) => {
    const diff = Math.abs(num(med) - num(nom));
    const varPct = (diff * 100) / sid;
    const concepto = menor(varPct, 2) ? "Conforme" : "No conforme";
    return { label, nom, med, diff, varPct, concepto };
  });

  const rows = items.map(({ label, nom, med, diff, varPct, concepto }) => [
    label,
    formatCapturado(nom),
    formatCapturado(med),
    formatDecimal(diff, 1),
    formatDecimal(varPct, 1) + " %",
    "< 2 %",
    concepto,
  ]);

  const totalVar = items.reduce((s, it) => s + it.varPct, 0);
  const conceptoTotal =
    items.every((it) => menor(it.varPct, 2)) && menor(totalVar, 4) ? "Conforme" : "No conforme";

  ctx.checkPage(40);
  addCaption(
    ctx,
    "Tabla 2.3.1. Registro de mediciones para la coincidencia del campo luminoso con el campo de radiación"
  );
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [
      [
        "Dirección",
        "Campo luminoso (cm)",
        "Campo de radiación (cm)",
        "Diferencia (cm)",
        "Variación (%)",
        "Tolerancia",
        "Concepto",
      ],
    ],
    body: [
      ...rows,
      ["Total", "", "", "", formatDecimal(totalVar, 1) + " %", "< 4 %", conceptoTotal],
    ],
    columnStyles: { 0: { cellWidth: 36 }, 1: { cellWidth: 28 }, 2: { cellWidth: 28 } },
    didParseCell: colorearConcepto(6),
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  const esfera = c.posicion_esfera;
  const CRITERIO_ESFERA: Record<string, string> = {
    Centro: "Perpendicularidad del rayo central menor a 3°",
    "Primer circulo": "Perpendicularidad del rayo central menor a 3°",
    "Segundo circulo": "Perpendicularidad del rayo central menor a 3°",
    "Fuera del circulo externo": "Perpendicularidad del rayo central mayor a 3°",
  };
  const perpConcepto =
    esfera === "Centro" || esfera === "Primer circulo" || esfera === "Segundo circulo"
      ? "Conforme"
      : esfera === "Fuera del circulo externo"
        ? "No conforme"
        : null;

  ctx.checkPage(28);
  addCaption(
    ctx,
    "Tabla 2.3.2. Registro de mediciones para la perpendicularidad del campo de radiación"
  );
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [["Campo", "Valor"]],
    body: [
      ["Posición observada de la esfera", esfera ?? "—"],
      ["Criterio de interpretación", esfera ? (CRITERIO_ESFERA[esfera] ?? "—") : "—"],
      ["Concepto", perpConcepto ?? "—"],
    ],
    columnStyles: { 0: { cellWidth: 70, fontStyle: "bold", fillColor: COLOR_ALT_ROW } },
    didParseCell: didParseVeredictoCell(1),
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  // .5 Análisis — texto auto-generado según la fórmula del Excel
  ctx.addSubsectionTitle("2.3.5.", "Análisis");

  // Misma precisión que la columna de la tabla (1 decimal): con 0 decimales
  // 1,6 % salía "2 %" y contradecía la tabla y el criterio (#199).
  const totalVarStr = formatDecimal(totalVar, 1);
  let analisisTexto: string;
  if (conceptoTotal === "Conforme" && perpConcepto === "Conforme") {
    analisisTexto = `Los resultados obtenidos evidencian que la coincidencia entre el campo luminoso y el campo de radiación cumple con los criterios de aceptación establecidos, ya que las desviaciones individuales fueron inferiores al 2 % y la desviación total fue de ${totalVarStr} %. Adicionalmente, la perpendicularidad del rayo central presentó una desviación angular menor o igual a 3°, por lo que la prueba se considera conforme.`;
  } else if (conceptoTotal === "No conforme" && perpConcepto === "Conforme") {
    analisisTexto =
      "Los resultados obtenidos evidencian incumplimiento en la coincidencia entre el campo luminoso y el campo de radiación, debido a que una o más desviaciones superaron las tolerancias establecidas. No obstante, la perpendicularidad del rayo central presentó una desviación angular menor o igual a 3°. Por lo anterior, la prueba se considera no conforme.";
  } else if (conceptoTotal === "Conforme" && perpConcepto === "No conforme") {
    analisisTexto = `Los resultados obtenidos evidencian que la coincidencia entre el campo luminoso y el campo de radiación cumple con los criterios de aceptación establecidos, con una desviación total de ${totalVarStr} %. Sin embargo, la perpendicularidad del rayo central presentó una desviación angular superior a 3°, por lo que la prueba se considera no conforme.`;
  } else {
    analisisTexto =
      "Los resultados obtenidos evidencian incumplimiento tanto en la coincidencia entre el campo luminoso y el campo de radiación como en la perpendicularidad del rayo central, por lo que la prueba se considera no conforme.";
  }
  ctx.addParagraph(analisisTexto);

  return 6;
}

// ─── Renderizadores 2.4–2.7 (pruebas RaySafe) ───

const SIN_DATOS = (ctx: InformeCtx) => {
  // Solo se dibujó la subsección .4 (Resultados); la siguiente libre es la .5.
  // Devolver 6 aquí dejaba un hueco de numeración (p.ej. 2.8.4 → 2.8.6).
  ctx.addParagraph("Sin datos registrados para esta prueba.");
  return 5;
};

function render24(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable } = ctx;

  ctx.addSubsectionTitle("2.4.4.", "Resultados");
  ctx.addParagraph("La prueba se llevó a cabo bajo las siguientes condiciones de medición:");

  const resultado = calcularResultado24(conv.raysafeMediciones, conv.parametros_consola);
  if (resultado.length === 0) return SIN_DATOS(ctx);

  // Orden descendente de tiempo nominal (igual que siempre mostró el PDF).
  // El análisis más abajo (maxDv/maxCv) usa los números crudos devueltos por
  // `calcularResultado24`, nunca re-parsea el texto ya formateado de la tabla
  // con `parseFloat` (corta en la coma de "0,67 %" y da 0 — #bug real).
  const statsPorGrupo = [...resultado].sort((a, b) => b.tiempoNominal - a.tiempoNominal);
  const exactitudAplica = exactitudTiempoAplica(conv.parametros_consola);

  // #190: sin tiempo nominal en la consola se oculta su columna (#189) y la
  // desviación queda como "No aplica" en vez de desaparecer: así la tabla
  // muestra explícitamente que la exactitud no se evaluó, en lugar de dejar
  // al lector preguntándose si se omitió.
  const cols = columnasVisibles<Resultado24Grupo>(conv, [
    {
      head: "Tiempo nominal (s)",
      valor: (r) => formatCapturado(r.tiempoNominal),
      param: "tiempo",
    },
    { head: "Tiempo promedio medido (s)", valor: (r) => formatDecimal(r.tiempoProm, 3) },
    {
      head: "Desviación máxima (%)",
      valor: (r) =>
        r.conformeExactitud === null ? "No aplica" : formatDecimal(r.desvPct, 2) + " %",
    },
    { head: "Desviación estándar (s)", valor: (r) => formatDecimal(r.std, 5) },
    { head: "CV (%)", valor: (r) => formatDecimal(r.cvPct, 2) + " %" },
    { head: "Concepto", valor: (r) => (r.conforme ? "Conforme" : "No conforme") },
  ]);
  const head = cols.map((c) => c.head);
  const iCv = head.indexOf("CV (%)");
  const iConcepto = head.indexOf("Concepto");

  ctx.checkPage(40);
  addCaption(
    ctx,
    "Tabla 2.4.1. Registro de mediciones para la exactitud y repetibilidad del tiempo de exposición"
  );
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [head],
    body: statsPorGrupo.map((r) => cols.map((c) => c.valor(r))),
    // CV con ancho fijo: a 8,5 pt el reparto automático lo dejaba tan angosto
    // que "0,63 %" se partía en dos líneas.
    columnStyles: {
      ...(exactitudAplica ? { 0: { cellWidth: 32 } } : {}),
      [iCv]: { cellWidth: 16 },
      [iConcepto]: { cellWidth: 24 },
    },
    didParseCell: colorearConcepto(iConcepto),
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  ctx.addParagraph(
    exactitudAplica
      ? "La exactitud del tiempo de exposición se evaluó mediante la desviación máxima porcentual entre el tiempo nominal seleccionado y el tiempo medido con mayor desviación."
      : `La exactitud del tiempo de exposición no se evaluó, toda vez que ${MOTIVO_NO_APLICA_EXACTITUD_TIEMPO}.`
  );
  ctx.addParagraph(
    exactitudAplica
      ? "La repetibilidad del sistema de temporización se evaluó mediante el coeficiente de variación (CV) calculado a partir de las mediciones repetidas para cada tiempo nominal."
      : "La repetibilidad del sistema de temporización se evaluó mediante el coeficiente de variación (CV) calculado a partir de las mediciones repetidas para cada tiempo de exposición evaluado."
  );

  ctx.addSubsectionTitle("2.4.5.", "Análisis");
  for (const parrafo of parrafosAnalisis24(statsPorGrupo)) ctx.addParagraph(parrafo);
  return 6;
}

/**
 * Estado de cada criterio de la 2.4 sobre todos los grupos (#190):
 * `true`/`false` = conforme/no conforme; `null` = no aplica (solo exactitud).
 */
function criterios24(resultado: Resultado24Grupo[]): {
  exactitud: boolean | null;
  repetibilidad: boolean;
  maxDv: number;
  maxCv: number;
} {
  const exactitudAplica = resultado.every((r) => r.conformeExactitud !== null);
  return {
    exactitud: exactitudAplica ? resultado.every((r) => r.conformeExactitud) : null,
    repetibilidad: resultado.every((r) => r.conformeRepetibilidad),
    maxDv: Math.max(...resultado.map((r) => r.desvPct)),
    maxCv: Math.max(...resultado.map((r) => r.cvPct)),
  };
}

/**
 * Análisis de la 2.4 (#190): SIEMPRE dos párrafos — exactitud y repetibilidad
 * — nunca mezclados. Si la consola no muestra tiempo, el de exactitud dice que
 * no aplica y por qué.
 */
function parrafosAnalisis24(resultado: Resultado24Grupo[]): [string, string] {
  const { exactitud, repetibilidad, maxDv, maxCv } = criterios24(resultado);
  const dv = formatDecimal(maxDv, 2);
  const cv = formatDecimal(maxCv, 2);
  const parrafoExactitud =
    exactitud === null
      ? `La exactitud del tiempo de exposición no aplica, toda vez que ${MOTIVO_NO_APLICA_EXACTITUD_TIEMPO}, por lo que no se dispone de un valor seleccionado con el cual comparar el tiempo medido.`
      : exactitud
        ? `Los resultados obtenidos evidencian que el tiempo de exposición medido presenta desviaciones máximas de hasta ${dv} % respecto al valor seleccionado, dentro del criterio de aceptación establecido (desviación ≤ 10 %).`
        : `Los resultados obtenidos evidencian que una o más combinaciones de tiempos de exposición evaluadas presentaron desviaciones de hasta ${dv} % respecto al valor seleccionado, superiores al criterio de aceptación establecido (desviación ≤ 10 %), por lo que la exactitud del tiempo de exposición se considera no conforme.`;
  const parrafoRepetibilidad = repetibilidad
    ? `En cuanto a la repetibilidad, las mediciones presentan coeficientes de variación máximos de ${cv} %, dentro del criterio de aceptación establecido (CV ≤ 10 %), lo que indica una adecuada estabilidad del sistema de temporización del generador de rayos X para los tiempos de exposición evaluados.`
    : `En cuanto a la repetibilidad, una o más combinaciones de tiempos de exposición evaluadas presentaron coeficientes de variación de hasta ${cv} %, superiores al criterio de aceptación establecido (CV ≤ 10 %), lo que indica inestabilidad en el sistema de temporización del generador de rayos X.`;
  return [parrafoExactitud, parrafoRepetibilidad];
}

/**
 * Párrafos del Concepto de la 2.4 (#190): uno de exactitud y uno de
 * repetibilidad, nunca mezclados. El veredicto (FAVORABLE/NO FAVORABLE) lo
 * sigue dando `evaluarConceptoPrueba`; si la exactitud no aplica, la
 * repetibilidad decide sola.
 */
export function parrafosConcepto24(resultado: Resultado24Grupo[]): [string, string] {
  const { exactitud, repetibilidad } = criterios24(resultado);
  const parrafoExactitud =
    exactitud === null
      ? `La exactitud del tiempo de exposición no aplica, toda vez que ${MOTIVO_NO_APLICA_EXACTITUD_TIEMPO}; por lo tanto, el concepto de la prueba se determina únicamente por la repetibilidad.`
      : exactitud
        ? "La exactitud del tiempo de exposición se considera conforme, ya que las desviaciones respecto al tiempo nominal seleccionado se encuentran dentro del criterio de aceptación establecido."
        : "La exactitud del tiempo de exposición se considera no conforme, ya que una o más combinaciones evaluadas presentaron desviaciones respecto al tiempo nominal seleccionado fuera del criterio de aceptación establecido.";
  const parrafoRepetibilidad = repetibilidad
    ? "La repetibilidad del tiempo de exposición se considera conforme, ya que la variabilidad entre las mediciones repetidas se encuentra dentro del criterio de aceptación establecido."
    : "La repetibilidad del tiempo de exposición se considera no conforme, ya que una o más combinaciones evaluadas presentaron una variabilidad entre las mediciones repetidas fuera del criterio de aceptación establecido.";
  return [parrafoExactitud, parrafoRepetibilidad];
}

function render25(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable } = ctx;

  ctx.addSubsectionTitle("2.5.4.", "Resultados");
  ctx.addParagraph("La prueba se llevó a cabo bajo las siguientes condiciones de medición:");

  const resultado = calcularResultado25(conv.raysafeMediciones);
  if (resultado.length === 0) return SIN_DATOS(ctx);

  // Ver comentario equivalente en render24: no re-parsear celdas formateadas.
  const statsPorGrupo = [...resultado].sort((a, b) => a.kvNominal - b.kvNominal);

  const rows = statsPorGrupo.map(({ kvNominal, kvProm, desvPct, std, cvPct, conforme }) => [
    formatCapturado(kvNominal),
    formatDecimal(kvProm, 1),
    formatDecimal(desvPct, 2) + " %",
    formatDecimal(std, 2),
    formatDecimal(cvPct, 2) + " %",
    conforme ? "Conforme" : "No conforme",
  ]);

  ctx.checkPage(40);
  addCaption(
    ctx,
    "Tabla 2.5.1. Registro de mediciones para la exactitud y repetibilidad de la tensión del tubo de rayos X"
  );
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [
      [
        "Tensión nominal (kV)",
        "Tensión promedio medida (kV)",
        "Desviación máxima (%)",
        "Desviación estándar (kV)",
        "CV (%)",
        "Concepto",
      ],
    ],
    body: rows,
    // CV con ancho fijo: a 8,5 pt el reparto automático lo dejaba tan angosto
    // que "0,63 %" se partía en dos líneas.
    columnStyles: { 0: { cellWidth: 32 }, 4: { cellWidth: 16 }, 5: { cellWidth: 24 } },
    didParseCell: colorearConcepto(5),
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  ctx.addParagraph(
    "La exactitud de la tensión del tubo se evaluó mediante la desviación máxima porcentual entre la tensión nominal seleccionada y la tensión medida con mayor desviación."
  );
  ctx.addParagraph(
    "La repetibilidad del sistema de generación de alta tensión se evaluó mediante el coeficiente de variación (CV) calculado a partir de las mediciones repetidas para cada valor de tensión nominal."
  );

  ctx.addSubsectionTitle("2.5.5.", "Análisis");
  const todosConformes = statsPorGrupo.every((s) => s.conforme);
  const maxDv = Math.max(...statsPorGrupo.map((s) => s.desvPct));
  const maxCv = Math.max(...statsPorGrupo.map((s) => s.cvPct));
  if (todosConformes) {
    ctx.addParagraph(
      `Los resultados obtenidos evidencian que la tensión del tubo medida presenta desviaciones máximas de hasta ${formatDecimal(maxDv, 2)} % respecto al valor seleccionado. Asimismo, la repetibilidad de las mediciones presenta coeficientes de variación máximos de ${formatDecimal(maxCv, 2)} %, lo que indica una adecuada estabilidad en la respuesta del generador de rayos X para los valores de tensión evaluados.`
    );
  } else {
    ctx.addParagraph(
      `Los resultados obtenidos evidencian que una o más tensiones evaluadas presentaron desviaciones de hasta ${formatDecimal(maxDv, 2)} % y coeficientes de variación de hasta ${formatDecimal(maxCv, 2)} %, superiores a los criterios de aceptación establecidos (desviación ≤ 10 %, CV ≤ 5 %), indicando inestabilidad en el generador de alta tensión.`
    );
  }
  return 6;
}

function render26(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable } = ctx;

  ctx.addSubsectionTitle("2.6.4.", "Resultados");
  ctx.addParagraph("La prueba se llevó a cabo bajo las siguientes condiciones de medición:");

  const resultado = calcularResultado26(conv.raysafeMediciones);
  if (resultado.length === 0) return SIN_DATOS(ctx);

  const rows = resultado.map(({ kvNominal, chrProm, chrMin, conforme }) => [
    formatCapturado(kvNominal),
    formatDecimal(chrProm, 1),
    chrMin != null ? formatDecimal(chrMin, 1) : "—",
    conforme ? "Conforme" : "No conforme",
  ]);

  ctx.checkPage(36);
  addCaption(
    ctx,
    "Tabla 2.6.1. Registro de mediciones para la capa hemirreductora del haz de rayos X"
  );
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [
      ["Tensión nominal (kV)", "CHR promedio medida (mm Al)", "CHR mínima (mm Al)", "Concepto"],
    ],
    body: rows,
    columnStyles: { 0: { cellWidth: 36 }, 3: { cellWidth: 28 } },
    didParseCell: colorearConcepto(3),
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  ctx.addParagraph(
    "Para la evaluación del cumplimiento se compararon los valores medidos con los valores mínimos de referencia de capa hemirreductora correspondientes a cada nivel de tensión."
  );

  ctx.addSubsectionTitle("2.6.5.", "Análisis");
  const todosConformes = rows.every((r) => r[3] === "Conforme");
  const resumen = rows.map((r) => `${r[1]} mm Al a ${r[0]} kV`).join(", ");
  if (todosConformes) {
    ctx.addParagraph(
      `Los resultados obtenidos evidencian que la capa hemirreductora (CHR) medida presenta valores de ${resumen}, respectivamente. Al comparar estos valores con los mínimos de referencia establecidos para radiodiagnóstico, se observa que todas las mediciones se encuentran por encima del mínimo requerido, lo que indica que el haz de rayos X presenta una filtración adecuada para las condiciones de operación evaluadas.`
    );
  } else {
    ctx.addParagraph(
      "Los resultados obtenidos evidencian que uno o más niveles de tensión evaluados presentan valores de CHR inferiores al mínimo de referencia establecido, lo que indica una filtración insuficiente del haz de rayos X."
    );
  }
  return 6;
}

/** Tabla de valores mínimos de referencia CHR para sección 2.6.6 */
export function renderTablaChrRef(ctx: InformeCtx) {
  const { doc, autoTable } = ctx;
  ctx.checkPage(36);
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [["Tensión (kV)", "CHR mínima (mm Al)"]],
    body: Object.entries(CHR_MIN)
      .map(([kv, min]) => [Number(kv), min] as const)
      .sort(([a], [b]) => a - b)
      .map(([kv, min]) => [String(kv), formatDecimal(min, 1)]),
    columnStyles: {
      0: { halign: "center" as const, cellWidth: 45 },
      1: { halign: "center" as const, cellWidth: 45 },
    },
    margin: { ...TABLE_MARGIN, left: MARGIN_LEFT + (CONTENT_WIDTH - 90) / 2 },
  });
  ctx.y = finalY(doc) + SPACE.table.after;
}

export function renderTablaBaseRef29(ctx: InformeCtx, conv: DatosConvencional) {
  const { doc, autoTable } = ctx;
  const toma1 = conv.ddiMediciones.find((m) => m.grupo === 1 && m.toma_numero === 1);
  const reportaDi = conv.reporta_di ?? true;
  const cols = columnasVisibles<ConvDdiMedicion | undefined>(conv, [
    { head: "Tensión (kVp)", valor: (m) => formatCapturado(m?.kv_nominal), param: "kv" },
    { head: "Carga (mAs)", valor: (m) => formatCapturado(m?.carga_mas), param: "mas" },
    { head: "EI", valor: (m) => formatCapturado(m?.ei_base) },
    ...(reportaDi
      ? [{ head: "D.I.", valor: (m?: ConvDdiMedicion) => formatCapturado(m?.di_base) }]
      : []),
  ]);
  ctx.checkPage(30);
  addCaption(ctx, "Valores base de referencia");
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [cols.map((c) => c.head)],
    body: [cols.map((c) => c.valor(toma1))],
  });
  ctx.y = finalY(doc) + SPACE.table.after;
}

/** Tabla de valores base de referencia MTF (solo 2.16) */
export function renderTablaBaseRef216(ctx: InformeCtx, conv: DatosConvencional) {
  const { doc, autoTable } = ctx;
  const m = conv.mtf;
  ctx.checkPage(30);
  addCaption(ctx, "Valores base de referencia");
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [["Dirección", "MTF50 (lp/mm)", "MTF20 (lp/mm)"]],
    body: [
      [
        "Horizontal",
        formatCapturado(m?.mtf50_base_horizontal),
        formatCapturado(m?.mtf20_base_horizontal),
      ],
      [
        "Vertical",
        formatCapturado(m?.mtf50_base_vertical),
        formatCapturado(m?.mtf20_base_vertical),
      ],
    ],
    columnStyles: { 0: { halign: "left" as const } },
  });
  ctx.y = finalY(doc) + SPACE.table.after;
}

/**
 * Tabla de valores base de referencia de dosis al receptor (solo 2.21). No
 * existe un campo separado de "kV/mAs base" — se reutiliza el kV/mAs de la
 * propia medición "sin_rejilla" del programa clínico, dado que la técnica es
 * fija por protocolo (verificado contra la plantilla real: coinciden).
 */
export function renderTablaBaseRef221(ctx: InformeCtx, conv: DatosConvencional) {
  const { doc, autoTable } = ctx;
  const cols = columnasVisibles<ConvRaysafeMedicion>(conv, [
    { head: "Programa", valor: (m) => m.programa_clinico ?? "—" },
    { head: "Tensión (kV)", valor: (m) => formatCapturado(m.kv_nominal), param: "kv" },
    { head: "Carga (mAs)", valor: (m) => formatCapturado(m.mas_nominal), param: "mas" },
    { head: "Dosis al receptor base (mGy)", valor: (m) => formatCapturado(m.dosis_base_mgy) },
  ]);
  const filas = conv.raysafeMediciones
    .filter((m) => m.tipo_medicion === "sin_rejilla" && m.dosis_base_mgy != null)
    .map((m) => cols.map((c) => c.valor(m)));
  ctx.checkPage(30);
  addCaption(ctx, "Valores base de referencia");
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [cols.map((c) => c.head)],
    body: filas.length > 0 ? filas : [cols.map(() => "—")],
    columnStyles: { 0: { halign: "left" as const } },
  });
  ctx.y = finalY(doc) + SPACE.table.after;
}

function render27(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable } = ctx;

  ctx.addSubsectionTitle("2.7.4.", "Resultados");
  const distancia = conv.raysafeSetup?.distancia_foco_sensor_cm ?? 100;
  const kvProgramada =
    conv.raysafeMediciones.find(
      (m) =>
        m.tipo_medicion === "principal" &&
        m.dosis_medida_mgy != null &&
        m.grupo_numero != null &&
        GRUPOS_LINEALIDAD_27.has(m.grupo_numero)
    )?.kv_nominal ?? 80;
  // #189: la tensión nominal solo se cita si la consola la muestra. La carga
  // (mAs) se muestra siempre: la linealidad se define respecto al mAs y sin él
  // las filas de la tabla 2.7.1 no se distinguen. El rendimiento (µGy/mAs) es
  // un valor calculado y también se conserva.
  const verKv = ver(conv, "kv");
  ctx.addParagraph(
    "La prueba se llevó a cabo bajo las siguientes condiciones de medición:\n" +
      (verKv ? `Tensión programada: ${formatCapturado(kvProgramada)} kVp\n` : "") +
      `Distancia foco-detector: ${distancia} cm\n` +
      "Estimación del rendimiento: normalizado a 80 kVp y 100 centímetros\n" +
      "Factor de corrección por presión y temperatura del analizador: 1,0"
  );
  ctx.addParagraph(
    "Las mediciones obtenidas se utilizaron para evaluar el valor del rendimiento del tubo de rayos X, " +
      "la repetibilidad de la radiación de salida y la linealidad del rendimiento con respecto al mAs."
  );

  const hayPrincipales = conv.raysafeMediciones.some(
    (m) => m.tipo_medicion === "principal" && m.dosis_medida_mgy != null
  );
  if (!hayPrincipales) return SIN_DATOS(ctx);

  const resultado = calcularResultado27(
    conv.raysafeMediciones,
    distancia,
    conv.raysafeSetup?.unidad_kerma
  );

  // ── Tabla 2.7.1: Rendimiento y linealidad (grupos 2-5, variación de mAs) ──
  addEtiqueta(ctx, "a) Evaluación del rendimiento del tubo de rayos X y linealidad");

  if (resultado.linealidad.length > 0) {
    const colsLin = columnasVisibles<(typeof resultado.linealidad)[number]>(conv, [
      { head: "Exposición nominal (mAs)", valor: (l) => formatCapturado(l.masNominal) },
      { head: "Kerma en aire promedio (mGy)", valor: (l) => formatDecimal(l.kermaProm, 3) },
      { head: "Rendimiento (µGy/mAs)", valor: (l) => formatDecimal(l.rendimiento, 1) },
      {
        head: "Linealidad (%)",
        valor: (l) => (l.linealidadPct != null ? formatDecimal(l.linealidadPct, 2) + " %" : "-%"),
      },
    ]);

    ctx.checkPage(40);
    addCaption(ctx, "Tabla 2.7.1. Rendimiento del tubo de rayos X y linealidad");
    autoTable(doc, {
      ...TABLE_STYLE,
      startY: ctx.y,
      head: [colsLin.map((c) => c.head)],
      body: resultado.linealidad.map((l) => colsLin.map((c) => c.valor(l))),
      columnStyles: { 0: { cellWidth: 38 } },
    });
    ctx.y = finalY(doc) + SPACE.table.after;
  }

  ctx.addParagraph(
    "El rendimiento del tubo se calculó como el cociente entre el kerma en aire medido y la carga " +
      "utilizada (mAs). La linealidad se evaluó mediante la comparación del rendimiento obtenido " +
      "para los diferentes valores de carga."
  );

  // ── Tabla 2.7.2: Repetibilidad (grupo 3 — 80kV/200mA/0.05s) ──
  const { kermasRep, promRep, stdRep, cvRep } = resultado.repetibilidad;
  const conformeRep = resultado.conformeRep;
  const conformeLin = resultado.conformeLin;
  const linMaxPct = resultado.linealidadMaxPct;

  addEtiqueta(ctx, "b) Evaluación de la repetibilidad de la radiación de salida");

  const condicionesRep = [verKv ? "80 kV" : null, "aproximadamente 10 mAs"]
    .filter(Boolean)
    .join(" y ");
  ctx.addParagraph(
    "La repetibilidad se evaluó a partir de exposiciones repetidas bajo las mismas condiciones " +
      `de irradiación${condicionesRep ? ` (${condicionesRep})` : ""}.`
  );

  if (kermasRep.length > 0) {
    const rowsIndiv: string[][] = kermasRep.map((v, i) => [String(i + 1), formatCapturado(v)]);

    ctx.checkPage(40);
    addCaption(ctx, "Tabla 2.7.2. Repetibilidad de la radiación de salida");
    autoTable(doc, {
      ...TABLE_STYLE,
      startY: ctx.y,
      head: [["Medición", "Kerma en aire medido (mGy)"]],
      body: [
        ...rowsIndiv,
        ["Promedio", formatDecimal(promRep, 4)],
        ["Desviación estándar (mGy)", formatDecimal(stdRep, 4)],
        ["CV(%)", formatDecimal(cvRep, 2) + " %"],
      ],
      columnStyles: {
        0: { cellWidth: 60, fontStyle: "bold", fillColor: COLOR_ALT_ROW },
      },
    });
    ctx.y = finalY(doc) + SPACE.table.after;
  }

  // ── 2.7.5 Análisis ──
  ctx.addSubsectionTitle("2.7.5.", "Análisis");

  if (kermasRep.length === 0 && resultado.linealidad.length === 0) {
    ctx.addParagraph("Sin datos registrados para esta prueba.");
    return 6;
  }

  const allRends = resultado.linealidad.map((l) => l.rendimiento);
  const rendMin = allRends.length > 0 ? Math.min(...allRends) : 0;
  const rendMax = allRends.length > 0 ? Math.max(...allRends) : 0;

  const cvStr = formatDecimal(cvRep, 2);
  const linStr = formatDecimal(linMaxPct, 2);
  const rMinStr = formatDecimal(rendMin, 1);
  const rMaxStr = formatDecimal(rendMax, 1);
  const a80kv = verKv ? " a 80 kV" : "";

  if (conformeRep && conformeLin) {
    ctx.addParagraph(
      `Los resultados obtenidos evidencian que el rendimiento del tubo de rayos X presenta valores entre ${rMinStr} y ${rMaxStr} µGy/mAs para los diferentes valores de carga evaluados${a80kv}, lo que indica un comportamiento consistente del sistema de generación de radiación. La repetibilidad de la radiación de salida presenta un coeficiente de variación (CV) de ${cvStr} %, valor inferior al límite establecido. Asimismo, la linealidad del rendimiento con respecto al mAs presenta una desviación máxima de ${linStr} %, lo que indica un comportamiento proporcional entre la radiación de salida y la carga seleccionada. En conjunto, los resultados indican que el generador de rayos X presenta un comportamiento estable, reproducible y lineal bajo las condiciones de irradiación evaluadas.`
    );
  } else {
    ctx.addParagraph(
      `Los resultados obtenidos evidencian que el rendimiento del tubo de rayos X presenta valores entre ${rMinStr} y ${rMaxStr} µGy/mAs para los diferentes valores de carga evaluados${a80kv}. La repetibilidad de la radiación de salida presenta un coeficiente de variación (CV) de ${cvStr} % y la linealidad del rendimiento con respecto al mAs presenta una desviación máxima de ${linStr} %.` +
        (!conformeRep ? ` La repetibilidad supera el criterio de aceptación del 5 %.` : "") +
        (!conformeLin ? ` La linealidad supera el criterio de aceptación del 10 %.` : "")
    );
  }

  return 6;
}

// ─── Renderizador 2.8: Factor de corrección PKA ───

function render28(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable } = ctx;

  const hayMediciones = conv.raysafeMediciones.some(
    (m) => m.tipo_medicion === "kerma" && m.dosis_medida_mgy != null
  );

  ctx.addSubsectionTitle("2.8.4.", "Resultados");

  if (!hayMediciones) return SIN_DATOS(ctx);

  ctx.addParagraph("La prueba se llevó a cabo bajo las siguientes condiciones de medición:");

  const resultado = calcularResultado28(conv.raysafeMediciones, conv.raysafeSetup);
  const labelDap = LABEL_UNIDAD_DAP.mgy_cm2;
  const cols = columnasVisibles<(typeof resultado)[number]>(conv, [
    { head: "Tensión (kV)", valor: (r) => formatCapturado(r.kvNominal), param: "kv" },
    { head: "Carga (mAs)", valor: (r) => formatCapturado(r.masNominal), param: "mas" },
    { head: `DAP nominal (${labelDap})`, valor: (r) => formatCapturado(r.dapNominal) },
    {
      head: `DAP estimado (${labelDap})`,
      valor: (r) => (r.dapEstimado > 0 ? formatDecimal(r.dapEstimado, 2) : "—"),
    },
    {
      head: "Factor de corrección",
      valor: (r) => (r.factorCorreccion != null ? formatDecimal(r.factorCorreccion, 2) : "—"),
    },
  ]);

  ctx.checkPage(40);
  addCaption(ctx, "Tabla 2.8.1. Determinación del factor de corrección del PKA");
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [cols.map((c) => c.head)],
    body: resultado.map((r) => cols.map((c) => c.valor(r))),
    // Ancho fijo de "Factor de corrección" (la última columna).
    columnStyles: { [cols.length - 1]: { cellWidth: 32 } },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  // ── 2.8.5 Análisis ──
  ctx.addSubsectionTitle("2.8.5.", "Análisis");
  ctx.addParagraph(
    "Se evidencian diferencias entre los valores estimados de PkA o DAP y los reportados por el equipo, " +
      "lo que permite determinar un factor de corrección aplicable en evaluaciones dosimétricas posteriores."
  );

  return 6;
}

function render29(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable } = ctx;
  const reportaDi = conv.reporta_di ?? true;

  const grupo1 = conv.ddiMediciones
    .filter((m) => m.grupo === 1)
    .sort((a, b) => a.toma_numero - b.toma_numero);
  const toma1 = grupo1.find((m) => m.toma_numero === 1);

  ctx.addSubsectionTitle("2.9.4.", "Resultados");

  if (!toma1) return SIN_DATOS(ctx);

  const kv = toma1.kv_nominal ?? 0;
  const mas = toma1.carga_mas ?? 0;
  const ei = toma1.ei ?? null;
  const di = toma1.di ?? null;
  const eiBase = toma1.ei_base ?? null;
  const diBase = toma1.di_base ?? null;

  // Tabla 2.9.1 — medición
  ctx.checkPage(40);
  addCaption(ctx, "Tabla 2.9.1. Resultado de la medición del indicador de exposición.");
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [
      [
        ...(ver(conv, "kv") ? ["Tensión (kVp)"] : []),
        ...(ver(conv, "mas") ? ["Carga (mAs)"] : []),
        "EI",
        ...(reportaDi ? ["D.I."] : []),
      ],
    ],
    body: [
      [
        ...(ver(conv, "kv") ? [kv ? formatCapturado(kv) : "—"] : []),
        ...(ver(conv, "mas") ? [mas ? formatCapturado(mas) : "—"] : []),
        formatCapturado(ei),
        ...(reportaDi ? [formatCapturado(di)] : []),
      ],
    ],
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  // Cálculo de desviaciones
  const eiDev =
    eiBase != null && eiBase > 0 && ei != null ? (Math.abs(ei - eiBase) / eiBase) * 100 : null;
  const diDev =
    diBase != null && diBase !== 0 && di != null
      ? (Math.abs(di - diBase) / Math.abs(diBase)) * 100
      : null;
  const eiConf = eiDev != null ? (menorOIgual(eiDev, 20) ? "Conforme" : "No conforme") : "—";
  const diConf = diDev != null ? (menorOIgual(diDev, 20) ? "Conforme" : "No conforme") : "—";
  const conforme = eiDev == null || menorOIgual(eiDev, 20);

  // 2.9.5 Análisis — párrafo dinámico + Tabla 2.9.2
  ctx.addSubsectionTitle("2.9.5.", "Análisis");
  ctx.addParagraph(
    reportaDi
      ? conforme
        ? "Los valores del indicador de exposición (EI) y de la desviación del indicador (D.I.) presentan variaciones dentro del rango de tolerancia establecido (± 20 %), evidenciando una adecuada consistencia en la respuesta del sistema de adquisición de imagen bajo condiciones de exposición reproducibles."
        : "Se evidencian desviaciones en el indicador de exposición (EI) y/o en la desviación del indicador (D.I.) fuera del rango de tolerancia establecido, lo que indica inconsistencias en la respuesta del sistema."
      : conforme
        ? "El valor del indicador de exposición (EI) presenta variación dentro del rango de tolerancia establecido (± 20 %), evidenciando una adecuada consistencia en la respuesta del sistema de adquisición de imagen bajo condiciones de exposición reproducibles."
        : "Se evidencia una desviación en el indicador de exposición (EI) fuera del rango de tolerancia establecido, lo que indica inconsistencias en la respuesta del sistema."
  );

  addCaption(ctx, "Tabla 2.9.2. Análisis de los indicadores de exposición");
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [["Parámetro", "Valor", "Valor Base", "Desviación (%)", "Concepto"]],
    body: [
      [
        "EI",
        formatCapturado(ei),
        formatCapturado(eiBase),
        eiDev != null ? `${formatDecimal(eiDev, 1)}%` : "—",
        eiConf,
      ],
      ...(reportaDi
        ? [
            [
              "D.I.",
              formatCapturado(di),
              formatCapturado(diBase),
              diDev != null ? `${formatDecimal(diDev, 1)}%` : "—",
              diConf,
            ],
          ]
        : []),
    ],
    didParseCell: colorearConcepto(4),
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  return 6; // 2.9.4 y 2.9.5 renderizados; caller inicia en 6 (Criterio)
}

function render210(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable } = ctx;
  const reportaDi = conv.reporta_di ?? true;

  const grupo1 = conv.ddiMediciones
    .filter((m) => m.grupo === 1)
    .sort((a, b) => a.toma_numero - b.toma_numero);

  ctx.addSubsectionTitle("2.10.4.", "Resultados");

  if (grupo1.length === 0) return SIN_DATOS(ctx);

  const eiVals = grupo1.map((m) => m.ei).filter((v): v is number => v != null);
  const diVals = grupo1.map((m) => m.di).filter((v): v is number => v != null);

  function ddiAvg(arr: number[]): number | null {
    return arr.length > 0 ? promedio(arr) : null;
  }
  function ddiStd(arr: number[]): number | null {
    return arr.length < 2 ? null : desviacion(arr);
  }

  const eiAvg = ddiAvg(eiVals);
  const eiStd = ddiStd(eiVals);
  const eiCv = eiAvg != null && eiAvg > 0 && eiStd != null ? (eiStd / eiAvg) * 100 : null;
  const diAvg = ddiAvg(diVals);
  const diStd = ddiStd(diVals);
  const diCv =
    diAvg != null && diAvg !== 0 && diStd != null ? (diStd / Math.abs(diAvg)) * 100 : null;

  const eiConf = eiCv != null ? (menorOIgual(eiCv, 20) ? "Conforme" : "No conforme") : "—";
  const diConf = diCv != null ? (menorOIgual(diCv, 20) ? "Conforme" : "No conforme") : "—";

  ctx.checkPage(40);
  addCaption(ctx, "Tabla 2.10.1. Análisis de la repetibilidad del indicador de exposición.");
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [["Parámetro", "Valor Promedio", "Desviación estándar", "CV (%)", "Concepto"]],
    body: [
      [
        "EI",
        eiAvg != null ? formatDecimal(eiAvg, 1) : "—",
        eiStd != null ? formatDecimal(eiStd, 2) : "—",
        eiCv != null ? formatDecimal(eiCv, 1) : "—",
        eiConf,
      ],
      ...(reportaDi
        ? [
            [
              "D.I.",
              diAvg != null ? formatDecimal(diAvg, 2) : "—",
              diStd != null ? formatDecimal(diStd, 2) : "—",
              diCv != null ? formatDecimal(diCv, 1) : "—",
              diConf,
            ],
          ]
        : []),
    ],
    didParseCell: colorearConcepto(4),
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  const conforme210 = eiCv == null || menorOIgual(eiCv, 20);

  ctx.addSubsectionTitle("2.10.5.", "Análisis");
  ctx.addParagraph(
    conforme210
      ? "Los valores del indicador de exposición presentan baja dispersión bajo condiciones de exposición reproducibles. Los coeficientes de variación obtenidos se encuentran dentro del criterio de aceptación establecido, evidenciando una adecuada repetibilidad del sistema de adquisición de imagen."
      : "Se evidencian variaciones en los indicadores evaluados superiores al criterio de aceptación establecido, lo que indica inestabilidad en la repetibilidad del sistema de adquisición de imagen."
  );

  return 6;
}

// ─── Sección 2.13: Umbral de sensibilidad a bajo contraste ───

const NIVELES_BC = [
  { key: "contraste_9_4" as const, label: "9,4 %" },
  { key: "contraste_8_0" as const, label: "8,0 %" },
  { key: "contraste_5_6" as const, label: "5,6 %" },
  { key: "contraste_4_0" as const, label: "4,0 %" },
  { key: "contraste_2_8" as const, label: "2,8 %" },
  { key: "contraste_1_8" as const, label: "1,8 %" },
  { key: "contraste_1_3" as const, label: "1,3 %" },
  { key: "contraste_0_9" as const, label: "0,9 %" },
];

const NIVELES_MASAS_MM = [
  { key: "masa_1" as const, label: "8 mm" },
  { key: "masa_2" as const, label: "6 mm" },
  { key: "masa_3" as const, label: "4 mm" },
  { key: "masa_4" as const, label: "2 mm" },
];

function render213(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable } = ctx;
  const bc = conv.bajoContraste;

  // ── 2.13.4 Resultados ──
  ctx.addSubsectionTitle("2.13.4.", "Resultados");
  ctx.addParagraph("La prueba se llevó a cabo bajo las siguientes condiciones de medición:");

  ctx.checkPage(18);
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    body: [
      [
        "Distancia foco-receptor, SID (cm):",
        formatCapturado(bc?.sid_cm),
        // #189: la tensión solo se cita si la consola la muestra.
        ...(ver(conv, "kv") ? ["Tensión (kVp):", formatCapturado(bc?.tecnica_kv)] : []),
      ],
    ],
    headStyles: { ...TABLE_STYLE.headStyles, halign: "center" as const },
    bodyStyles: { ...TABLE_STYLE.bodyStyles, halign: "center" as const },
    columnStyles: { 0: { halign: "left" as const }, 2: { halign: "left" as const } },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  const det = detalle213(conv);
  const esMasas = (bc?.formato ?? "contraste") === "masas";
  const niveles = esMasas ? NIVELES_MASAS_MM : NIVELES_BC;

  ctx.checkPage(24);
  addCaption(ctx, "Tabla 2.13.1. Evaluación del umbral de sensibilidad a bajo contraste");
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [[esMasas ? "Masas (mm)" : "% Contraste", ...niveles.map((n) => n.label)]],
    body: [["¿Visible?", ...niveles.map((n) => (bc?.[n.key] ? "SI" : "NO"))]],
    headStyles: { ...TABLE_STYLE.headStyles, halign: "center" as const },
    bodyStyles: { ...TABLE_STYLE.bodyStyles, halign: "center" as const },
    columnStyles: { 0: { halign: "left" as const } },
    didParseCell: (data) => {
      if (data.section === "body" && data.column.index > 0) {
        const val = data.cell.raw as string;
        data.cell.styles.textColor = val === "SI" ? COLOR_OK : COLOR_BAD;
        data.cell.styles.fontStyle = "bold";
      }
    },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  // ── 2.13.5 Análisis ──
  ctx.addSubsectionTitle("2.13.5.", "Análisis");

  if (!det) {
    ctx.addParagraph("No se registraron datos para esta prueba.");
  } else if (det.conforme) {
    ctx.addParagraph(
      "Se observa una cantidad de masas igual o superior a la requerida por el sistema."
    );
  } else if (esMasas) {
    ctx.addParagraph(
      `Se observa una cantidad de masas visible de ${det.visibles}, que no alcanza el mínimo requerido de 3.`
    );
  } else {
    ctx.addParagraph(
      `Se observa una cantidad de masas visible de ${det.visibles}, que no supera el mínimo requerido, y ninguno de los niveles de contraste evaluados alcanza valores por debajo del 4 %.`
    );
  }

  return 6;
}

// ─── Sección 2.12: Resolución espacial de alto contraste ───

function render212(ctx: InformeCtx, conv: DatosConvencional): number {
  const resol = conv.resolucion;
  const plmm = resol?.pares_lineas_plmm;

  // ── 2.12.4 Resultados ──
  ctx.addSubsectionTitle("2.12.4.", "Resultados");
  ctx.addParagraph("La prueba se llevó a cabo bajo las siguientes condiciones de medición:");

  ctx.checkPage(18);
  const { doc, autoTable } = ctx;
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    body: [
      [
        "Distancia foco-receptor, SID (cm):",
        formatCapturado(resol?.sid_cm),
        // #189: la tensión solo se cita si la consola la muestra.
        ...(ver(conv, "kv") ? ["Tensión (kVp):", formatCapturado(resol?.tecnica_kv)] : []),
      ],
    ],
    headStyles: { ...TABLE_STYLE.headStyles, halign: "center" as const },
    bodyStyles: { ...TABLE_STYLE.bodyStyles, halign: "center" as const },
    columnStyles: { 0: { halign: "left" as const }, 2: { halign: "left" as const } },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  ctx.addParagraph(
    "Se registró el grupo máximo de pares de líneas por milímetro visible de forma distinguible en la imagen obtenida."
  );

  ctx.checkPage(14);
  autoTable(doc, {
    ...TABLE_STYLE,
    startY: ctx.y,
    head: [["Parámetro", "Valor"]],
    body: [
      [
        "Cantidad de pares de líneas visibles (pl/mm)",
        plmm != null ? `${formatCapturado(plmm)} pl/mm` : "—",
      ],
    ],
    headStyles: { ...TABLE_STYLE.headStyles, halign: "center" as const },
    bodyStyles: { ...TABLE_STYLE.bodyStyles, halign: "center" as const },
    columnStyles: { 0: { halign: "left" as const } },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  // ── 2.12.5 Análisis ──
  ctx.addSubsectionTitle("2.12.5.", "Análisis");
  ctx.addParagraph(
    "El valor de resolución espacial obtenido fue comparado con el criterio de aceptación establecido en el protocolo de control de calidad aplicable."
  );
  if (plmm == null) {
    ctx.addParagraph("No se registró el valor de resolución espacial para esta prueba.");
  } else if (mayorOIgual(plmm, 2.4)) {
    ctx.addParagraph(
      "Se observa que la resolución espacial observada corresponde a un valor que se encuentra por encima del mínimo requerido."
    );
  } else {
    ctx.addParagraph(
      "Se observa que la resolución espacial observada corresponde a un valor que se encuentra por debajo del mínimo requerido."
    );
  }

  return 6;
}

// ─── Sección 2.11: Uniformidad y artefactos del detector ───

function render211(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable } = ctx;
  const dets = conv.uniformidadDetector ?? [];

  // ── 2.11.4 Resultados ──
  ctx.addSubsectionTitle("2.11.4.", "Resultados");

  if (dets.length === 0) {
    ctx.addParagraph("Sin datos registrados para esta prueba.");
    return 5;
  }

  ctx.addParagraph(
    "Se obtuvieron imágenes uniformes con el detector orientado en las direcciones ánodo–cátodo (AC, posición inicial) " +
      "y cátodo–ánodo (CA, rotación de 180°). En cada imagen se evaluaron cinco regiones de interés (ROI) distribuidas sobre el detector."
  );

  const roiLabels = ["ROI 1 (central)", "ROI 2", "ROI 3", "ROI 4", "ROI 5"];

  for (const [detIdx, det] of dets.entries()) {
    const detLabel = det.serie_detector ? ` — ${det.serie_detector}` : ` ${detIdx + 1}`;

    for (const orient of ["ac", "ca"] as const) {
      const orientLabel = orient === "ac" ? "Orientación AC 0°" : "Orientación CA 180°";
      const tableNum = detIdx * 2 + (orient === "ac" ? 1 : 2);
      addCaption(ctx, `Tabla 2.11.${tableNum}. ${orientLabel}${detLabel}`);

      const center = det[`roi_0_vmp_${orient}` as keyof typeof det] as number | undefined;

      const rows: (string | number)[][] = roiLabels.map((label, i) => {
        const vmp = det[`roi_${i}_vmp_${orient}` as keyof typeof det] as number | undefined;
        const desv = det[`roi_${i}_desv_${orient}` as keyof typeof det] as number | undefined;
        const uniformidad =
          i === 0 || center == null || vmp == null
            ? "—"
            : `${formatDecimal(Math.abs((vmp - center) / center) * 100, 2)} %`;
        return [
          label,
          vmp != null ? formatDecimal(vmp, 2) : "—",
          desv != null ? formatDecimal(desv, 2) : "—",
          uniformidad,
        ];
      });

      ctx.checkPage(40);
      autoTable(doc, {
        ...TABLE_STYLE,
        startY: ctx.y,
        head: [["ROI", "VMP", "Desviación", "Uniformidad (%)"]],
        body: rows,
        headStyles: { ...TABLE_STYLE.headStyles, halign: "center" as const },
        bodyStyles: { ...TABLE_STYLE.bodyStyles, halign: "center" as const },
        columnStyles: { 0: { halign: "left" as const } },
      });
      ctx.y = finalY(doc) + SPACE.table.after;
    }
  }

  // ── 2.11.5 Análisis ──
  ctx.addSubsectionTitle("2.11.5.", "Análisis");

  for (const det of dets) {
    const tolerancia = det.tolerancia_pct ?? tolerancia211Default(conv.sistema_adquisicion);

    const calcMax = (orient: "ac" | "ca") => {
      const center = det[`roi_0_vmp_${orient}` as keyof typeof det] as number | undefined;
      if (center == null) return null;
      let max = 0;
      for (let i = 1; i <= 4; i++) {
        const vmp = det[`roi_${i}_vmp_${orient}` as keyof typeof det] as number | undefined;
        if (vmp != null) max = Math.max(max, Math.abs((vmp - center) / center) * 100);
      }
      return max;
    };

    const maxAc = calcMax("ac");
    const maxCa = calcMax("ca");
    const maxGlobal =
      maxAc != null && maxCa != null ? Math.max(maxAc, maxCa) : (maxAc ?? maxCa ?? null);

    const unifConforme = maxGlobal == null || menorOIgual(maxGlobal, tolerancia);
    const conforme = unifConforme && !det.pixeles_defectuosos && !det.artefactos;

    let parrafo: string;
    if (conforme) {
      parrafo =
        `En la evaluación de uniformidad y artefactos del detector no se evidencian píxeles defectuosos en el detector ` +
        `ni artefactos en la imagen. El valor máximo de desviación de uniformidad obtenido fue de ` +
        `${maxGlobal != null ? formatDecimal(maxGlobal, 2) : "—"} %, el cual se encuentra dentro de la tolerancia establecida de ${tolerancia} %. ` +
        `En consecuencia, la prueba cumple con el criterio de aceptación.`;
    } else {
      const partes: string[] = [];
      if (det.pixeles_defectuosos)
        partes.push("se identificaron píxeles defectuosos en el detector");
      if (det.artefactos) partes.push("se observaron artefactos en la imagen");
      if (!unifConforme && maxGlobal != null)
        partes.push(
          `el valor máximo de desviación de uniformidad obtenido fue de ${formatDecimal(maxGlobal, 2)} %, superior a la tolerancia establecida de ${tolerancia} %`
        );
      parrafo =
        `En la evaluación de uniformidad y artefactos del detector, ` +
        partes.join("; ") +
        `. La prueba no cumple con el criterio de aceptación establecido.`;
    }
    ctx.addParagraph(parrafo);
  }

  return 6;
}

// ─── 2.14 — Integridad y limpieza de cassettes / pantallas IP ───

const CAMPOS_CASSETTE_214 = [
  { key: "integridad_externa" as const, label: "Integridad externa" },
  { key: "estado_interno" as const, label: "Estado interno IP" },
  { key: "polvo_suciedad" as const, label: "Polvo / suciedad" },
  { key: "rayones_defectos" as const, label: "Rayones / defectos" },
  { key: "limpieza_realizada" as const, label: "Limpieza realizada" },
];

function concepto214Label(v: "Conforme" | "No_conforme" | undefined): string {
  if (v === "Conforme") return "Conforme";
  if (v === "No_conforme") return "No conforme";
  return "—";
}

function render214(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable, addSubsectionTitle, addParagraph, checkPage } = ctx;
  const cassettes = conv.cassettes ?? [];

  addSubsectionTitle("2.14.4.", "Resultados");

  if (cassettes.length === 0) {
    addParagraph("No se registraron cassettes para esta prueba.");
    addSubsectionTitle("2.14.5.", "Análisis");
    addParagraph("No se registraron datos de inspección de cassettes.");
    return 6;
  }

  checkPage(20);
  autoTable(doc, {
    ...TABLE_STYLE,
    head: [["N°", "Serie", ...CAMPOS_CASSETTE_214.map((c) => c.label), "Concepto"]],
    body: cassettes.map((c, i) => [
      i + 1,
      c.serie_detector ?? "—",
      ...CAMPOS_CASSETTE_214.map((campo) => concepto214Label(c[campo.key])),
      concepto214Label(c.concepto),
    ]),
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 22 },
    },
    startY: ctx.y,
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  addSubsectionTitle("2.14.5.", "Análisis");

  const totalCassettes = cassettes.length;
  const conformes = cassettes.filter((c) => c.concepto === "Conforme").length;
  const noConformes = cassettes.filter((c) => c.concepto === "No_conforme").length;

  if (noConformes === 0 && conformes > 0) {
    addParagraph(
      `La inspección visual realizada a los ${totalCassettes} cassette${totalCassettes > 1 ? "s" : ""} y pantalla${totalCassettes > 1 ? "s" : ""} IP evaluado${totalCassettes > 1 ? "s" : ""} no evidenció defectos externos, presencia de polvo ni rayaduras que pudieran afectar la calidad de la imagen. Todos los cassettes inspeccionados cumplen con el criterio de aceptación.`
    );
  } else if (noConformes > 0) {
    const seriesNC = cassettes
      .filter((c) => c.concepto === "No_conforme")
      .map((c) => c.serie_detector ?? `cassette ${cassettes.indexOf(c) + 1}`)
      .join(", ");
    addParagraph(
      `La inspección visual evidenció defectos o condiciones no conformes en ${noConformes} de los ${totalCassettes} cassette${totalCassettes > 1 ? "s" : ""} evaluados (${seriesNC}). Se requiere atención sobre los elementos identificados para garantizar la calidad de la imagen radiográfica.`
    );
  } else {
    addParagraph("Inspección realizada. Se registraron los resultados en la tabla anterior.");
  }

  return 6;
}

// ─── 2.16 — MTF ───

export function renderFotos216(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.16") {
  const fotos = conv.fotos216 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica para el análisis MTF.");
    return;
  }
  let nFig = 0;
  for (const foto of fotos) {
    ctx.checkPage(70);
    const maxW = CONTENT_WIDTH;
    const maxH = 80;
    const ratio = Math.min(maxW / foto.width, maxH / foto.height);
    const w = foto.width * ratio;
    const h = foto.height * ratio;
    const pie = prepararPieFigura(ctx.doc, figCaption(codigo, ++nFig, foto.label), CONTENT_WIDTH);
    ctx.checkPage(h + pie.alto);
    const x = MARGIN_LEFT + (CONTENT_WIDTH - w) / 2;
    try {
      ctx.doc.addImage(foto.dataUrl, "JPEG", x, ctx.y, w, h);
    } catch {
      ctx.doc.addImage(foto.dataUrl, "PNG", x, ctx.y, w, h);
    }
    dibujarPieFigura(ctx.doc, pie, MARGIN_LEFT + CONTENT_WIDTH / 2, ctx.y + h, "center");
    ctx.y += h + pie.alto;
    ctx.doc.setFont("helvetica", "normal");
    ctx.doc.setTextColor(...COLOR_BLACK);
  }
}

function render216(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable, addSubsectionTitle, addParagraph, checkPage } = ctx;
  const m = conv.mtf;

  addSubsectionTitle("2.16.4.", "Resultados");

  if (!m) {
    addParagraph("No se registraron datos MTF para esta prueba.");
    addSubsectionTitle("2.16.5.", "Análisis");
    addParagraph("No se registraron datos de MTF.");
    return 6;
  }

  // Condiciones de medición
  const sid =
    m.distancia_foco_sensor_cm != null ? `${formatCapturado(m.distancia_foco_sensor_cm)} cm` : "—";
  const kv = m.tecnica_kv != null ? `${formatCapturado(m.tecnica_kv)} kVp` : "—";
  // #189: la tensión solo se cita si la consola la muestra.
  const tension = ver(conv, "kv") ? `tensión de referencia ${kv}, ` : "";
  const pixel = m.pixel_size_mm != null ? `${formatCapturado(m.pixel_size_mm)} mm` : "—";
  // Nyquist se deriva del píxel; el valor guardado queda para visitas sin píxel.
  const nyquistLpmm = nyquistDesdePixel(m.pixel_size_mm) ?? m.nyquist_lpmm;
  const nyquist = nyquistLpmm != null ? `${formatCapturado(nyquistLpmm)} lp/mm` : "—";
  // mA / t / mAs solo se citan si se cargaron (visitas previas no los tienen)
  // y si la consola los muestra (#189).
  const tecnica = [
    m.tecnica_ma != null && ver(conv, "ma")
      ? `corriente ${formatCapturado(m.tecnica_ma)} mA`
      : null,
    m.tecnica_tiempo_s != null && ver(conv, "tiempo")
      ? `tiempo ${formatCapturado(m.tecnica_tiempo_s)} s`
      : null,
    m.tecnica_mas != null && ver(conv, "mas")
      ? `exposición ${formatCapturado(m.tecnica_mas)} mAs`
      : null,
  ]
    .filter(Boolean)
    .map((t) => `${t}, `)
    .join("");
  addParagraph(
    `La prueba se llevó a cabo bajo las siguientes condiciones de medición: distancia foco-sensor ${sid}, ${tension}${tecnica}tamaño de píxel ${pixel} y frecuencia de Nyquist ${nyquist}.`
  );

  // Tabla de valores medidos
  checkPage(25);
  autoTable(doc, {
    ...TABLE_STYLE,
    head: [["Dirección", "MTF50 (lp/mm)", "MTF20 (lp/mm)"]],
    body: [
      ["Horizontal", formatCapturado(m.mtf50_horizontal), formatCapturado(m.mtf20_horizontal)],
      ["Vertical", formatCapturado(m.mtf50_vertical), formatCapturado(m.mtf20_vertical)],
    ],
    didDrawPage: undefined,
    startY: ctx.y,
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  addSubsectionTitle("2.16.5.", "Análisis");

  addParagraph(
    "Las curvas de MTF obtenidas presentan un comportamiento decreciente con el aumento de la frecuencia espacial, lo cual es característico de los sistemas de radiografía digital."
  );
  addParagraph(
    "Las frecuencias espaciales correspondientes a MTF50 y MTF20 permiten caracterizar la capacidad del detector para reproducir detalles espaciales en las direcciones horizontal y vertical."
  );
  addParagraph(
    "Los valores obtenidos son consistentes con el desempeño esperado para detectores digitales de radiografía general."
  );

  return 6;
}

// ─── 2.15 — Uniformidad de sensibilidad pantallas IP CR ───

function render215(ctx: InformeCtx, conv: DatosConvencional): number {
  const { doc, autoTable, addSubsectionTitle, addParagraph, checkPage } = ctx;
  const filas = conv.uniformidadCr ?? [];
  const reportaDi = conv.reporta_di ?? true;
  const reportaTei = conv.reporta_tei ?? true;

  addSubsectionTitle("2.15.4.", "Resultados");

  if (filas.length === 0) {
    addParagraph("No se registraron mediciones de uniformidad CR para esta prueba.");
    addSubsectionTitle("2.15.5.", "Análisis");
    addParagraph("No se registraron datos de uniformidad CR.");
    return 6;
  }

  checkPage(20);
  autoTable(doc, {
    ...TABLE_STYLE,
    head: [
      [
        "N°",
        "Serie cassette",
        "mAs",
        "EI",
        ...(reportaDi ? ["D.I."] : []),
        ...(reportaTei ? ["TEI"] : []),
      ],
    ],
    body: filas.map((u, i) => [
      i + 1,
      u.serie_cassette ?? "—",
      formatCapturado(u.carga_mas),
      formatCapturado(u.ei),
      ...(reportaDi ? [formatCapturado(u.di)] : []),
      ...(reportaTei ? [formatCapturado(u.tei)] : []),
    ]),
    startY: ctx.y,
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  // Calcular promedio y CV del EI
  const eiVals = filas.map((u) => u.ei ?? 0).filter((v) => v > 0);
  const promedioEi = eiVals.length > 0 ? promedio(eiVals) : null;
  const desvEi = eiVals.length >= 2 ? desviacion(eiVals) : null;
  const cv = promedioEi && desvEi != null ? (desvEi / promedioEi) * 100 : null;

  addSubsectionTitle("2.15.5.", "Análisis");

  if (promedioEi == null) {
    addParagraph("No se registraron valores de EI suficientes para calcular la uniformidad.");
    return 6;
  }

  const cvStr = cv != null ? `${formatDecimal(cv, 1)} %` : "—";
  const promedioStr = formatDecimal(promedioEi, 1);
  const desvStr = desvEi != null ? formatDecimal(desvEi, 1) : "—";

  if (cv != null && menorOIgual(cv, 10)) {
    addParagraph(
      `El análisis de uniformidad de sensibilidad entre las pantallas IP evaluadas arrojó un índice de exposición promedio de ${promedioStr} (desviación estándar: ${desvStr}), con un coeficiente de variación de ${cvStr}. El valor obtenido se encuentra dentro del criterio de aceptación establecido (CV <= 10 %), por lo que la prueba cumple con los requisitos de uniformidad.`
    );
  } else {
    addParagraph(
      `El análisis de uniformidad de sensibilidad entre las pantallas IP evaluadas arrojó un índice de exposición promedio de ${promedioStr} (desviación estándar: ${desvStr}), con un coeficiente de variación de ${cvStr}. El valor obtenido supera el criterio de aceptación establecido (CV <= 10 %), indicando diferencias de sensibilidad entre las pantallas que pueden afectar la consistencia de las imágenes.`
    );
  }

  return 6;
}

// ─── Renderizador genérico (esqueleto para grupos B–E) ───

function renderGenerico(ctx: InformeCtx, codigo: string, conv: DatosConvencional): number {
  ctx.addSubsectionTitle(`${codigo}.4.`, "Resultados");
  const resultado = conv.resultados.get(codigo);

  if (!resultado || (!resultado.completado && resultado.resultado_principal == null)) {
    ctx.addParagraph("Sin datos registrados para esta prueba.");
    return 5;
  }

  const lineas: string[] = [];
  if (resultado.resultado_principal != null) {
    lineas.push(`Resultado principal: ${resultado.resultado_principal}`);
  }
  if (resultado.resultado_secundario != null) {
    lineas.push(`Resultado secundario: ${resultado.resultado_secundario}`);
  }
  for (const [clave, valor] of Object.entries(resultado.datos_calculados ?? {})) {
    if (valor == null || typeof valor === "object") continue;
    lineas.push(
      `${clave.replace(/_/g, " ")}: ${typeof valor === "number" ? formatCapturado(valor) : String(valor)}`
    );
  }
  if (lineas.length === 0) {
    ctx.addParagraph("Prueba ejecutada — los resultados detallados se registran en la aplicación.");
  } else {
    for (const linea of lineas) ctx.addParagraph(linea);
  }
  return 5;
}

// ─── Entrada principal por sección ───

export function renderFotos217(ctx: InformeCtx, conv: DatosConvencional, codigo = "2.17") {
  const fotos = conv.fotos217 ?? [];
  if (fotos.length === 0) {
    ctx.addParagraph("No se adjuntó evidencia gráfica del montaje experimental.");
    return;
  }
  const { doc, autoTable } = ctx;
  let nFig = 0;
  for (const foto of fotos) {
    const maxW = CONTENT_WIDTH;
    const maxH = 80;
    const ratio = Math.min(maxW / foto.width, maxH / foto.height, 1);
    const w = foto.width * ratio;
    const h = foto.height * ratio;
    const x = MARGIN_LEFT + (CONTENT_WIDTH - w) / 2;
    const pie = prepararPieFigura(doc, figCaption(codigo, ++nFig, foto.label), CONTENT_WIDTH);
    ctx.checkPage(h + pie.alto);
    doc.addImage(foto.dataUrl, "JPEG", x, ctx.y, w, h);
    // El pie va como tabla "plain" de una celda: su relleno superior hace de
    // aire "antes" del pie de figura.
    autoTable(doc, {
      body: [[pie.lineas.join(" ")]],
      startY: ctx.y + h,
      styles: {
        fontSize: FONT.figureCaption,
        fontStyle: "italic",
        halign: "center",
        textColor: COLOR_GRAY,
      },
      theme: "plain",
      margin: TABLE_MARGIN,
    });
    ctx.y = finalY(doc) + SPACE.figureCaption.after;
  }
}

function render217(ctx: InformeCtx, conv: DatosConvencional): number {
  const { addParagraph, addSubsectionTitle, checkPage, autoTable, doc } = ctx;
  const s = conv.caeSetup;
  const byToma = new Map(conv.caeMediciones.map((m) => [m.toma_numero, m]));

  function pctVar217(medido: number | undefined, base: number | undefined): number | null {
    if (!medido || !base) return null;
    return Math.abs(medido - base) / Math.abs(base);
  }

  function fmtPct(v: number | null) {
    return v == null ? "—" : `${formatDecimal(v * 100, 1)} %`;
  }

  // Condiciones generales
  const distancia = conv.raysafeSetup?.distancia_foco_detector_d2_cm ?? 100;
  addParagraph(
    `Las mediciones se implementaron a una distancia foco sensor de ${distancia} cm. Tensión de referencia: 70 kVp.`
  );

  // Tabla 2.17.1 — registro de mediciones
  checkPage(30);
  addSubsectionTitle("2.17.4.", "Resultados");

  const filas217 = conv.caeMediciones.map((m) => [
    String(m.toma_numero),
    formatCapturado(m.kv_nominal),
    m.espesor_cu_mm != null ? `Cu ${formatCapturado(m.espesor_cu_mm)} mm` : "—",
    m.posicion_sensor ?? "—",
    formatCapturado(m.carga_mas),
    formatCapturado(m.ei),
    formatCapturado(m.di),
  ]);

  checkPage(20);
  addCaption(ctx, "Tabla 2.17.1. Registro de mediciones de sensibilidad del CAE");
  autoTable(doc, {
    ...TABLE_STYLE,
    head: [["#", "kVp", "Espesor / Atenuador", "Posición Sensor CAE", "mAs", "EI", "D.I."]],
    body: filas217.length > 0 ? filas217 : [["—", "—", "—", "—", "—", "—", "—"]],
    startY: ctx.y,
    didDrawPage: () => {
      ctx.y = 30;
    },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  // Análisis
  addSubsectionTitle("2.17.5.", "Análisis");

  const t9 = byToma.get(9);
  const hayBase = s?.mas_base_217 != null || s?.ei_base_217 != null;

  if (!t9 || !hayBase) {
    addParagraph(
      "No se dispone de valores de referencia previos para realizar la comparación. Los valores obtenidos en esta visita se establecen como valores de referencia para futuras evaluaciones."
    );
  } else {
    const varMas = pctVar217(t9.carga_mas, s?.mas_base_217);
    const varEi = pctVar217(t9.ei, s?.ei_base_217);
    const varDi = pctVar217(t9.di, s?.di_base_217);

    checkPage(30);
    addCaption(ctx, "Tabla 2.17.2. Análisis de resultados de sensibilidad");
    autoTable(doc, {
      ...TABLE_STYLE,
      head: [["Parámetro", "Valor medido", "Valor base", "% Variación", "Concepto"]],
      body: [
        [
          "Carga (mAs)",
          formatCapturado(t9.carga_mas),
          formatCapturado(s?.mas_base_217),
          fmtPct(varMas),
          varMas == null ? "—" : menorOIgual(varMas, 0.5) ? "Conforme" : "No conforme",
        ],
        [
          "EI",
          t9.ei != null ? String(t9.ei) : "—",
          s?.ei_base_217 != null ? String(s.ei_base_217) : "—",
          fmtPct(varEi),
          varEi == null ? "—" : menorOIgual(varEi, 0.5) ? "Conforme" : "No conforme",
        ],
        [
          "D.I.",
          t9.di != null ? String(t9.di) : "—",
          s?.di_base_217 != null ? String(s.di_base_217) : "—",
          varDi == null ? "NA" : fmtPct(varDi),
          varDi == null ? "NA" : menorOIgual(varDi, 0.5) ? "Conforme" : "No conforme",
        ],
      ],
      startY: ctx.y,
      didDrawPage: () => {
        ctx.y = 30;
      },
      didParseCell: colorearConcepto(4),
    });
    ctx.y = finalY(doc) + SPACE.table.after;

    const vals217 = [varMas, varEi, varDi].filter((v): v is number => v != null);
    const conforme217 = vals217.length === 0 || menorOIgual(Math.max(...vals217), 0.5);

    addParagraph(
      conforme217
        ? "Los valores obtenidos de carga (mAs), indicador de exposición (EI) y desviación del indicador (D.I.) se compararon con los valores de referencia establecidos para el equipo bajo las mismas condiciones de exposición. La comparación realizada evidencia que las variaciones observadas en los parámetros evaluados se mantienen dentro de la tolerancia establecida para esta prueba, indicando una respuesta estable del sistema de control automático de exposición."
        : "Los valores obtenidos de carga (mAs), indicador de exposición (EI) y desviación del indicador (D.I.) se compararon con los valores de referencia establecidos para el equipo bajo las mismas condiciones de exposición. La comparación realizada evidencia que uno o más parámetros evaluados superan la tolerancia del 50 % establecida para esta prueba, lo que indica una posible modificación en la respuesta del sistema de control automático de exposición."
    );
  }

  return 6;
}

function render218(ctx: InformeCtx, conv: DatosConvencional): number {
  const { addParagraph, addSubsectionTitle, checkPage, autoTable, doc } = ctx;

  function fmtPct(v: number | null) {
    return v == null ? "—" : `${formatDecimal(v * 100, 1)} %`;
  }

  function rangeVar(arr: number[]): number | null {
    if (arr.length === 0) return null;
    const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
    if (!mean) return null;
    return (Math.max(...arr) - Math.min(...arr)) / mean;
  }

  // Tomas 2-8 (7 combinaciones de sensor a 70kVp, Cu 1mm)
  const tomas218 = conv.caeMediciones.filter((m) => m.toma_numero >= 2 && m.toma_numero <= 8);

  checkPage(30);
  addSubsectionTitle("2.18.4.", "Resultados");
  addParagraph("Tensión de referencia: 70 kVp. Espesor/atenuador: Cu 1 mm.");

  const filas218 = tomas218.map((m) => [
    m.posicion_sensor ?? "—",
    formatCapturado(m.carga_mas),
    formatCapturado(m.ei),
    formatCapturado(m.di),
  ]);

  addCaption(ctx, "Tabla 2.18.1. Resultados consistencia entre los sensores del CAE");
  autoTable(doc, {
    ...TABLE_STYLE,
    head: [["Posición Sensor CAE", "Carga (mAs)", "EI", "D.I."]],
    body: filas218.length > 0 ? filas218 : [["—", "—", "—", "—"]],
    startY: ctx.y,
    didDrawPage: () => {
      ctx.y = 30;
    },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  addSubsectionTitle("2.18.5.", "Análisis");

  const masVals = tomas218.map((m) => m.carga_mas).filter((v): v is number => v != null && v > 0);
  const eiVals = tomas218.map((m) => m.ei).filter((v): v is number => v != null && v > 0);
  const varMas = rangeVar(masVals);
  const varEi = rangeVar(eiVals);
  const promMas = masVals.length > 0 ? masVals.reduce((a, b) => a + b, 0) / masVals.length : null;
  const promEi = eiVals.length > 0 ? eiVals.reduce((a, b) => a + b, 0) / eiVals.length : null;

  checkPage(25);
  addCaption(ctx, "Tabla 2.18.2. Análisis de resultados de consistencia");
  autoTable(doc, {
    ...TABLE_STYLE,
    head: [["Parámetro", "Valor promedio", "% Variación", "Concepto"]],
    body: [
      [
        "Carga (mAs)",
        promMas != null ? fmt(promMas, 3) : "—",
        fmtPct(varMas),
        varMas == null ? "—" : menorOIgual(varMas, 0.3) ? "Conforme" : "No conforme",
      ],
      [
        "EI",
        promEi != null ? fmt(promEi, 1) : "—",
        fmtPct(varEi),
        varEi == null ? "—" : menorOIgual(varEi, 0.3) ? "Conforme" : "No conforme",
      ],
    ],
    startY: ctx.y,
    didDrawPage: () => {
      ctx.y = 30;
    },
    didParseCell: colorearConcepto(3),
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  const vals218 = [varMas, varEi].filter((v): v is number => v != null);
  const conforme218 = vals218.length === 0 || menorOIgual(Math.max(...vals218), 0.3);

  addParagraph(
    conforme218
      ? "Las diferencias porcentuales calculadas respecto a los valores promedio para los parámetros evaluados se mantienen dentro de la tolerancia establecida para esta prueba. Lo anterior evidencia consistencia en la respuesta del sistema entre las diferentes configuraciones de sensores del control automático de exposición bajo las condiciones de irradiación evaluadas."
      : "Las diferencias porcentuales calculadas respecto a los valores promedio para uno o más parámetros evaluados superan la tolerancia establecida para esta prueba, lo que evidencia inconsistencia en la respuesta del sistema entre las diferentes configuraciones de sensores del control automático de exposición."
  );

  return 6;
}

function render219(ctx: InformeCtx, conv: DatosConvencional): number {
  const { addParagraph, addSubsectionTitle, checkPage, autoTable, doc } = ctx;

  function cv(arr: number[]): number | null {
    if (arr.length < 2) return null;
    const m = promedio(arr);
    if (!m) return null;
    return desviacion(arr) / m;
  }

  function fmtPct(v: number | null) {
    return v == null ? "—" : `${formatDecimal(v * 100, 1)} %`;
  }

  // Tomas 3, 9, 10, 11, 12 (5 repeticiones 70kVp, Cu 1mm, Centro)
  const tomasRep = conv.caeMediciones.filter(
    (m) => m.toma_numero === 3 || (m.toma_numero >= 9 && m.toma_numero <= 12)
  );

  checkPage(30);
  addSubsectionTitle("2.19.4.", "Resultados");
  addParagraph(
    "Tensión de referencia: 70 kVp. Espesor/atenuador: Cu 1 mm. Posición sensor: Centro."
  );

  const filas219 = tomasRep.map((m) => [
    m.espesor_cu_mm != null ? `Cu ${formatCapturado(m.espesor_cu_mm)} mm` : "—",
    m.posicion_sensor ?? "—",
    formatCapturado(m.carga_mas),
    formatCapturado(m.ei),
    formatCapturado(m.di),
  ]);

  addCaption(ctx, "Tabla 2.19.1. Resultados de repetibilidad del CAE");
  autoTable(doc, {
    ...TABLE_STYLE,
    head: [["Espesor / Atenuador", "Posición Sensor CAE", "Carga (mAs)", "EI", "D.I."]],
    body: filas219.length > 0 ? filas219 : [["—", "—", "—", "—", "—"]],
    startY: ctx.y,
    didDrawPage: () => {
      ctx.y = 30;
    },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  addSubsectionTitle("2.19.5.", "Análisis");

  const masVals = tomasRep.map((m) => m.carga_mas).filter((v): v is number => v != null && v > 0);
  const eiVals = tomasRep.map((m) => m.ei).filter((v): v is number => v != null && v > 0);
  const cvMas = cv(masVals);
  const cvEi = cv(eiVals);
  const promMas = masVals.length > 0 ? masVals.reduce((a, b) => a + b, 0) / masVals.length : null;
  const promEi = eiVals.length > 0 ? eiVals.reduce((a, b) => a + b, 0) / eiVals.length : null;
  const desvMas = cvMas != null && promMas != null ? cvMas * promMas : null;
  const desvEi = cvEi != null && promEi != null ? cvEi * promEi : null;

  checkPage(25);
  addCaption(ctx, "Tabla 2.19.2. Análisis de repetibilidad del CAE");
  autoTable(doc, {
    ...TABLE_STYLE,
    head: [["Parámetro", "Valor promedio", "Desviación estándar", "CV (%)", "Concepto"]],
    body: [
      [
        "Carga (mAs)",
        promMas != null ? fmt(promMas, 3) : "—",
        desvMas != null ? fmt(desvMas, 3) : "—",
        fmtPct(cvMas),
        cvMas == null ? "—" : menorOIgual(cvMas, 0.1) ? "Conforme" : "No conforme",
      ],
      [
        "EI",
        promEi != null ? fmt(promEi, 1) : "—",
        desvEi != null ? fmt(desvEi, 2) : "—",
        fmtPct(cvEi),
        cvEi == null ? "—" : menorOIgual(cvEi, 0.1) ? "Conforme" : "No conforme",
      ],
    ],
    startY: ctx.y,
    didDrawPage: () => {
      ctx.y = 30;
    },
    didParseCell: colorearConcepto(4),
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  const vals219 = [cvMas, cvEi].filter((v): v is number => v != null);
  const conforme219 = vals219.length === 0 || menorOIgual(Math.max(...vals219), 0.1);

  addParagraph(
    conforme219
      ? "Los coeficientes de variación obtenidos para los parámetros evaluados se mantienen dentro de la tolerancia establecida para esta prueba. Esto evidencia una respuesta repetible del sistema de control automático de exposición bajo condiciones equivalentes de irradiación."
      : "Uno o más coeficientes de variación obtenidos para los parámetros evaluados superan la tolerancia establecida para esta prueba, lo que evidencia una respuesta poco repetible del sistema de control automático de exposición."
  );

  return 6;
}

function render220(ctx: InformeCtx, conv: DatosConvencional): number {
  const { addParagraph, addSubsectionTitle, checkPage, autoTable, doc } = ctx;
  const s = conv.caeSetup;

  function pv(medido: number | undefined, base: number | undefined): number | null {
    if (!medido || !base) return null;
    return Math.abs(medido - base) / Math.abs(base);
  }

  function fmtPct(v: number | null) {
    return v == null ? "—" : `${formatDecimal(v * 100, 1)} %`;
  }

  const byToma = new Map(conv.caeMediciones.map((m) => [m.toma_numero, m]));

  // Tabla de mediciones (kVp + espesores)
  const filasKvp = [
    { toma: 1, kv: 60, esp: "Cu 1 mm" },
    { toma: 12, kv: 70, esp: "Cu 1 mm" },
    { toma: 13, kv: 80, esp: "Cu 1 mm" },
  ];
  const filasEsp = [
    { toma: 13, kv: 80, esp: "Cu 1 mm" },
    { toma: 14, kv: 80, esp: "Cu 2 mm" },
    { toma: 15, kv: 80, esp: "Cu 3 mm" },
  ];

  checkPage(40);
  addSubsectionTitle("2.20.4.", "Resultados");
  addCaption(
    ctx,
    "Tabla 2.20.1. Resultados de mediciones de compensación por kilovoltajes y espesores"
  );

  const todasFilas = [...filasKvp, ...filasEsp.slice(1)].map(({ toma, kv, esp }) => {
    const m = byToma.get(toma);
    return [
      String(kv),
      "Centro",
      esp,
      formatCapturado(m?.carga_mas),
      formatCapturado(m?.ei),
      formatCapturado(m?.di),
    ];
  });

  autoTable(doc, {
    ...TABLE_STYLE,
    head: [
      ["Tensión (kVp)", "Posición Sensor CAE", "Espesor / Atenuador", "Carga (mAs)", "EI", "D.I."],
    ],
    body: todasFilas.length > 0 ? todasFilas : [["—", "—", "—", "—", "—", "—"]],
    startY: ctx.y,
    didDrawPage: () => {
      ctx.y = 30;
    },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  addSubsectionTitle("2.20.5.", "Análisis");

  // Análisis kVp
  const t1 = byToma.get(1);
  const t12 = byToma.get(12);
  const t13 = byToma.get(13);
  const t14 = byToma.get(14);
  const t15 = byToma.get(15);

  addParagraph(
    "Los valores de carga (mAs), indicador de exposición (EI) y desviación del indicador (D.I.) obtenidos para los diferentes valores de kilovoltaje evaluados fueron comparados con los valores iniciales de referencia correspondientes."
  );

  checkPage(30);
  addCaption(ctx, "Tabla 2.20.2. Análisis compensación por kilovoltajes");
  const hayBaseKvp =
    s?.mas_base_60kv != null || s?.mas_base_70kv != null || s?.mas_base_80kv != null;
  autoTable(doc, {
    ...TABLE_STYLE,
    head: [["Parámetro", "% Var. 60 kVp", "% Var. 70 kVp", "% Var. 80 kVp"]],
    body: hayBaseKvp
      ? [
          [
            "Carga (mAs)",
            fmtPct(pv(t1?.carga_mas, s?.mas_base_60kv)),
            fmtPct(pv(t12?.carga_mas, s?.mas_base_70kv)),
            fmtPct(pv(t13?.carga_mas, s?.mas_base_80kv)),
          ],
          [
            "EI",
            fmtPct(pv(t1?.ei, s?.ei_base_60kv)),
            fmtPct(pv(t12?.ei, s?.ei_base_70kv)),
            fmtPct(pv(t13?.ei, s?.ei_base_80kv)),
          ],
          ["D.I.", "NA", "NA", "NA"],
        ]
      : [["Sin valores base registrados", "—", "—", "—"]],
    startY: ctx.y,
    didDrawPage: () => {
      ctx.y = 30;
    },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  addParagraph(
    "Los valores de carga (mAs), indicador de exposición (EI) y desviación del indicador (D.I.) obtenidos para los diferentes espesores evaluados fueron comparados con los valores iniciales de referencia correspondientes."
  );

  checkPage(30);
  addCaption(ctx, "Tabla 2.20.3. Análisis compensación por espesores");
  const hayBaseEsp = s?.mas_base_cu1 != null || s?.mas_base_cu2 != null || s?.mas_base_cu3 != null;
  autoTable(doc, {
    ...TABLE_STYLE,
    head: [["Parámetro", "% Var. Cu 1 mm", "% Var. Cu 2 mm", "% Var. Cu 3 mm"]],
    body: hayBaseEsp
      ? [
          [
            "Carga (mAs)",
            fmtPct(pv(t13?.carga_mas, s?.mas_base_cu1)),
            fmtPct(pv(t14?.carga_mas, s?.mas_base_cu2)),
            fmtPct(pv(t15?.carga_mas, s?.mas_base_cu3)),
          ],
          [
            "EI",
            fmtPct(pv(t13?.ei, s?.ei_base_cu1)),
            fmtPct(pv(t14?.ei, s?.ei_base_cu2)),
            fmtPct(pv(t15?.ei, s?.ei_base_cu3)),
          ],
          ["D.I.", "NA", "NA", "NA"],
        ]
      : [["Sin valores base registrados", "—", "—", "—"]],
    startY: ctx.y,
    didDrawPage: () => {
      ctx.y = 30;
    },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  const vals220 = [
    pv(t1?.carga_mas, s?.mas_base_60kv),
    pv(t1?.ei, s?.ei_base_60kv),
    pv(t12?.carga_mas, s?.mas_base_70kv),
    pv(t12?.ei, s?.ei_base_70kv),
    pv(t13?.carga_mas, s?.mas_base_80kv),
    pv(t13?.ei, s?.ei_base_80kv),
    pv(t13?.carga_mas, s?.mas_base_cu1),
    pv(t13?.ei, s?.ei_base_cu1),
    pv(t14?.carga_mas, s?.mas_base_cu2),
    pv(t14?.ei, s?.ei_base_cu2),
    pv(t15?.carga_mas, s?.mas_base_cu3),
    pv(t15?.ei, s?.ei_base_cu3),
  ].filter((v): v is number => v != null);
  const conforme220 = vals220.length === 0 || menorOIgual(Math.max(...vals220), 0.3);

  addParagraph(
    conforme220
      ? "Las variaciones porcentuales observadas se mantienen dentro de la tolerancia establecida para esta prueba, evidenciando una adecuada compensación del sistema de control automático de exposición frente a cambios de kilovoltaje y espesor."
      : "Una o más variaciones porcentuales observadas superan la tolerancia establecida para esta prueba, lo que evidencia una compensación inadecuada del sistema de control automático de exposición frente a cambios de kilovoltaje y/o espesor."
  );

  return 6;
}

function render221(ctx: InformeCtx, conv: DatosConvencional): number {
  const { addParagraph, addSubsectionTitle, checkPage, autoTable, doc } = ctx;
  const setup = conv.raysafeSetup;
  const d1 = setup?.distancia_foco_sensor_d1_cm ?? 100;
  const d2 = setup?.distancia_foco_detector_d2_cm ?? 100;
  const labelKerma = LABEL_UNIDAD_KERMA.mgy;

  const resultado = calcularResultado221(conv.raysafeMediciones, setup);

  checkPage(30);
  addSubsectionTitle("2.21.4.", "Resultados");
  addParagraph(
    `La dosis al receptor de imagen se calculó a partir de la dosis medida, aplicando la corrección geométrica por distancia de acuerdo con la ecuación 19 del IAEA-TECDOC-1958.`
  );
  addParagraph(`Distancia foco-sensor d1 (cm): ${formatCapturado(d1)}`);
  addParagraph(`Distancia foco-detector de imagen d2 (cm): ${formatCapturado(d2)}`);

  const cols221 = columnasVisibles<(typeof resultado.filas)[number] | undefined>(conv, [
    { head: "Programa", valor: (f) => f?.programa ?? "—" },
    { head: "Tensión (kVp)", valor: (f) => formatCapturado(f?.kvNominal), param: "kv" },
    { head: "Carga (mAs)", valor: (f) => formatCapturado(f?.masNominal), param: "mas" },
    { head: `Dosis medida (${labelKerma})`, valor: (f) => formatCapturado(f?.dosisMedida) },
    { head: "TPR", valor: () => "1" },
    {
      head: `Dosis al receptor (${labelKerma})`,
      valor: (f) => (f?.dosisReceptor != null ? formatDecimal(f.dosisReceptor, 5) : "—"),
    },
  ]);
  const filas221 = resultado.filas.map((f) => cols221.map((c) => c.valor(f)));

  addCaption(ctx, "Tabla 2.21.1. Registro de mediciones de dosis al receptor de imagen");
  autoTable(doc, {
    ...TABLE_STYLE,
    head: [cols221.map((c) => c.head)],
    // Sin filas: una fila vacía ("—", con TPR = 1) del mismo ancho que el encabezado.
    body: filas221.length > 0 ? filas221 : [cols221.map((c) => c.valor(undefined))],
    startY: ctx.y,
    didDrawPage: () => {
      ctx.y = 30;
    },
  });
  ctx.y = finalY(doc) + SPACE.table.after;

  addSubsectionTitle("2.21.5.", "Análisis");

  if (!resultado.hayBase) {
    addParagraph(
      "No se dispone de valores de referencia previos para la dosis al receptor. Los valores obtenidos en esta visita se establecen como valores de referencia base para futuras evaluaciones."
    );
  } else {
    const filas221Analisis = resultado.filas.map((f) => [
      f.programa,
      f.dosisReceptor != null ? formatDecimal(f.dosisReceptor, 5) : "—",
      formatCapturado(f.dosisBase),
      f.diferencia != null ? formatDecimal(f.diferencia, 5) : "—",
      f.conforme == null ? "—" : f.conforme ? "Conforme" : "No conforme",
    ]);

    checkPage(30);
    addCaption(ctx, "Tabla 2.21.2. Análisis de dosis al receptor de imagen");
    autoTable(doc, {
      ...TABLE_STYLE,
      head: [
        [
          "Programa",
          `Dosis receptor (${labelKerma})`,
          `Dosis base (${labelKerma})`,
          `Diferencia (${labelKerma})`,
          "Cumple",
        ],
      ],
      body: filas221Analisis,
      startY: ctx.y,
      didDrawPage: () => {
        ctx.y = 30;
      },
      didParseCell: colorearConcepto(4),
    });
    ctx.y = finalY(doc) + SPACE.table.after;

    const diffs221 = resultado.filas.map((f) => f.diferencia).filter((v): v is number => v != null);
    const conforme221 = diffs221.length === 0 || menor(Math.max(...diffs221), 0.01);

    addParagraph(
      conforme221
        ? "Las diferencias calculadas entre los valores de dosis al receptor obtenidos y los valores de referencia se encuentran dentro del criterio de aceptación establecido en el IAEA-TECDOC-1958 (diferencia < 0,01 mGy), evidenciando estabilidad en la dosis entregada al receptor de imagen."
        : "Una o más diferencias calculadas entre los valores de dosis al receptor obtenidos y los valores de referencia superan el criterio de aceptación establecido en el IAEA-TECDOC-1958 (diferencia < 0,01 mGy), lo que indica una variación significativa en la dosis entregada al receptor de imagen."
    );
  }

  return 6;
}

/** Frase de la metodología de la 2.4 (catálogo) que nombra los parámetros de la técnica. */
const FRASE_TECNICA_24 = "combinación representativa de tensión y corriente del generador";

/**
 * Metodología adaptada a los parámetros que muestra la consola (#189). Solo
 * reescribe el texto PREDETERMINADO del catálogo en código: una plantilla
 * publicada distinta o la edición por visita se respetan tal cual. Hoy solo la
 * 2.4 nombra parámetros ("tensión y corriente"); sin 'ma' se cita la
 * exposición (mAs) si la consola la muestra.
 */
export function adaptarMetodologia(
  codigo: string,
  texto: string,
  parametros: readonly ParametroConsola[] | null | undefined
): string {
  if (codigo !== "2.4") return texto;
  const predeterminado = CATALOGO_SECCIONES.find((c) => c.codigo === codigo)?.metodologia;
  if (texto !== predeterminado) return texto;
  const terminos = [
    muestraParametro(parametros, "kv") ? "tensión" : null,
    muestraParametro(parametros, "ma")
      ? "corriente"
      : muestraParametro(parametros, "mas")
        ? "exposición"
        : null,
  ].filter(Boolean);
  const nombres = terminos.length > 0 ? terminos.join(" y ") : "parámetros de irradiación";
  return texto.replace(FRASE_TECNICA_24, `combinación representativa de ${nombres} del generador`);
}

/**
 * Renderiza las subsecciones de resultados de una prueba (a partir de la .4).
 * Retorna el número de la siguiente subsección disponible (para Criterio).
 */
/** Textos de plantilla que algunos renderizadores imprimen dentro de sus resultados. */
export type TextosRender = Pick<TextosPrueba, "descripcionInstalacion">;

export function renderResultadosSeccion(
  ctx: InformeCtx,
  codigo: string,
  visita: VisitaEjecucion,
  conv: DatosConvencional,
  ubicacion: UbicacionRx | undefined,
  textos?: TextosRender
): number {
  switch (codigo) {
    case "2.1":
      return render21(ctx, visita, conv);
    case "2.2":
      return render22(ctx, conv, ubicacion, visita, textos);
    case "2.3":
      return render23(ctx, conv);
    case "2.4":
      return render24(ctx, conv);
    case "2.5":
      return render25(ctx, conv);
    case "2.6":
      return render26(ctx, conv);
    case "2.7":
      return render27(ctx, conv);
    case "2.8":
      return render28(ctx, conv);
    case "2.9":
      return render29(ctx, conv);
    case "2.10":
      return render210(ctx, conv);
    case "2.11":
      return render211(ctx, conv);
    case "2.12":
      return render212(ctx, conv);
    case "2.13":
      return render213(ctx, conv);
    case "2.14":
      return render214(ctx, conv);
    case "2.15":
      return render215(ctx, conv);
    case "2.16":
      return render216(ctx, conv);
    case "2.17":
      return render217(ctx, conv);
    case "2.18":
      return render218(ctx, conv);
    case "2.19":
      return render219(ctx, conv);
    case "2.20":
      return render220(ctx, conv);
    case "2.21":
      return render221(ctx, conv);
    default:
      return renderGenerico(ctx, codigo, conv);
  }
}

// ─── Análisis editable ───

const TITULO_ANALISIS = "Análisis";

/**
 * Decorador de `InformeCtx` que sustituye el texto narrativo del "Análisis"
 * de una prueba por `texto` (el que editó el físico), sin tocar los render2X.
 *
 * Después del título "Análisis", el primer párrafo imprime `texto` y los
 * párrafos automáticos siguientes se suprimen; las tablas y sus rótulos se
 * dibujan igual. Los párrafos anteriores al título pasan intactos. Si el
 * bloque no emite ningún párrafo (solo tabla), `flush()` imprime el texto al
 * final; si la prueba nunca emite el título, no se imprime nada.
 */
export function conAnalisisPersonalizado(
  ctx: InformeCtx,
  texto: string
): { ctx: InformeCtx; flush: () => void } {
  let enAnalisis = false;
  let impreso = false;

  const imprimirPendiente = () => {
    if (!enAnalisis || impreso) return;
    impreso = true;
    ctx.addParagraph(texto);
  };

  const decorado: InformeCtx = {
    doc: ctx.doc,
    autoTable: ctx.autoTable,
    get y() {
      return ctx.y;
    },
    set y(v: number) {
      ctx.y = v;
    },
    checkPage: (needed) => ctx.checkPage(needed),
    addParagraph: (text, fontSize, indent) => {
      if (!enAnalisis) {
        ctx.addParagraph(text, fontSize, indent);
        return;
      }
      imprimirPendiente();
    },
    addSubsectionTitle: (number, title) => {
      // Un título posterior cierra el bloque: el texto va antes de él.
      imprimirPendiente();
      enAnalisis = title === TITULO_ANALISIS;
      if (enAnalisis) impreso = false;
      ctx.addSubsectionTitle(number, title);
    },
  };

  return { ctx: decorado, flush: imprimirPendiente };
}

/**
 * Texto automático del "Análisis" de una prueba: los párrafos que el render2X
 * emite después del título "Análisis", unidos con una línea en blanco. Es el
 * predeterminado que el editor del pre-informe muestra para editar.
 *
 * Ejecuta el mismo renderizador del PDF sobre un documento descartable, así
 * el texto nunca diverge del informe. Devuelve `null` si la prueba no llega a
 * emitir "Análisis" (sin datos registrados, o la 2.2, cuyo Análisis sale del
 * catálogo).
 */
export async function textoAnalisisPredeterminado(
  codigo: string,
  visita: VisitaEjecucion,
  conv: DatosConvencional,
  ubicacion: UbicacionRx | undefined
): Promise<string | null> {
  const [{ jsPDF: JsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new JsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  let y = CONTENT_TOP;
  let enAnalisis = false;
  let huboAnalisis = false;
  const parrafos: string[] = [];
  const ctx: InformeCtx = {
    doc,
    autoTable,
    get y() {
      return y;
    },
    set y(v: number) {
      y = v;
    },
    checkPage: () => {},
    addParagraph: (text) => {
      if (enAnalisis) parrafos.push(text);
    },
    addSubsectionTitle: (_number, title) => {
      enAnalisis = title === TITULO_ANALISIS;
      if (enAnalisis) huboAnalisis = true;
    },
  };

  renderResultadosSeccion(ctx, codigo, visita, conv, ubicacion);
  return huboAnalisis ? parrafos.join("\n\n") : null;
}

/**
 * Predeterminado del "Análisis" de una prueba, leído de la base local. Lo usa
 * el editor del pre-informe: carga los datos sin imágenes e inyecta los del
 * equipo igual que `generarPreInforme`, para que el texto coincida con el PDF.
 */
export async function analisisPredeterminadoDeVisita(
  visitaId: string,
  codigo: string
): Promise<string | null> {
  const visita = await db.visitas.get(visitaId);
  if (!visita) return null;
  const [equipo, ubicacion, conv] = await Promise.all([
    visita.equipo_id ? db.equipos.get(visita.equipo_id) : undefined,
    visita.ubicacion_id ? db.ubicaciones_rx.get(visita.ubicacion_id) : undefined,
    recopilarDatosConv(visitaId, { sinImagenes: true }),
  ]);
  inyectarDatosEquipo(conv, equipo);
  return textoAnalisisPredeterminado(codigo, visita, conv, ubicacion);
}

// ─── Evidencia gráfica por prueba ───

type RenderFotos = (ctx: InformeCtx, conv: DatosConvencional, codigo: string) => void;

/**
 * Renderizador de evidencia gráfica por código de prueba. Las pruebas que no
 * están acá (2.1 tiene diagrama; 2.14 / 2.15 no llevan evidencia) no muestran
 * la subsección.
 */
const RENDER_FOTOS: Record<string, RenderFotos> = {
  "2.2": renderFotos22,
  "2.3": renderFotos23,
  "2.4": renderFotos24,
  "2.5": renderFotos25,
  "2.6": renderFotos26,
  "2.7": renderFotos27,
  "2.8": renderFotos28,
  "2.9": renderFotos29,
  "2.10": renderFotos210,
  "2.11": renderFotos211,
  "2.12": renderFotos212,
  "2.13": renderFotos213,
  "2.16": renderFotos216,
  "2.17": renderFotos217,
  "2.18": renderFotos217,
  "2.19": renderFotos217,
  "2.20": renderFotos217,
  "2.21": renderFotos221,
};

/** ¿La prueba `codigo` lleva subsección "Evidencia gráfica"? */
export function tieneEvidenciaGrafica(codigo: string): boolean {
  return codigo in RENDER_FOTOS;
}

/** Dibuja la evidencia gráfica de la prueba (sin el título de subsección). */
export function renderEvidenciaGrafica(
  ctx: InformeCtx,
  conv: DatosConvencional,
  codigo: string
): void {
  RENDER_FOTOS[codigo]?.(ctx, conv, codigo);
}

/**
 * Cantidad de fotos de evidencia gráfica disponibles para `codigo` — se usa
 * para reservar, ANTES de dibujar el título "Evidencia gráfica", la altura
 * real que va a necesitar (una foto vs. el texto "No se adjuntó..."). No
 * duplica el escalado de cada `renderFotosXX`: solo cuenta cuántas hay.
 */
export function contarFotosEvidencia(conv: DatosConvencional, codigo: string): number {
  switch (codigo) {
    case "2.2":
      return (conv.fotos22 ?? []).length;
    case "2.3":
      return (conv.fotos23 ?? []).length;
    case "2.4":
      return (conv.fotos24 ?? []).length;
    case "2.5":
      return (conv.fotos25 ?? []).length;
    case "2.6":
      return (conv.fotos26 ?? []).length;
    case "2.7":
      return (conv.fotos27 ?? []).length;
    case "2.8":
      return (conv.fotos28 ?? []).length;
    case "2.9":
      return (conv.fotos29 ?? []).length;
    case "2.10":
      return (conv.fotos210 ?? []).length;
    case "2.11":
      return (conv.fotos211 ?? []).length;
    case "2.12":
      return (conv.fotos212 ?? []).length;
    case "2.13":
      return (conv.fotos213 ?? []).length;
    case "2.16":
      return (conv.fotos216 ?? []).length;
    case "2.17":
    case "2.18":
    case "2.19":
    case "2.20":
      return (conv.fotos217 ?? []).length;
    case "2.21":
      return (conv.fotos221 ?? []).length;
    default:
      return 0;
  }
}
