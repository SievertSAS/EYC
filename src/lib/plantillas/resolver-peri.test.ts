import { describe, it, expect } from "vitest";
import { resolverPlantilla } from "./resolver";

describe("resolverPlantilla — tipos implementados sin registro (PR3)", () => {
  it("PERIAPICAL y PERIAPICAL_PORTATIL resuelven FT-LEC-6a sin estar registrados", () => {
    for (const tipo of ["PERIAPICAL", "PERIAPICAL_PORTATIL"] as const) {
      const p = resolverPlantilla(tipo);
      expect(p.codigo).toBe("FT-LEC-6a");
      expect(p.pruebas).toHaveLength(9);
    }
  });

  it("CONVENCIONAL no cambia de código", () => {
    expect(resolverPlantilla("CONVENCIONAL").codigo).toBe("FT-LEC-6c");
  });
});
