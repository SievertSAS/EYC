import { describe, expect, it } from "vitest";
import { conceptoGeneralInforme } from "./generar-informe-periapical";

// Misma regla que el PDF del CONVENCIONAL (#267, `etiquetaConceptoGeneral`):
// "no ejecutada" no es un fallo de conformidad: deja el concepto CONDICIONADO.
describe("conceptoGeneralInforme (PDF periapical)", () => {
  it("cualquier No conforme da NO FAVORABLE", () => {
    expect(conceptoGeneralInforme(["Conforme", "No_conforme", undefined])).toBe("NO FAVORABLE");
  });

  it("#267: no ejecutada sin No conformes ni pendientes da CONDICIONADO", () => {
    expect(conceptoGeneralInforme(["Conforme", "No_favorable_no_ejecutada", "No_aplica"])).toBe(
      "CONDICIONADO"
    );
  });

  it("#267: una pendiente real gana a la no ejecutada (PENDIENTE)", () => {
    expect(conceptoGeneralInforme(["No_favorable_no_ejecutada", undefined])).toBe("PENDIENTE");
  });

  it("una prueba sin concepto da PENDIENTE", () => {
    expect(conceptoGeneralInforme(["Conforme", undefined])).toBe("PENDIENTE");
  });

  it("todas Conformes o No aplica da FAVORABLE", () => {
    expect(conceptoGeneralInforme(["Conforme", "No_aplica"])).toBe("FAVORABLE");
  });
});
