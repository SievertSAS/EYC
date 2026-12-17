import { describe, expect, it } from "vitest";
import { linealidadConsecutiva, rendimientoUgyMas, repetibilidad } from "./rendimiento";

describe("rendimientoUgyMas", () => {
  it("(kerma / mAs) * (d/100)^2 * 1000 * factorKv", () => {
    expect(rendimientoUgyMas(2, 10, 100)).toBe(200);
    expect(rendimientoUgyMas(2, 10, 200)).toBe(800);
    expect(rendimientoUgyMas(2, 10, 100, 0.5)).toBe(100);
  });

  it("mismo orden de operaciones que la fórmula inline (bit a bit)", () => {
    const k = 1.234567;
    const mas = 3.3;
    const d = 87;
    const f = (80 / 81) ** 2;
    expect(rendimientoUgyMas(k, mas, d, f)).toBe((k / mas) * (d / 100) ** 2 * 1000 * f);
  });
});

describe("linealidadConsecutiva", () => {
  it("40 -> 37.5 da 3.23 %", () => {
    const r = linealidadConsecutiva([40, 37.5]);
    expect(r.porPaso[0]).toBeNull();
    expect(r.porPaso[1]).toBeCloseTo(3.23, 2);
    expect(r.maxPct).toBe(r.porPaso[1]);
  });

  it("40 -> 30 da 14.29 % y el máximo es el mayor de los pasos", () => {
    const r = linealidadConsecutiva([40, 30, 30.5]);
    expect(r.porPaso[1]).toBeCloseTo(14.29, 2);
    expect(r.porPaso[2]).toBeCloseTo(0.83, 2);
    expect(r.maxPct).toBe(r.porPaso[1]);
  });

  it("un solo valor o ninguno -> sin pasos, máximo 0", () => {
    expect(linealidadConsecutiva([])).toStrictEqual({ porPaso: [], maxPct: 0 });
    expect(linealidadConsecutiva([5])).toStrictEqual({ porPaso: [null], maxPct: 0 });
  });

  it("un rendimiento previo <= 0 deja el paso en null pero sigue como previo", () => {
    const r = linealidadConsecutiva([0, 10, 12]);
    expect(r.porPaso[1]).toBeNull();
    expect(r.porPaso[2]).toBeCloseTo((2 / 22) * 100, 10);
  });
});

describe("repetibilidad", () => {
  it("1.5/1.6/1.7 -> CV real 6.25 %, no la desviación 0.1", () => {
    const r = repetibilidad([1.5, 1.6, 1.7])!;
    expect(r.prom).toBeCloseTo(1.6, 12);
    expect(r.std).toBeCloseTo(0.1, 12);
    expect(r.cv).toBeCloseTo(6.25, 10);
  });

  it("muestra vacía -> pendiente (undefined)", () => {
    expect(repetibilidad([])).toBeUndefined();
  });

  it("una sola lectura -> desviación 0 y CV 0", () => {
    expect(repetibilidad([2])).toStrictEqual({ prom: 2, std: 0, cv: 0 });
  });
});
