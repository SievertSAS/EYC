// ============================================================
//  #288 — Orden por columna de los listados (tablas del dashboard).
//  Se aplica a toda la lista filtrada ANTES de paginar. Texto con el
//  mismo collator de los filtros (sin mayúsculas ni tildes), números y
//  fechas por su valor, vacíos siempre al final y orden estable.
// ============================================================

import { collator } from "./comun";

export type SentidoOrden = "asc" | "desc";

export interface OrdenColumna<C extends string = string> {
  columna: C;
  sentido: SentidoOrden;
}

/**
 * Valor por el que se ordena una celda. Las fechas pueden ser `Date` o texto
 * ISO (`YYYY-MM-DD…`, de ancho fijo: el orden de texto coincide con el
 * cronológico). Un arreglo es un valor compuesto que se compara por partes
 * (p. ej. número de solicitud y luego número de informe).
 */
export type ValorSimple = string | number | Date | null | undefined;
export type ValorOrden = ValorSimple | readonly ValorSimple[];

export type AccesoresOrden<T, C extends string> = Record<C, (fila: T) => ValorOrden>;

type Normalizado = string | number | null;

function normalizarSimple(v: ValorSimple): Normalizado {
  if (v == null) return null;
  if (v instanceof Date) {
    const t = v.getTime();
    return Number.isNaN(t) ? null : t;
  }
  if (typeof v === "number") return Number.isNaN(v) ? null : v;
  const s = v.trim();
  return s === "" ? null : s;
}

/** Compara dos valores no vacíos del mismo tipo (ascendente). */
function compararPresentes(a: string | number, b: string | number): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return collator.compare(String(a), String(b));
}

/**
 * Compara dos listas de componentes: los vacíos van al final sea cual sea el
 * sentido; el sentido solo invierte la comparación entre valores presentes.
 */
function compararPartes(a: Normalizado[], b: Normalizado[], signo: 1 | -1): number {
  const largo = Math.max(a.length, b.length);
  for (let i = 0; i < largo; i++) {
    const x = a[i] ?? null;
    const y = b[i] ?? null;
    if (x === null && y === null) continue;
    if (x === null) return 1;
    if (y === null) return -1;
    const c = compararPresentes(x, y);
    if (c !== 0) return c * signo;
  }
  return 0;
}

function partes(v: ValorOrden): Normalizado[] {
  return Array.isArray(v)
    ? (v as readonly ValorSimple[]).map(normalizarSimple)
    : [normalizarSimple(v as ValorSimple)];
}

/**
 * Devuelve una copia de `filas` ordenada por la columna pedida. Sin orden (o
 * con una columna sin accesor) devuelve la copia en el orden original, que
 * es el orden por defecto de cada lista. Estable: los empates conservan el
 * orden de entrada en ambos sentidos.
 */
export function ordenarFilas<T, C extends string>(
  filas: readonly T[],
  orden: OrdenColumna<C> | null,
  accesores: AccesoresOrden<T, C>
): T[] {
  const acceder = orden ? accesores[orden.columna] : undefined;
  if (!orden || !acceder) return [...filas];
  const signo = orden.sentido === "desc" ? -1 : 1;
  return filas
    .map((fila, i) => {
      const p = partes(acceder(fila));
      return { fila, i, p, vacio: p.every((x) => x === null) };
    })
    .sort((a, b) => {
      if (a.vacio !== b.vacio) return a.vacio ? 1 : -1;
      return compararPartes(a.p, b.p, signo) || a.i - b.i;
    })
    .map(({ fila }) => fila);
}

/** Query params del orden en los listados que guardan sus filtros en la URL. */
export const PARAM_ORDEN = "orden";
export const PARAM_SENTIDO = "dir";

/**
 * Orden pedido en `?orden=col&dir=desc`. Una columna fuera de `columnas` es
 * "sin orden"; un sentido distinto de `desc` es ascendente (por defecto, no
 * se escribe).
 */
export function parseOrden<C extends string>(
  params: URLSearchParams,
  columnas: readonly C[]
): OrdenColumna<C> | null {
  const columna = params.get(PARAM_ORDEN);
  if (!columna || !(columnas as readonly string[]).includes(columna)) return null;
  return { columna: columna as C, sentido: params.get(PARAM_SENTIDO) === "desc" ? "desc" : "asc" };
}
