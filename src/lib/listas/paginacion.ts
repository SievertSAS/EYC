// ============================================================
//  Paginación en cliente de los listados. Los datos ya están completos
//  en Dexie: filtros, búsqueda y contadores operan sobre todas las filas
//  y esto solo recorta lo que se pinta.
// ============================================================

export const TAMANO_PAGINA = 25;
export const TAMANO_COLUMNA_KANBAN = 20;

export interface Pagina<T> {
  items: T[];
  /** Página efectiva (1-based), ya acotada a 1..totalPaginas. */
  pagina: number;
  /** Mínimo 1, aunque no haya elementos. */
  totalPaginas: number;
  /** Posición 1-based del primer elemento mostrado; 0 si no hay elementos. */
  desde: number;
  /** Posición 1-based del último elemento mostrado; 0 si no hay elementos. */
  hasta: number;
  total: number;
}

export function paginar<T>(items: T[], pagina: number, tamano = TAMANO_PAGINA): Pagina<T> {
  const total = items.length;
  const totalPaginas = Math.max(1, Math.ceil(total / tamano));
  const entera = Number.isNaN(pagina) ? 1 : Math.trunc(pagina);
  const efectiva = Math.min(Math.max(1, entera), totalPaginas);
  const inicio = (efectiva - 1) * tamano;
  const fin = Math.min(inicio + tamano, total);
  return {
    items: items.slice(inicio, fin),
    pagina: efectiva,
    totalPaginas,
    desde: total === 0 ? 0 : inicio + 1,
    hasta: fin,
    total,
  };
}

/** Página pedida en `?pagina=N`; cualquier valor que no sea un entero positivo es 1. */
export function parsePagina(params: URLSearchParams): number {
  const v = params.get("pagina");
  if (!v || !/^\d+$/.test(v)) return 1;
  const n = Number(v);
  return n >= 1 ? n : 1;
}
