import { describe, it, expect } from "vitest";
import { MANUAL_PERIAPICAL, getManualPruebaPeri, getManualGrupoPeri } from "./manual";
import { CATALOGO_SECCIONES_PERI } from "./informe-secciones";

describe("MANUAL_PERIAPICAL", () => {
  it("una entrada por cada código 3.A.1-3.A.9, en orden del catálogo", () => {
    expect(MANUAL_PERIAPICAL.map((m) => m.codigo)).toEqual(
      CATALOGO_SECCIONES_PERI.map((s) => s.codigo)
    );
  });

  it("cada entrada hereda nombre, grupo, objetivo y criterio del catálogo", () => {
    for (const m of MANUAL_PERIAPICAL) {
      const s = CATALOGO_SECCIONES_PERI.find((x) => x.codigo === m.codigo)!;
      expect(m.nombre).toBe(s.nombre);
      expect(m.grupo).toBe(s.grupo);
      expect(m.objetivo).toBe(s.objetivo);
      expect(m.criterios).toEqual([{ descripcion: "Criterio de aceptación", limite: s.criterio }]);
    }
  });

  it("instrumentación y pasos no vacíos; los pasos reconstruyen la metodología", () => {
    for (const m of MANUAL_PERIAPICAL) {
      const s = CATALOGO_SECCIONES_PERI.find((x) => x.codigo === m.codigo)!;
      expect(m.instrumentacion).toEqual([s.instrumentacion]);
      expect(m.pasos.length, m.codigo).toBeGreaterThan(0);
      expect(m.pasos.join(" ").replace(/\s+/g, " "), m.codigo).toBe(
        s.metodologia.replace(/\s+/g, " ")
      );
    }
  });

  it("tips y alertas existen (lean: vacíos, sin datos inventados)", () => {
    for (const m of MANUAL_PERIAPICAL) {
      expect(m.tips).toEqual([]);
      expect(m.alertas).toEqual([]);
    }
  });

  it("getManualPruebaPeri / getManualGrupoPeri", () => {
    expect(getManualPruebaPeri("3.A.4")?.codigo).toBe("3.A.4");
    expect(getManualPruebaPeri("2.1")).toBeUndefined();
    expect(getManualGrupoPeri("B").map((m) => m.codigo)).toEqual([
      "3.A.4",
      "3.A.5",
      "3.A.6",
      "3.A.7",
      "3.A.8",
    ]);
    expect(getManualGrupoPeri("C").map((m) => m.codigo)).toEqual(["3.A.3", "3.A.9"]);
  });
});
