import { describe, expect, it } from "vitest";
import * as evaluacion from "./evaluacion";
import {
  CHR_MIN,
  CONFIG_CONV,
  GRUPOS_LINEALIDAD_27,
  GRUPOS_TIEMPO_KV_CHR,
  chrMinimaParaKv,
} from "./config-pruebas";

describe("config-pruebas CONVENCIONAL", () => {
  it("conserva los valores previos al refactor", () => {
    expect(CHR_MIN).toStrictEqual({
      60: 1.8,
      70: 2.1,
      80: 2.3,
      90: 2.5,
      100: 2.7,
      110: 3.0,
      120: 3.2,
      130: 3.5,
    });
    expect([...GRUPOS_TIEMPO_KV_CHR]).toStrictEqual([1, 2, 6]);
    expect([...GRUPOS_LINEALIDAD_27]).toStrictEqual([2, 3, 4, 5]);
  });

  it("límites: 2.4 CV 10 %, 2.5 CV 5 %, exactitud 10 %, 2.7 rep 5 % / lin 10 %, W 160", () => {
    expect(CONFIG_CONV.tiempo).toStrictEqual({
      grupos: GRUPOS_TIEMPO_KV_CHR,
      porKvYTiempo: false,
      maxDesvPct: 10,
      maxCvPct: 10,
    });
    expect(CONFIG_CONV.kv).toStrictEqual({
      grupos: GRUPOS_TIEMPO_KV_CHR,
      porKvYTiempo: false,
      maxDesvPct: 10,
      maxCvPct: 5,
    });
    expect(CONFIG_CONV.chr.grupos).toBe(GRUPOS_TIEMPO_KV_CHR);
    expect(CONFIG_CONV.rendimiento).toStrictEqual({
      gruposRepetibilidad: new Set([3]),
      gruposLinealidad: GRUPOS_LINEALIDAD_27,
      maxCvPct: 5,
      maxLinPct: 10,
    });
    expect(CONFIG_CONV.levantamiento).toStrictEqual({
      limiteControlada: 5,
      limiteSupervisada: 0.5,
      wEstandar: 160,
      semanasDefecto: 50,
    });
  });

  it("chrMinimaParaKv toma el escalón inferior de CHR_MIN", () => {
    expect(chrMinimaParaKv(55)).toBeUndefined();
    expect(chrMinimaParaKv(60)).toBe(1.8);
    expect(chrMinimaParaKv(81)).toBe(2.3);
    expect(chrMinimaParaKv(999)).toBe(3.5);
    expect(CONFIG_CONV.chr.chrMinima).toBe(chrMinimaParaKv);
  });

  it("evaluacion.ts reexporta los mismos objetos (identidad)", () => {
    expect(evaluacion.CHR_MIN).toBe(CHR_MIN);
    expect(evaluacion.GRUPOS_TIEMPO_KV_CHR).toBe(GRUPOS_TIEMPO_KV_CHR);
    expect(evaluacion.GRUPOS_LINEALIDAD_27).toBe(GRUPOS_LINEALIDAD_27);
    expect(evaluacion.chrMinimaParaKv).toBe(chrMinimaParaKv);
  });
});
