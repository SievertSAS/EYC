// ============================================================
//  Configuración de las pruebas de PERIAPICAL (FT-LEC-6a)
//  Valores numéricos que parametrizan los kinds compartidos de `pruebas/`.
//  Cada línea cita el supuesto de `openspec/changes/periapical-catalogo/supuestos.md`.
//  Los umbrales viven aquí, no en los evaluadores. Cambiar uno es editar una línea.
// ============================================================

import type { ConfigLevantamiento } from "../pruebas/levantamiento";

/** Exactitud + repetibilidad de un grupo de disparos (kinds `tiempo` y `kv`, PR2). */
export interface ConfigExactitudPeri {
  /** Grupos de disparos RaySafe a evaluar; `null` = todos. */
  grupos: ReadonlySet<number> | null;
  /** Agrupa por (kV nominal, tiempo nominal) en vez de solo por valor nominal. */
  porKvYTiempo: boolean;
  maxDesvPct: number;
  maxCvPct: number;
}

export interface ConfigChrPeri {
  grupos: ReadonlySet<number> | null;
  /** CHR mínima (mmAl) para una tensión nominal. */
  chrMinima(kv: number): number | undefined;
}

export interface ConfigRendimientoPeri {
  /** Rendimiento mínimo a 1 m (µGy/mAs). */
  minUgyMas: number;
  maxCvPct: number;
  maxLinPct: number;
  /** Disparos esperados por bloque de kerma. */
  bloqueKerma: number;
}

export interface ConfigPeri {
  levantamiento: ConfigLevantamiento;
  tiempo: ConfigExactitudPeri;
  kv: ConfigExactitudPeri;
  chr: ConfigChrPeri;
  rendimiento: ConfigRendimientoPeri;
  kermaBase: { toleranciaPct: number };
  colimacion: { distanciaMinCm: number; diametroMaxCm: number };
  /** Sistemas de adquisición sin película: la 3.A.9 es No aplica. */
  sistemasSinPelicula: readonly string[];
}

export const CONFIG_PERI: ConfigPeri = {
  levantamiento: {
    limiteControlada: 5, // supuesto 1: controlada <= 5 mSv/año
    limiteSupervisada: 0.5, // supuesto 1: supervisada <= 0,5 mSv/año
    wEstandar: 4, // spec 3.A.1: W estándar 4 mA·min/semana
    semanasDefecto: 50, // supuesto 1: semanas laborales editables, 50 por defecto
  },
  tiempo: {
    grupos: null,
    porKvYTiempo: true, // supuesto 13: grupos por (kV nominal, tiempo nominal)
    maxDesvPct: 10, // supuesto 2: exactitud <= 10 %
    maxCvPct: 5, // supuesto 2b: CV <= 5 % (CONVENCIONAL usa 10)
  },
  kv: {
    grupos: null,
    porKvYTiempo: true,
    maxDesvPct: 10, // supuesto 2: exactitud <= 10 %
    maxCvPct: 5, // supuesto 22: CV <= 5 % (CE_NIT K672)
  },
  chr: {
    grupos: null,
    // supuesto 3: <= 70 kVp -> 1,5 mmAl; > 70 kVp -> 2,1 mmAl
    chrMinima: (kv) => (kv <= 70 ? 1.5 : 2.1),
  },
  rendimiento: {
    minUgyMas: 25, // supuesto 5: rendimiento >= 25 µGy/mAs a 1 m
    maxCvPct: 10, // supuesto 5: repetibilidad (CV real) <= 10 %
    maxLinPct: 10, // supuesto 5/16: linealidad <= 10 %
    bloqueKerma: 3, // CE_NIT Tabla 15: tres disparos por bloque
  },
  kermaBase: { toleranciaPct: 20 }, // supuesto 4: ± 20 % contra la línea base
  colimacion: { distanciaMinCm: 20, diametroMaxCm: 6 }, // supuesto 20 / spec 3.A.3
  sistemasSinPelicula: ["Digital", "Digitalizado"], // supuestos 6 y 18
};

/** `PERIAPICAL_PORTATIL` usa la misma configuración (supuesto 19). */
export const CONFIG_PERI_PORTATIL = CONFIG_PERI;
