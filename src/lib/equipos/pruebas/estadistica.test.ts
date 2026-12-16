import { describe, expect, it } from "vitest";
import { cvPct, desvNominal, desviacion, promedio, resumenMuestra } from "./estadistica";

describe("pruebas/estadistica", () => {
  it("muestra [0.21, 0.20, 0.22]: media 0.21, sd 0.01, CV 4.76 %", () => {
    const m = [0.21, 0.2, 0.22];
    expect(promedio(m)).toBeCloseTo(0.21, 10);
    expect(desviacion(m)).toBeCloseTo(0.01, 10);
    expect(cvPct(m)).toBeCloseTo(4.76, 2);
  });

  it("valores límite históricos se conservan (vacío, 1 dato, media 0)", () => {
    expect(promedio([])).toBe(0);
    expect(desviacion([5])).toBe(0);
    expect(cvPct([0, 0])).toBe(0);
  });

  it("desvNominal: |prom - nominal| / nominal × 100; nominal 0 o sin datos -> 0", () => {
    expect(desvNominal([98, 99, 100], 100)).toBeCloseTo(1, 10);
    expect(desvNominal([1], 0)).toBe(0);
    expect(desvNominal([], 5)).toBe(0);
  });

  it("resumenMuestra: vacío -> undefined (pendiente), nunca 0 ni error", () => {
    expect(resumenMuestra([])).toBeUndefined();
  });

  it("resumenMuestra agrupa media, sd y CV", () => {
    const r = resumenMuestra([0.21, 0.2, 0.22]);
    expect(r?.prom).toBeCloseTo(0.21, 10);
    expect(r?.std).toBeCloseTo(0.01, 10);
    expect(r?.cv).toBeCloseTo(4.76, 2);
    expect(resumenMuestra([2])).toEqual({ prom: 2, std: 0, cv: 0 });
  });
});
