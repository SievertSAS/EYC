// ============================================================
//  Tablas del informe PERIAPICAL (FT-LEC-6a): construcción PURA de filas.
//  Nada de aquí dibuja ni importa jsPDF: cada función devuelve texto listo
//  para `autoTable`, de modo que se prueba sin generar un PDF. Los números salen
//  de los evaluadores de `equipos/periapical` (nunca de lógica CONVENCIONAL).
//  Convención: dato faltante -> "—"; los campos del equipo sin dato -> "No
//  reporta" (igual que la identificación del equipo de CONVENCIONAL). Nada
//  imprime `undefined`, `NaN` ni `Infinity`.
// ============================================================

import { esPortatil, type Tubo } from "@/lib/db/types";
import { formatCapturado, formatDecimal } from "@/lib/decimal";
import { formatFechaParcial } from "@/lib/fecha-parcial";
import { CONFIG_PERI } from "@/lib/equipos/periapical/config-pruebas";
import {
  ITEMS_CONDICIONES_OPERACION_PERI,
  ITEMS_INSPECCION_EQUIPO_PERI,
} from "@/lib/equipos/periapical/inspeccion-items";
import {
  calcularChrPeri,
  calcularKermaBasePeri,
  calcularKvPeri,
  calcularRendimientoPeri,
  calcularTiempoPeri,
  disparosRendimientoPeri,
  kvClinico,
  masNominal,
} from "@/lib/equipos/periapical/evaluacion";
import { cargaTrabajoEstimada } from "@/lib/equipos/pruebas/levantamiento";
import { promedio } from "@/lib/equipos/pruebas/estadistica";
import { principales } from "@/lib/equipos/pruebas/raysafe/disparos";
import { linealidadConsecutiva } from "@/lib/equipos/pruebas/raysafe/rendimiento";
import type { DisparoRaysafe } from "@/lib/equipos/pruebas/tipos";
import { dato } from "../estilo-informe";
import type { DatosPeriapical } from "../datos-periapical";

export interface TablaPdf {
  head: string[];
  body: string[][];
}

const NO_REPORTA = "No reporta";
const SIN_DATO = "—";

/** Valor capturado (sin redondear, coma decimal); `—` si falta o no es finito. */
const cap = (n: number | null | undefined, maxDec = 6): string => formatCapturado(n, maxDec);

/** Texto de un campo del equipo: números con coma decimal; sin dato, "No reporta". */
const campo = (v: unknown): string =>
  typeof v === "number" ? formatCapturado(v, 6, NO_REPORTA) : dato(v, NO_REPORTA);

// ─── Identificación del equipo (A98-A142) ───

export function equipoGenerador(d: DatosPeriapical): string[][] {
  const e = d.equipo;
  return [
    ["Marca", campo(e?.gen_marca)],
    ["Modelo", campo(e?.gen_modelo)],
    ["No. de Serie", campo(e?.gen_numero_serie)],
    ["Fecha de fabricación", formatFechaParcial(e?.gen_fecha_fabricacion, NO_REPORTA)],
    ["Fase del generador", campo(e?.gen_fase?.replace(/_/g, " "))],
    // Regla de negocio: la energía sin dato es siempre "No aplica", nunca "No reporta".
    ["Energía fotones / electrones (MeV)", dato(e?.gen_energia_fotones_mev, "No aplica")],
  ];
}

export function equipoTubo(t: Tubo, d: DatosPeriapical): string[][] {
  return [
    ["Marca", campo(t.marca)],
    ["Modelo", campo(t.modelo)],
    ["No. Serie", campo(t.numero_serie)],
    ["Tipo", campo(t.tipo)],
    ["mAs máximo", campo(t.mas_max)],
    ["kV máx", campo(t.kv_max)],
    ["mA máx", campo(t.ma_max)],
    ["Foco fino (mm)", campo(t.foco_fino_mm)],
    // La mayoría de portátiles solo tiene foco fino.
    ["Foco grueso (mm)", dato(t.foco_grueso_mm, esPortatil(d.equipo) ? "No aplica" : NO_REPORTA)],
  ];
}

export function equipoColimador(d: DatosPeriapical): string[][] {
  const e = d.equipo;
  return [
    ["Distancia Foco / Paciente (cm)", campo(e?.distancia_foco_paciente)],
    ["Bucky", campo(e?.bucky?.replace(/_/g, " "))],
    ["Sistema de Adquisición de Imágenes", campo(e?.sistema_adquisicion)],
    ["Filtración Inherente (mm Al)", campo(e?.filtracion_inherente_mmal)],
    ["Filtración Añadida (mm Al)", campo(e?.filtracion_anadida_mmal)],
  ];
}

export function condicionesAmbientales(d: DatosPeriapical): string[][] {
  return [
    ["Temperatura (°C)", d.visita.temperatura_c == null ? NO_REPORTA : cap(d.visita.temperatura_c)],
    ["Presión (hPa)", d.visita.presion_hpa == null ? NO_REPORTA : cap(d.visita.presion_hpa)],
  ];
}

// ─── 3.A.1 Levantamiento: Tablas 1 y 2 ───

const porPunto = (d: DatosPeriapical) =>
  [...d.tablas.mediciones].sort((a, b) => a.punto_numero - b.punto_numero);

const etiquetaArea = (a: string | undefined): string =>
  a ? a.charAt(0).toUpperCase() + a.slice(1) : SIN_DATO;

const etiquetaConceptoCelda = (c: string | null | undefined): string =>
  c
    ? c.replace(/_/g, " ").replace(/^No (\w)/, (_m, x: string) => `No ${x.toLowerCase()}`)
    : SIN_DATO;

function tecnica(kv?: number, ma?: number, t?: number): string {
  return `Técnica utilizada: Tensión (kV): ${cap(kv)}    Corriente (mA): ${cap(ma)}    Tiempo (s): ${cap(t)}`;
}

export function tecnicaLevantamiento(d: DatosPeriapical): string {
  const s = d.tablas.levantamientoSetup;
  return tecnica(s?.tecnica_kv, s?.tecnica_ma, s?.tecnica_tiempo_s);
}

/** Parámetros de la estimación de dosis anual (A239-A245). */
export function cargaTrabajoLevantamiento(d: DatosPeriapical): string[][] {
  const s = d.tablas.levantamientoSetup;
  const nr = d.visita.radiografias_por_semana;
  const masMax = d.visita.mas_maximo_usado;
  const wEstimada =
    s?.w_estimada ?? (nr != null && masMax != null ? cargaTrabajoEstimada(nr, masMax) : undefined);
  return [
    ["Fondo natural de radiación ionizante (µSv/h)", cap(s?.fondo_natural_usv_h)],
    ["Radiografías por semana (NR)", cap(nr)],
    ["Exposición máxima clínica (mAs)", cap(masMax)],
    ["Carga de trabajo W estimada (mA·min/semana)", cap(wEstimada, 4)],
    [
      "Carga de trabajo estándar (mA·min/semana)",
      cap(s?.w_estandar ?? CONFIG_PERI.levantamiento.wEstandar),
    ],
    ["Corriente utilizada en la prueba I (mA)", cap(s?.tecnica_ma)],
    ["Factor de uso (U)", cap(s?.factor_uso_u)],
    ["Semanas laborales", cap(s?.semanas_laborales ?? CONFIG_PERI.levantamiento.semanasDefecto)],
  ];
}

export function tabla1(d: DatosPeriapical): TablaPdf {
  return {
    head: ["No.", "Punto de medición", "Lectura (mSv/h)"],
    body: porPunto(d).map((m) => [
      String(m.punto_numero),
      dato(m.ubicacion_descripcion),
      cap(
        m.tasa_dosis_msv_h ?? (m.tasa_dosis_usv_h == null ? undefined : m.tasa_dosis_usv_h / 1000)
      ),
    ]),
  };
}

export function tabla2(d: DatosPeriapical): TablaPdf {
  return {
    head: [
      "No.",
      "Punto de medición",
      "Factor de ocupación T",
      "Dosis anual (mSv/año)",
      "Tipo de área",
      "Concepto",
    ],
    body: porPunto(d).map((m) => [
      String(m.punto_numero),
      dato(m.ubicacion_descripcion),
      cap(m.factor_ocupacion_t),
      // Misma precisión que la Tabla 2.1.2 de CONVENCIONAL (#199).
      formatDecimal(m.dosis_anual_msv, 6),
      etiquetaArea(m.tipo_area),
      etiquetaConceptoCelda(m.concepto),
    ]),
  };
}

// ─── 3.A.2 Inspección: Tablas 3, 4 y 5 ───

function tablaChecklist(
  d: DatosPeriapical,
  seccion: "equipo" | "condiciones_operacion",
  items: readonly string[]
): TablaPdf {
  return {
    head: ["No.", "Descripción", "Concepto", "Observaciones"],
    body: items.map((descripcion, i) => {
      const fila = d.tablas.inspeccion.find(
        (x) => x.seccion === seccion && x.item_numero === i + 1
      );
      return [
        String(i + 1),
        descripcion,
        etiquetaConceptoCelda(fila?.concepto),
        fila ? fila.observacion?.trim() || "Ninguna." : SIN_DATO,
      ];
    }),
  };
}

export const tabla3 = (d: DatosPeriapical) =>
  tablaChecklist(d, "equipo", ITEMS_INSPECCION_EQUIPO_PERI);

export const tabla4 = (d: DatosPeriapical) =>
  tablaChecklist(d, "condiciones_operacion", ITEMS_CONDICIONES_OPERACION_PERI);

export function tabla5(d: DatosPeriapical): TablaPdf {
  return {
    head: ["No.", "Descripción", "Cantidad", "Concepto", "Observaciones"],
    body: d.tablas.elementos.map((e, i) => [
      String(i + 1),
      dato(e.descripcion),
      cap(e.cantidad),
      etiquetaConceptoCelda(e.concepto),
      e.observacion?.trim() || "Ninguna.",
    ]),
  };
}

// ─── 3.A.3 Colimación: Tabla 6 ───

export function tecnicaColimacion(d: DatosPeriapical): string {
  const c = d.tablas.colimacion;
  return tecnica(c?.tecnica_kv, c?.tecnica_ma, c?.tecnica_tiempo_s);
}

export function tabla6(d: DatosPeriapical): TablaPdf {
  const c = d.tablas.colimacion;
  return {
    head: ["Parámetro", "Valor medido"],
    body: [
      ["Distancia mínima foco-piel (cm)", cap(c?.distancia_foco_piel_min_cm)],
      ["Diámetro nominal interior (cm)", cap(c?.diametro_cono_interno_nominal_cm)],
      ["Diámetro nominal exterior (cm)", cap(c?.diametro_cono_externo_nominal_cm)],
      ["Diámetro medido en la imagen (cm)", cap(c?.diametro_campo_medido_cm)],
    ],
  };
}

// ─── 3.A.4 / 3.A.5 Tiempo y kV: Tablas 7-10 ───

/** Disparos principales ordenados por su valor nominal y luego por toma. */
function principalesPor(
  d: DatosPeriapical,
  nominal: (m: DisparoRaysafe) => number | undefined,
  tiene: (m: DisparoRaysafe) => boolean
): DisparoRaysafe[] {
  return principales(d.tablas.raysafeMediciones, null)
    .filter(tiene)
    .sort((a, b) => (nominal(a) ?? 0) - (nominal(b) ?? 0) || a.toma_numero - b.toma_numero);
}

export function tabla7(d: DatosPeriapical): TablaPdf {
  const filas = principalesPor(
    d,
    (m) => m.tiempo_nominal_s,
    (m) => m.tiempo_nominal_s != null || m.tiempo_medido_s != null
  );
  return {
    head: ["No.", "Tiempo nominal (s)", "Tiempo medido (s)"],
    body: filas.map((m, i) => [String(i + 1), cap(m.tiempo_nominal_s), cap(m.tiempo_medido_s)]),
  };
}

export function tabla8(d: DatosPeriapical): TablaPdf {
  return {
    head: [
      "Tiempo nominal (s)",
      "Tiempo promedio medido (s)",
      "Desviación máxima (%)",
      "Desviación estándar (s)",
      "CV (%)",
    ],
    body: calcularTiempoPeri(d.tablas).map((r) => [
      cap(r.nominal),
      cap(r.prom, 4),
      // Sin tiempo en la consola la exactitud no se evalúa (#190): solo la repetibilidad.
      r.conformeExactitud === null ? SIN_DATO : cap(r.desvPct, 2),
      cap(r.std, 4),
      cap(r.cvPct, 2),
    ]),
  };
}

export function tabla9(d: DatosPeriapical): TablaPdf {
  const filas = principalesPor(
    d,
    (m) => m.kv_nominal,
    (m) => m.kv_nominal != null || m.kv_medido != null
  );
  return {
    head: ["No.", "Tensión nominal (kVp)", "Tensión medida (kVp)"],
    body: filas.map((m, i) => [String(i + 1), cap(m.kv_nominal), cap(m.kv_medido)]),
  };
}

export function tabla10(d: DatosPeriapical): TablaPdf {
  return {
    head: [
      "Tensión nominal (kVp)",
      "Tensión medida promedio (kVp)",
      "Desviación máxima (%)",
      "Desviación estándar (kV)",
      "CV (%)",
    ],
    body: calcularKvPeri(d.tablas).map((r) => [
      cap(r.nominal),
      cap(r.prom, 3),
      r.conformeExactitud === null ? SIN_DATO : cap(r.desvPct, 2),
      cap(r.std, 3),
      cap(r.cvPct, 2),
    ]),
  };
}

// ─── 3.A.6 CHR: Tablas 11-12 ───

export function tabla11(d: DatosPeriapical): TablaPdf {
  const filas = principalesPor(
    d,
    (m) => m.kv_nominal,
    (m) => m.kv_nominal != null && m.chr_medido_mmal != null
  );
  return {
    head: ["Tensión nominal (kVp)", "Capa hemirreductora medida (mmAl)"],
    body: filas.map((m) => [cap(m.kv_nominal), cap(m.chr_medido_mmal, 3)]),
  };
}

export function tabla12(d: DatosPeriapical): TablaPdf {
  return {
    head: [
      "Tensión nominal (kVp)",
      "CHR mínima requerida (mmAl)",
      "CHR medida (mmAl)",
      "Resultado",
    ],
    body: calcularChrPeri(d.tablas).map((r) => [
      cap(r.kvNominal),
      cap(r.chrMin, 2),
      cap(r.chrProm, 3),
      r.chrMin == null ? SIN_DATO : r.conforme ? "Conforme" : "No conforme",
    ]),
  };
}

// ─── 3.A.7 Kerma en aire incidente: Tablas 13-14 ───

const PROGRAMA_KERMA = "Diente molar superior";

/** Disparos del bloque del molar superior al kVp clínico, con kerma medido. */
function disparosKerma(d: DatosPeriapical): DisparoRaysafe[] {
  const kv = kvClinico(d.tablas);
  return principales(d.tablas.raysafeMediciones, new Set([CONFIG_PERI.rendimiento.bloqueKerma]))
    .filter((m) => kv === undefined || m.kv_nominal === kv)
    .filter((m) => m.dosis_medida_mgy != null)
    .sort((a, b) => a.toma_numero - b.toma_numero);
}

export function tabla13(d: DatosPeriapical): TablaPdf {
  return {
    head: ["Programa", "Tensión (kV)", "Exposición (mAs)", "Kerma (mGy)"],
    body: disparosKerma(d).map((m) => [
      PROGRAMA_KERMA,
      cap(m.kv_nominal),
      cap(masNominal(m), 4),
      cap(m.dosis_medida_mgy, 4),
    ]),
  };
}

export function tabla14(d: DatosPeriapical): TablaPdf {
  const shots = disparosKerma(d);
  const head = [
    "Programa",
    "Kerma promedio (mGy)",
    "Valor base institucional (mGy)",
    "Diferencia (%)",
    "Concepto",
  ];
  if (shots.length === 0) return { head, body: [] };
  const medido = promedio(shots.map((m) => m.dosis_medida_mgy!));
  const base = d.tablas.valoresBase?.kerma_base_mgy;
  const r = calcularKermaBasePeri(d.tablas);
  const [dif, concepto] =
    r.estado === "evaluado"
      ? [cap(r.difPct, 2), r.conforme ? "Conforme" : "No conforme"]
      : [SIN_DATO, SIN_DATO];
  // Sin base el valor base no existe; con técnica distinta se muestra, pero no se compara.
  const baseTexto = r.estado === "sin_base" ? SIN_DATO : cap(base, 4);
  return { head, body: [[PROGRAMA_KERMA, cap(medido, 4), baseTexto, dif, concepto]] };
}

/**
 * Motivo provisional de "técnica distinta" hasta que PR3 lo reemplace por
 * `MOTIVO_TECNICA_DISTINTA_3A7` (periapical/informe-secciones.ts).
 */
export const MOTIVO_TECNICA_DISTINTA_PROVISIONAL =
  "La técnica utilizada en esta visita (tensión, exposición o distancia) difiere de la registrada con el valor base institucional, por lo que la comparación no es concluyente.";

/** Nota bajo la Tabla 14: línea base nueva o motivo de "técnica distinta"; `undefined` si no hay nota. */
export function notaKerma(d: DatosPeriapical): string | undefined {
  const r = calcularKermaBasePeri(d.tablas);
  if (r.estado === "sin_base" && r.candidatoBase != null) {
    return `El equipo no tiene un valor base institucional registrado: el kerma medido en esta visita (${cap(r.candidatoBase, 4)} mGy) queda como línea base para las evaluaciones posteriores.`;
  }
  if (r.estado === "tecnica_distinta") return MOTIVO_TECNICA_DISTINTA_PROVISIONAL;
  return undefined;
}

// ─── 3.A.8 Rendimiento: Tablas 15-16 ───

export function tabla15(d: DatosPeriapical): TablaPdf {
  const filas = disparosRendimientoPeri(d.tablas).sort(
    (a, b) => (a.grupo_numero ?? 0) - (b.grupo_numero ?? 0) || a.toma_numero - b.toma_numero
  );
  return {
    head: [
      "No.",
      "Tensión nominal (kVp)",
      "Tiempo nominal (s)",
      "Exposición nominal (mAs)",
      "Tiempo medido (s)",
      "Kerma en aire medido (mGy)",
    ],
    body: filas.map((m, i) => [
      String(i + 1),
      cap(m.kv_nominal),
      cap(m.tiempo_nominal_s),
      cap(masNominal(m), 4),
      cap(m.tiempo_medido_s),
      cap(m.dosis_medida_mgy, 4),
    ]),
  };
}

export function tabla16(d: DatosPeriapical): TablaPdf {
  const distancia = d.tablas.raysafeSetup?.distancia_foco_sensor_cm ?? 100;
  const r = calcularRendimientoPeri(d.tablas);
  const disparos = disparosRendimientoPeri(d.tablas);
  const lin = linealidadConsecutiva(r.bloques.map((b) => b.rendimientoUgyMas)).porPaso;
  return {
    head: [
      "No.",
      "Tiempo nominal (s)",
      "Exposición estimada (mAs)",
      `Kerma en aire promedio (mGy) a ${cap(distancia, 2)} cm`,
      "Rendimiento a 100 cm (µGy/mAs)",
      "CV (%)",
      "Linealidad (%)",
    ],
    body: r.bloques.map((b, i) => {
      const tiempos = disparos
        .filter((m) => m.grupo_numero === b.grupoNumero && m.tiempo_nominal_s != null)
        .map((m) => m.tiempo_nominal_s!);
      return [
        String(i + 1),
        tiempos.length > 0 ? cap(promedio(tiempos)) : SIN_DATO,
        cap(b.cargaMas, 4),
        cap(b.kermaProm, 4),
        cap(b.rendimientoUgyMas, 2),
        cap(b.cvPct, 2),
        lin[i] == null ? SIN_DATO : cap(lin[i], 2),
      ];
    }),
  };
}

// ─── 3.A.9 Procesamiento de películas: Tabla 17 ───

export function tecnicaProcesamiento(d: DatosPeriapical): string[] {
  const p = d.tablas.procesamiento;
  return [
    tecnica(p?.tecnica_kv, p?.tecnica_ma, p?.tecnica_tiempo_s),
    `Distancia foco-película radiográfica (cm): ${cap(p?.distancia_foco_pelicula_cm)}`,
  ];
}

const RESULTADO_PROCESAMIENTO = {
  Visible: "Visible",
  No_visible: "No visible",
  No_aplica: "No aplica",
} as const;

export function tabla17(d: DatosPeriapical): TablaPdf {
  const sinPelicula =
    d.tablas.sistema_adquisicion != null &&
    CONFIG_PERI.sistemasSinPelicula.includes(d.tablas.sistema_adquisicion);
  const medido = d.tablas.procesamiento?.resultado;
  const resultado = sinPelicula ? "No aplica" : medido ? RESULTADO_PROCESAMIENTO[medido] : SIN_DATO;
  return {
    head: ["Parámetro evaluado", "Resultado"],
    body: [["Visibilidad del objeto radiopaco sobre la película procesada", resultado]],
  };
}
