import { describe, expect, it } from "vitest";
import { conceptoGeneralInforme } from "./generar-informe-periapical";

// Misma regla que el PDF del CONVENCIONAL (#120, generar-pre-informe.ts):
// "no ejecutada" no es un fallo de conformidad, pero impide dar FAVORABLE.
describe("conceptoGeneralInforme (PDF periapical)", () => {
  it("cualquier No conforme da NO FAVORABLE", () => {
    expect(conceptoGeneralInforme(["Conforme", "No_conforme", undefined])).toBe("NO FAVORABLE");
  });

  it("no ejecutada sin No conformes da PENDIENTE, no NO FAVORABLE", () => {
    expect(conceptoGeneralInforme(["Conforme", "No_favorable_no_ejecutada", "No_aplica"])).toBe(
      "PENDIENTE"
    );
  });

  it("una prueba sin concepto da PENDIENTE", () => {
    expect(conceptoGeneralInforme(["Conforme", undefined])).toBe("PENDIENTE");
  });

  it("todas Conformes o No aplica da FAVORABLE", () => {
    expect(conceptoGeneralInforme(["Conforme", "No_aplica"])).toBe("FAVORABLE");
  });
});
