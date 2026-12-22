import { db } from "@/lib/db";
import type { ParametroConsola } from "@/lib/db/types";
import { muestraParametro } from "@/lib/equipos/parametros-consola";
import { mayor, mayorOIgual, menor, menorOIgual } from "../pruebas/comparar";
import { promedio } from "../pruebas/estadistica";
import { evaluarInspeccion } from "../pruebas/inspeccion";
import { evaluarContraBase, type ResultadoBase } from "../pruebas/kerma-base";
import { evaluarLevantamiento } from "../pruebas/levantamiento";
import { calcularChr, veredictoChr, type ResultadoChrGrupo } from "../pruebas/raysafe/chr";
import { convertirKerma } from "../pruebas/raysafe/unidades";
import { agrupar, principales } from "../pruebas/raysafe/disparos";
import { calcularExactitudKv } from "../pruebas/raysafe/kv";
import {
  linealidadConsecutiva,
  rendimientoUgyMas,
  repetibilidad,
} from "../pruebas/raysafe/rendimiento";
import {
  calcularExactitudTiempo,
  veredictoGrupos,
  type ResultadoExactitudGrupo,
} from "../pruebas/raysafe/tiempo";
import type { DisparoRaysafe, Veredicto } from "../pruebas/tipos";
import { CONFIG_PERI } from "./config-pruebas";
import type {
  PeriColimacion,
  PeriElementoProteccion,
  PeriInspeccionItem,
  PeriLevantamientoSetup,
  PeriMedicionRadiometrica,
  PeriProcesamiento,
  PeriRaysafeMedicion,
  PeriRaysafeSetup,
  PeriValoresBase,
} from "./db/types";

// ============================================================
//  Evaluación automática de conformidad — PERIAPICAL (3.A.1–3.A.9)
//
//  Cada evaluador es PURO y devuelve un `Veredicto`: "Conforme" /
//  "No_conforme" / "No_aplica", o `undefined` = pendiente (sin datos).
//  Los umbrales viven en `CONFIG_PERI`; los textos, en el catálogo.
// ============================================================

/** Datos que consumen los evaluadores (los carga `cargarTablasPeri`). */
export interface DatosEvalPeri {
  levantamientoSetup?: PeriLevantamientoSetup;
  mediciones: PeriMedicionRadiometrica[];
  inspeccion: PeriInspeccionItem[];
  elementos: PeriElementoProteccion[];
  raysafeSetup?: PeriRaysafeSetup;
  /** Disparos RaySafe con `dosis_medida_mgy` ya convertida a mGy. */
  raysafeMediciones: PeriRaysafeMedicion[];
  colimacion?: PeriColimacion;
  procesamiento?: PeriProcesamiento;
  valoresBase?: PeriValoresBase;
  /** `equipo.sistema_adquisicion`: determina la aplicabilidad de la 3.A.9. */
  sistema_adquisicion?: string;
  /** `equipo.parametros_consola` (#189): sin tiempo, la exactitud de la 3.A.4 no aplica (#190). */
  parametros_consola?: ParametroConsola[] | null;
}

// ─── 3.A.3 Colimación (supuesto 20) ───

function evaluar3A3(d: DatosEvalPeri): Veredicto {
  const dist = d.colimacion?.distancia_foco_piel_min_cm;
  const diam = d.colimacion?.diametro_campo_medido_cm;
  const { distanciaMinCm, diametroMaxCm } = CONFIG_PERI.colimacion;
  if (
    (dist != null && menor(dist, distanciaMinCm)) ||
    (diam != null && mayor(diam, diametroMaxCm))
  ) {
    return "No_conforme";
  }
  return dist != null && diam != null ? "Conforme" : undefined;
}

// ─── 3.A.4 / 3.A.5 / 3.A.6 (kinds RaySafe) ───

export function calcularTiempoPeri(d: DatosEvalPeri): ResultadoExactitudGrupo[] {
  return calcularExactitudTiempo(
    d.raysafeMediciones,
    CONFIG_PERI.tiempo,
    muestraParametro(d.parametros_consola, "tiempo")
  );
}

export function calcularKvPeri(d: DatosEvalPeri): ResultadoExactitudGrupo[] {
  return calcularExactitudKv(d.raysafeMediciones, CONFIG_PERI.kv);
}

export function calcularChrPeri(d: DatosEvalPeri): ResultadoChrGrupo[] {
  return calcularChr(d.raysafeMediciones, CONFIG_PERI.chr);
}

// ─── Bloques clínicos (3.A.7 y 3.A.8, supuestos 9 y 14) ───

type Disparo = DisparoRaysafe;

/** kVp clínico: el del bloque del molar superior (`CONFIG_PERI.rendimiento.bloqueKerma`). */
export function kvClinico(d: DatosEvalPeri): number | undefined {
  return principales(d.raysafeMediciones, null).find(
    (m) => m.grupo_numero === CONFIG_PERI.rendimiento.bloqueKerma && m.kv_nominal != null
  )?.kv_nominal;
}

const alKvClinico = (kv: number | undefined) => (m: Disparo) =>
  kv === undefined || m.kv_nominal === kv;

const IGUALES = (a: number, b: number) =>
  Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** mAs nominal de un disparo: `mas_nominal` o `mA × t` nominales. */
export function masNominal(m: Disparo): number | undefined {
  if (m.mas_nominal != null) return m.mas_nominal;
  return m.ma_nominal != null && m.tiempo_nominal_s != null
    ? m.ma_nominal * m.tiempo_nominal_s
    : undefined;
}

export type ResultadoKermaBasePeri = ResultadoBase & {
  /** Kerma medido (mGy) que quedaría como línea base si no hay una (supuesto 4). */
  candidatoBase?: number;
};

/** 3.A.7 — kerma medio del bloque 3 al kVp clínico contra `peri_valores_base`. */
export function calcularKermaBasePeri(d: DatosEvalPeri): ResultadoKermaBasePeri {
  const kv = kvClinico(d);
  const shots = principales(d.raysafeMediciones, new Set([CONFIG_PERI.rendimiento.bloqueKerma]))
    .filter(alKvClinico(kv))
    .filter((m) => m.dosis_medida_mgy != null);
  const medido = shots.length > 0 ? promedio(shots.map((m) => m.dosis_medida_mgy!)) : undefined;

  // Técnica actual vs. la de la base: un campo ausente en cualquiera de los dos
  // lados se trata como coincidente (pregunta abierta de diseño).
  const mas = shots.map(masNominal).filter((v): v is number => v != null);
  const actual = {
    kv,
    mas: mas.length > 0 ? promedio(mas) : undefined,
    distancia: d.raysafeSetup?.distancia_foco_sensor_cm,
  };
  const b = d.valoresBase;
  const masBase =
    b?.tecnica_mas ??
    (b?.tecnica_ma != null && b.tecnica_tiempo_s != null
      ? b.tecnica_ma * b.tecnica_tiempo_s
      : undefined);
  const coincide = (a: number | undefined, base: number | undefined) =>
    a == null || base == null || IGUALES(a, base);
  const tecnicaCoincide =
    coincide(actual.kv, b?.tecnica_kv) &&
    coincide(actual.mas, masBase) &&
    coincide(actual.distancia, b?.distancia_foco_sensor_cm);

  const r = evaluarContraBase(
    medido,
    b ? { valor: b.kerma_base_mgy, tecnicaCoincide } : undefined,
    CONFIG_PERI.kermaBase
  );
  return r.estado === "sin_base" ? { ...r, candidatoBase: medido } : r;
}

function evaluar3A7(d: DatosEvalPeri): Veredicto {
  const r = calcularKermaBasePeri(d);
  switch (r.estado) {
    case "sin_base":
      return "Conforme"; // primera visita: el medido pasa a ser la línea base (supuesto 4)
    case "evaluado":
      return r.conforme ? "Conforme" : "No_conforme";
    default:
      return undefined; // sin medición o técnica distinta: pendiente (supuesto 17)
  }
}

// ─── 3.A.8 Rendimiento, repetibilidad y linealidad ───

export interface BloqueRendimientoPeri {
  grupoNumero: number;
  kermaProm: number;
  cvPct: number;
  /** mAs = tiempo medio (medido, o nominal si falta) × mA. */
  cargaMas: number;
  rendimientoUgyMas: number;
}

export interface ResultadoRendimientoPeri {
  bloques: BloqueRendimientoPeri[];
  /** Peor CV entre bloques; `undefined` sin bloques. */
  cvMaxPct?: number;
  /** Linealidad máxima entre bloques consecutivos; `undefined` con menos de 2 bloques. */
  linealidadMaxPct?: number;
  /** `undefined` = pendiente (menos de 2 bloques). */
  conforme?: boolean;
}

/** Disparos que alimentan la 3.A.8 (y su Tabla 15): kVp clínico con kerma, mA, tiempo y bloque. */
export function disparosRendimientoPeri(d: DatosEvalPeri): Disparo[] {
  return principales(d.raysafeMediciones, null)
    .filter(alKvClinico(kvClinico(d)))
    .filter(
      (m) =>
        m.dosis_medida_mgy != null &&
        m.ma_nominal != null &&
        (m.tiempo_medido_s ?? m.tiempo_nominal_s) != null &&
        m.grupo_numero != null
    );
}

export function calcularRendimientoPeri(d: DatosEvalPeri): ResultadoRendimientoPeri {
  const cfg = CONFIG_PERI.rendimiento;
  const distancia = d.raysafeSetup?.distancia_foco_sensor_cm ?? 100;
  const shots = disparosRendimientoPeri(d);
  const bloques: BloqueRendimientoPeri[] = [];
  for (const {
    clave: [grupoNumero],
    disparos: ms,
  } of agrupar(shots, (m) => [m.grupo_numero!])) {
    const kermas = ms.map((m) => m.dosis_medida_mgy!);
    const cargaMas =
      promedio(ms.map((m) => (m.tiempo_medido_s ?? m.tiempo_nominal_s)!)) *
      promedio(ms.map((m) => m.ma_nominal!));
    if (!(cargaMas > 0)) continue;
    const { prom, cv } = repetibilidad(kermas)!;
    bloques.push({
      grupoNumero,
      kermaProm: prom,
      cvPct: cv,
      cargaMas,
      rendimientoUgyMas: rendimientoUgyMas(prom, cargaMas, distancia),
    });
  }
  if (bloques.length === 0) return { bloques };
  const cvMaxPct = Math.max(...bloques.map((b) => b.cvPct));
  if (bloques.length < 2) return { bloques, cvMaxPct };
  const linealidadMaxPct = linealidadConsecutiva(bloques.map((b) => b.rendimientoUgyMas)).maxPct;
  return {
    bloques,
    cvMaxPct,
    linealidadMaxPct,
    conforme:
      bloques.every((b) => mayorOIgual(b.rendimientoUgyMas, cfg.minUgyMas)) &&
      menorOIgual(cvMaxPct, cfg.maxCvPct) &&
      menorOIgual(linealidadMaxPct, cfg.maxLinPct),
  };
}

function evaluar3A8(d: DatosEvalPeri): Veredicto {
  const r = calcularRendimientoPeri(d);
  if (r.conforme === undefined) return undefined;
  return r.conforme ? "Conforme" : "No_conforme";
}

// ─── 3.A.9 Procesamiento de películas (supuestos 6, 18, 21) ───

function evaluar3A9(d: DatosEvalPeri): Veredicto {
  if (d.sistema_adquisicion && CONFIG_PERI.sistemasSinPelicula.includes(d.sistema_adquisicion)) {
    return "No_aplica";
  }
  switch (d.procesamiento?.resultado) {
    case "No_visible":
      return "Conforme";
    case "Visible":
      return "No_conforme";
    case "No_aplica":
      return "No_aplica";
    default:
      return undefined;
  }
}

// ─── Mapa de evaluadores ───

export const EVALUADORES_PERI: Record<string, (d: DatosEvalPeri) => Veredicto> = {
  "3.A.1": (d) => evaluarLevantamiento(d.mediciones),
  "3.A.2": (d) => evaluarInspeccion(d.inspeccion, d.elementos),
  "3.A.3": evaluar3A3,
  "3.A.4": (d) => veredictoGrupos(calcularTiempoPeri(d)),
  "3.A.5": (d) => veredictoGrupos(calcularKvPeri(d)),
  "3.A.6": (d) => veredictoChr(calcularChrPeri(d)),
  "3.A.7": evaluar3A7,
  "3.A.8": evaluar3A8,
  "3.A.9": evaluar3A9,
};

/** Concepto automático de una prueba; `undefined` = pendiente (o código sin criterio). */
export function evaluarConceptoPruebaPeri(codigo: string, d: DatosEvalPeri): Veredicto {
  return EVALUADORES_PERI[codigo]?.(d);
}

/** ¿La prueba tiene criterio automático? Las nueve de PERIAPICAL sí. */
export function tieneCriterioPeri(codigo: string): boolean {
  return codigo in EVALUADORES_PERI;
}

// ─── Carga (única función de PERIAPICAL que toca Dexie) ───

/** Excluye filas soft-deleted. Aplica a TODA lectura (#51). */
const vivo = (r: { deleted_at?: string | null }): boolean => !r.deleted_at;

/**
 * Carga las tablas compartidas (`conv_*`) y las `peri_*` de una visita. El
 * kerma de los disparos se convierte a mGy con la unidad del setup RaySafe.
 * Tablas vacías -> datos vacíos (pruebas pendientes), nunca error.
 */
export async function cargarTablasPeri(visitaId: string): Promise<DatosEvalPeri> {
  const [
    levantamientoSetup,
    mediciones,
    inspeccion,
    elementos,
    raysafeSetup,
    raysafeCrudas,
    colimacion,
    procesamiento,
    visita,
  ] = await Promise.all([
    db.conv_levantamiento_setup.where("visita_id").equals(visitaId).filter(vivo).first(),
    db.conv_mediciones.where("visita_id").equals(visitaId).filter(vivo).toArray(),
    db.conv_inspeccion_items.where("visita_id").equals(visitaId).filter(vivo).toArray(),
    db.conv_elementos_proteccion.where("visita_id").equals(visitaId).filter(vivo).toArray(),
    db.conv_raysafe_setup.where("visita_id").equals(visitaId).filter(vivo).first(),
    db.conv_raysafe_mediciones.where("visita_id").equals(visitaId).filter(vivo).toArray(),
    db.peri_colimacion.where("visita_id").equals(visitaId).filter(vivo).first(),
    db.peri_procesamiento.where("visita_id").equals(visitaId).filter(vivo).first(),
    db.visitas.get(visitaId),
  ]);
  const equipo = visita?.equipo_id ? await db.equipos.get(visita.equipo_id) : undefined;
  const valoresBase = visita?.equipo_id
    ? await db.peri_valores_base.where("equipo_id").equals(visita.equipo_id).filter(vivo).first()
    : undefined;

  const unidad = raysafeSetup?.unidad_kerma;
  const raysafeMediciones = raysafeCrudas.map((m) =>
    m.dosis_medida_mgy == null
      ? m
      : { ...m, dosis_medida_mgy: convertirKerma(m.dosis_medida_mgy, unidad) }
  );

  return {
    levantamientoSetup,
    mediciones,
    inspeccion,
    elementos,
    raysafeSetup,
    raysafeMediciones,
    colimacion,
    procesamiento,
    valoresBase,
    sistema_adquisicion: equipo?.sistema_adquisicion,
    parametros_consola: equipo?.parametros_consola ?? null,
  };
}
