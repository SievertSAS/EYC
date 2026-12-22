import { describe, expect, it } from "vitest";
import {
  calcularWUsado,
  cargaTrabajoEstimada,
  conceptoPunto,
  dosisAnualMsv,
  evaluarLevantamiento,
  type ConfigLevantamiento,
} from "./levantamiento";

const CFG_4: ConfigLevantamiento = {
  limiteControlada: 5,
  limiteSupervisada: 0.5,
  wEstandar: 4,
  semanasDefecto: 50,
};

describe("cargaTrabajoEstimada", () => {
  it("nr * mAs / 60", () => {
    expect(cargaTrabajoEstimada(120, 20)).toBe((120 * 20) / 60);
    expect(cargaTrabajoEstimada(0, 50)).toBe(0);
  });
});

describe("calcularWUsado", () => {
  it("modo fijado gana; sin modo el mayor", () => {
    expect(calcularWUsado(10, 160, "estimada")).toBe(10);
    expect(calcularWUsado(10, 160, "tipica")).toBe(160);
    expect(calcularWUsado(10, 160, undefined)).toBe(160);
    expect(calcularWUsado(200, 160, undefined)).toBe(200);
  });

  it("el W estándar viene de la config del paquete (4 vs 160)", () => {
    expect(calcularWUsado(1, CFG_4.wEstandar, undefined)).toBe(4);
    expect(calcularWUsado(1, 160, undefined)).toBe(160);
  });
});

describe("dosisAnualMsv", () => {
  it("1.5 mSv/h, T=U=1, W=4, 50 sem, I=8 -> 0.625", () => {
    const d = dosisAnualMsv({
      tasaUsvH: 1500,
      t: 1,
      u: 1,
      w: 4,
      semanas: 50,
      corrienteMa: 8,
    });
    expect(d).toBeCloseTo(0.625, 12);
  });

  it("mismo orden de operaciones que la fórmula inline de 2.1 (bit a bit)", () => {
    const [usvH, t, u, w, semanas, i] = [1234.5, 0.5, 0.25, 160, 52, 7.5];
    const msvH = usvH / 1000;
    const inline = (msvH * (1 / 60) * t * u * w * semanas) / i;
    expect(dosisAnualMsv({ tasaUsvH: usvH, t, u, w, semanas, corrienteMa: i })).toBe(inline);
  });

  it("corriente <= 0 -> undefined (pendiente), nunca Infinity/NaN", () => {
    const base = { tasaUsvH: 100, t: 1, u: 1, w: 4, semanas: 50 };
    expect(dosisAnualMsv({ ...base, corrienteMa: 0 })).toBeUndefined();
    expect(dosisAnualMsv({ ...base, corrienteMa: -1 })).toBeUndefined();
  });
});

describe("conceptoPunto", () => {
  it("controlada: límite 5 inclusive", () => {
    expect(conceptoPunto(5, "controlada", CFG_4)).toBe("Conforme");
    expect(conceptoPunto(5.01, "controlada", CFG_4)).toBe("No_conforme");
  });

  it("supervisada: límite 0.5 inclusive", () => {
    expect(conceptoPunto(0.5, "supervisada", CFG_4)).toBe("Conforme");
    expect(conceptoPunto(0.51, "supervisada", CFG_4)).toBe("No_conforme");
  });

  it("0.625 mSv: supervisada NC, controlada Conforme", () => {
    expect(conceptoPunto(0.625, "supervisada", CFG_4)).toBe("No_conforme");
    expect(conceptoPunto(0.625, "controlada", CFG_4)).toBe("Conforme");
  });

  it("sin dosis o sin tipo de área -> undefined", () => {
    expect(conceptoPunto(undefined, "controlada", CFG_4)).toBeUndefined();
    expect(conceptoPunto(1, undefined, CFG_4)).toBeUndefined();
    expect(conceptoPunto(1, "otra", CFG_4)).toBeUndefined();
  });

  it("los límites son config (una línea)", () => {
    const cfg = { ...CFG_4, limiteSupervisada: 1 };
    expect(conceptoPunto(0.625, "supervisada", cfg)).toBe("Conforme");
  });
});

describe("evaluarLevantamiento", () => {
  it("sin puntos -> undefined", () => {
    expect(evaluarLevantamiento([])).toBeUndefined();
  });

  it("punto sin concepto -> Conforme (como 2.1)", () => {
    expect(evaluarLevantamiento([{}])).toBe("Conforme");
  });

  it("un No_conforme -> No_conforme", () => {
    expect(evaluarLevantamiento([{ concepto: "Conforme" }, { concepto: "No_conforme" }])).toBe(
      "No_conforme"
    );
    expect(evaluarLevantamiento([{ concepto: "Conforme" }])).toBe("Conforme");
  });
});

describe("conceptoPunto — límites inclusivos con coma flotante (#268)", () => {
  it("dosis exactamente en el límite con artefacto de coma flotante -> Conforme", () => {
    expect(conceptoPunto(5.000000000000001, "controlada", CFG_4)).toBe("Conforme");
    expect(conceptoPunto(0.5000000000000001, "supervisada", CFG_4)).toBe("Conforme");
  });

  it("excesos reales siguen No conforme", () => {
    expect(conceptoPunto(5.0000001, "controlada", CFG_4)).toBe("No_conforme");
    expect(conceptoPunto(0.5000001, "supervisada", CFG_4)).toBe("No_conforme");
  });
});
