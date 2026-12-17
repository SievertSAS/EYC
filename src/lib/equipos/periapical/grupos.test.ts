import { describe, it, expect } from "vitest";
import { GRUPOS_PERIAPICAL } from "./grupos";
import { CATALOGO_SECCIONES_PERI } from "./informe-secciones";

const CODIGOS = Array.from({ length: 9 }, (_, i) => `3.A.${i + 1}`);

describe("GRUPOS_PERIAPICAL", () => {
  it("3 grupos a-c en orden", () => {
    expect(GRUPOS_PERIAPICAL.map((g) => g.codigo)).toEqual(["a", "b", "c"]);
    expect(GRUPOS_PERIAPICAL.map((g) => g.orden)).toEqual([1, 2, 3]);
  });

  it("cada prueba 3.A.1-3.A.9 aparece exactamente una vez", () => {
    const codigos = GRUPOS_PERIAPICAL.flatMap((g) => g.pruebas.map((p) => p.codigo));
    expect(codigos).toHaveLength(9);
    expect(new Set(codigos).size).toBe(9);
    expect([...codigos].sort()).toEqual(CODIGOS);
  });

  it("ningún grupo está vacío", () => {
    for (const g of GRUPOS_PERIAPICAL) expect(g.pruebas.length).toBeGreaterThan(0);
  });

  it("composición: A = 3.A.1-2, B = 3.A.4-8, C = 3.A.3 y 3.A.9", () => {
    const por = Object.fromEntries(
      GRUPOS_PERIAPICAL.map((g) => [g.codigo, g.pruebas.map((p) => p.codigo)])
    );
    expect(por.a).toEqual(["3.A.1", "3.A.2"]);
    expect(por.b).toEqual(["3.A.4", "3.A.5", "3.A.6", "3.A.7", "3.A.8"]);
    expect(por.c).toEqual(["3.A.3", "3.A.9"]);
  });

  it("coincide con el catálogo: nombre, numero_tecdoc y grupo", () => {
    for (const g of GRUPOS_PERIAPICAL) {
      for (const p of g.pruebas) {
        const s = CATALOGO_SECCIONES_PERI.find((x) => x.codigo === p.codigo);
        expect(s, p.codigo).toBeDefined();
        expect(s!.grupo.toLowerCase(), p.codigo).toBe(g.codigo);
        expect(p.nombre, p.codigo).toBe(s!.nombre);
        expect(p.numero_tecdoc).toBe(p.codigo);
      }
    }
  });

  it("orden_global único 1-9 y orden_en_grupo consecutivo", () => {
    const globales = GRUPOS_PERIAPICAL.flatMap((g) => g.pruebas.map((p) => p.orden_global)).sort(
      (a, b) => a - b
    );
    expect(globales).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (const g of GRUPOS_PERIAPICAL) {
      expect(g.pruebas.map((p) => p.orden_en_grupo)).toEqual(g.pruebas.map((_, i) => i + 1));
    }
  });
});
