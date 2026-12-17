import { describe, it, expect } from "vitest";
import { MODULOS_PERIAPICAL } from "./modulos";
import { GRUPOS_PERIAPICAL } from "./grupos";

describe("MODULOS_PERIAPICAL", () => {
  it("ids únicos", () => {
    const ids = MODULOS_PERIAPICAL.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("grupo-a/b/c y pre-informe (info es del núcleo y no se declara)", () => {
    expect(MODULOS_PERIAPICAL.map((m) => m.id)).toEqual([
      "grupo-a",
      "grupo-b",
      "grupo-c",
      "pre-informe",
    ]);
  });

  it("hay un módulo por cada grupo de pruebas", () => {
    for (const g of GRUPOS_PERIAPICAL) {
      expect(MODULOS_PERIAPICAL.some((m) => m.id === `grupo-${g.codigo}`)).toBe(true);
    }
  });

  it("pre-informe sigue la convención compartida: último, no requerido, ruta pre-informe", () => {
    const pre = MODULOS_PERIAPICAL.find((m) => m.id === "pre-informe")!;
    expect(pre.orden).toBe(99);
    expect(pre.requerido).toBe(false);
    expect(pre.ruta).toBe("pre-informe");
    expect(MODULOS_PERIAPICAL.at(-1)).toBe(pre);
  });

  it("orden ascendente y textos no vacíos", () => {
    const ordenes = MODULOS_PERIAPICAL.map((m) => m.orden);
    expect(ordenes).toEqual([...ordenes].sort((a, b) => a - b));
    for (const m of MODULOS_PERIAPICAL) {
      expect(m.nombre.length).toBeGreaterThan(0);
      expect(m.nombreCorto.length).toBeGreaterThan(0);
      expect(m.icon.length).toBeGreaterThan(0);
    }
  });
});
