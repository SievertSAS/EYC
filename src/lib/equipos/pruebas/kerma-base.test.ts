import { describe, it, expect } from "vitest";
import { evaluarContraBase } from "./kerma-base";

const CFG = { toleranciaPct: 20 };
const base = (valor: number | undefined, tecnicaCoincide = true) => ({ valor, tecnicaCoincide });

describe("kerma-base — evaluarContraBase", () => {
  it("1.1 vs base 1.0 -> 10 % y Conforme", () => {
    const r = evaluarContraBase(1.1, base(1.0), CFG);
    expect(r.estado).toBe("evaluado");
    if (r.estado !== "evaluado") return;
    expect(r.difPct).toBeCloseTo(10, 10);
    expect(r.conforme).toBe(true);
  });

  it("1.1 vs base 0.9 -> 22.2 % y No conforme", () => {
    const r = evaluarContraBase(1.1, base(0.9), CFG);
    expect(r.estado).toBe("evaluado");
    if (r.estado !== "evaluado") return;
    expect(r.difPct).toBeCloseTo(22.222222, 5);
    expect(r.conforme).toBe(false);
  });

  it("1.2 vs base 1.0 -> frontera de 20 % inclusiva (Conforme)", () => {
    const r = evaluarContraBase(1.2, base(1.0), CFG);
    expect(r).toMatchObject({ estado: "evaluado", conforme: true });
  });

  it("por debajo de la base también se mide en valor absoluto (0.8 vs 1.0 Conforme, 0.79 No conforme)", () => {
    expect(evaluarContraBase(0.8, base(1.0), CFG)).toMatchObject({ conforme: true });
    expect(evaluarContraBase(0.79, base(1.0), CFG)).toMatchObject({ conforme: false });
  });

  it("la tolerancia viene de la config", () => {
    expect(evaluarContraBase(1.1, base(1.0), { toleranciaPct: 5 })).toMatchObject({
      conforme: false,
    });
  });

  it("sin base -> sin_base (no falla)", () => {
    expect(evaluarContraBase(1.1, undefined, CFG)).toStrictEqual({ estado: "sin_base" });
    expect(evaluarContraBase(1.1, base(undefined), CFG)).toStrictEqual({ estado: "sin_base" });
  });

  it("base no positiva no permite dividir -> sin_base", () => {
    expect(evaluarContraBase(1.1, base(0), CFG)).toStrictEqual({ estado: "sin_base" });
  });

  it("técnica distinta -> tecnica_distinta, sin normalizar", () => {
    expect(evaluarContraBase(1.1, base(1.0, false), CFG)).toStrictEqual({
      estado: "tecnica_distinta",
    });
  });

  it("sin medición -> sin_medicion, incluso con base distinta o ausente", () => {
    expect(evaluarContraBase(undefined, base(1.0), CFG)).toStrictEqual({
      estado: "sin_medicion",
    });
    expect(evaluarContraBase(undefined, undefined, CFG)).toStrictEqual({
      estado: "sin_medicion",
    });
    expect(evaluarContraBase(undefined, base(1.0, false), CFG)).toStrictEqual({
      estado: "sin_medicion",
    });
  });
});

describe("kerma-base — tolerancia inclusiva con coma flotante (#268)", () => {
  it("diferencia exactamente 20 % (calculada 20.000000000000004) -> Conforme", () => {
    const r = evaluarContraBase(1.8, base(1.5), CFG);
    expect(r.estado).toBe("evaluado");
    if (r.estado !== "evaluado") return;
    expect(r.difPct).toBe(20.000000000000004);
    expect(r.conforme).toBe(true);
  });

  it("20.01 % sigue No conforme", () => {
    const r = evaluarContraBase(1.20010005, base(1), CFG);
    if (r.estado !== "evaluado") throw new Error("esperaba evaluado");
    expect(r.conforme).toBe(false);
  });
});
