import { describe, expect, it } from "vitest";
import type { PeriMedicionRadiometrica } from "@/lib/equipos/periapical/db/types";
import { calcularCamposPunto } from "./calculo-punto";

const CTX = { w: 4, corrienteMa: 8, semanas: 50 };

function punto(extra: Partial<PeriMedicionRadiometrica> = {}): PeriMedicionRadiometrica {
  return {
    visita_id: "v1",
    punto_numero: 1,
    ubicacion_descripcion: "Puerta",
    factor_ocupacion_t: 1,
    factor_uso_u: 1,
    ...extra,
  };
}

describe("calcularCamposPunto (3.A.1 con CONFIG_PERI)", () => {
  it("msvH 1.5, T 1, U 1, W 4, I 8, 50 semanas -> 0.625 mSv/año (controlada: Conforme)", () => {
    const r = calcularCamposPunto(punto({ tasa_dosis_usv_h: 1500, tipo_area: "controlada" }), CTX);
    expect(r.dosis_anual_msv).toBeCloseTo(0.625, 10);
    expect(r.concepto).toBe("Conforme");
    expect(r.tasa_dosis_msv_h).toBeCloseTo(1.5, 10);
    expect(r.carga_trabajo_w).toBe(4);
    expect(r.corriente_prueba_i).toBe(8);
    expect(r.factor_uso_u).toBe(1);
  });

  it("supervisada usa el límite 0.5: la misma dosis 0.625 es No_conforme", () => {
    const r = calcularCamposPunto(punto({ tasa_dosis_usv_h: 1500, tipo_area: "supervisada" }), CTX);
    expect(r.dosis_anual_msv).toBeCloseTo(0.625, 10);
    expect(r.concepto).toBe("No_conforme");
  });

  it("controlada usa el límite 5: 15000 µSv/h -> 6.25 No_conforme", () => {
    const r = calcularCamposPunto(punto({ tasa_dosis_usv_h: 15000, tipo_area: "controlada" }), CTX);
    expect(r.dosis_anual_msv).toBeCloseTo(6.25, 10);
    expect(r.concepto).toBe("No_conforme");
  });

  it("T 0.5 reduce la dosis a la mitad", () => {
    const r = calcularCamposPunto(
      punto({ tasa_dosis_usv_h: 1500, tipo_area: "controlada", factor_ocupacion_t: 0.5 }),
      CTX
    );
    expect(r.dosis_anual_msv).toBeCloseTo(0.3125, 10);
  });

  it("T o U ausentes se resuelven a 1 y U se persiste", () => {
    const r = calcularCamposPunto(
      punto({
        tasa_dosis_usv_h: 1500,
        tipo_area: "controlada",
        factor_ocupacion_t: undefined,
        factor_uso_u: undefined,
      }),
      CTX
    );
    expect(r.dosis_anual_msv).toBeCloseTo(0.625, 10);
    expect(r.factor_uso_u).toBe(1);
  });

  it("sin corriente (I <= 0): sin dosis ni concepto", () => {
    const r = calcularCamposPunto(punto({ tasa_dosis_usv_h: 1500, tipo_area: "controlada" }), {
      ...CTX,
      corrienteMa: 0,
    });
    expect(r.dosis_anual_msv).toBeUndefined();
    expect(r.concepto).toBeUndefined();
  });

  it("sin lectura: sin dosis ni concepto aunque haya tipo de área", () => {
    const r = calcularCamposPunto(punto({ tipo_area: "controlada" }), CTX);
    expect(r.dosis_anual_msv).toBeUndefined();
    expect(r.concepto).toBeUndefined();
  });

  it("sin tipo de área: dosis calculada, concepto pendiente", () => {
    const r = calcularCamposPunto(punto({ tasa_dosis_usv_h: 1500 }), CTX);
    expect(r.dosis_anual_msv).toBeCloseTo(0.625, 10);
    expect(r.concepto).toBeUndefined();
  });
});
