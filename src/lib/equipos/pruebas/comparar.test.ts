import { describe, it, expect } from "vitest";
import { iguales, mayor, mayorOIgual, menor, menorOIgual } from "./comparar";

describe("comparar — límites con tolerancia de coma flotante (#268)", () => {
  describe("menorOIgual", () => {
    it("acepta artefactos IEEE-754 justo por encima del límite", () => {
      expect(menorOIgual(5.000000000000004, 5)).toBe(true);
      expect(menorOIgual(10.000000000000009, 10)).toBe(true);
      expect(menorOIgual(Math.abs(1.1 - 1) * 100, 10)).toBe(true);
    });

    it("acepta el valor exacto y los menores", () => {
      expect(menorOIgual(5, 5)).toBe(true);
      expect(menorOIgual(4.99, 5)).toBe(true);
    });

    it("no redondea a los decimales mostrados: excesos reales siguen fallando", () => {
      expect(menorOIgual(5.01, 5)).toBe(false);
      expect(menorOIgual(5.04, 5)).toBe(false);
      expect(menorOIgual(5.0000001, 5)).toBe(false);
    });

    it("escala la tolerancia con la magnitud", () => {
      expect(menorOIgual(1e6 * (1 + 1e-12), 1e6)).toBe(true);
      expect(menorOIgual(1e6 + 0.01, 1e6)).toBe(false);
    });

    it("con límites pequeños usa una tolerancia absoluta mínima de 1e-9", () => {
      expect(menorOIgual(0.1 + 1e-17, 0.1)).toBe(true);
      expect(menorOIgual(0.10000001, 0.1)).toBe(false);
    });

    it("funciona con valores negativos", () => {
      expect(menorOIgual(-4.999999999999999, -5)).toBe(true);
      expect(menorOIgual(-4.99, -5)).toBe(false);
    });

    it("Infinity nunca cumple un límite finito", () => {
      expect(menorOIgual(Infinity, 20)).toBe(false);
    });
  });

  describe("mayorOIgual", () => {
    it("acepta artefactos justo por debajo del límite", () => {
      expect(mayorOIgual(2.3999999999999995, 2.4)).toBe(true);
      expect(mayorOIgual(24.999999999999996, 25)).toBe(true);
    });

    it("rechaza valores realmente menores", () => {
      expect(mayorOIgual(2.39, 2.4)).toBe(false);
      expect(mayorOIgual(24.9999999, 25)).toBe(false);
    });

    it("acepta el exacto y los mayores, también negativos", () => {
      expect(mayorOIgual(2.4, 2.4)).toBe(true);
      expect(mayorOIgual(-5.000000000000001, -5)).toBe(true);
      expect(mayorOIgual(-5.01, -5)).toBe(false);
    });
  });

  describe("menor (estricto)", () => {
    it("un valor en la frontera (o a un artefacto de ella) no es menor", () => {
      expect(menor(2, 2)).toBe(false);
      expect(menor(1.9999999999999998, 2)).toBe(false);
      expect(menor(0.009999999999999998, 0.01)).toBe(false);
    });

    it("un valor claramente menor sí lo es", () => {
      expect(menor(1.99, 2)).toBe(true);
      expect(menor(0.0099, 0.01)).toBe(true);
      expect(menor(-5.01, -5)).toBe(true);
    });
  });

  describe("mayor (estricto)", () => {
    it("un valor en la frontera (o a un artefacto de ella) no es mayor", () => {
      expect(mayor(6, 6)).toBe(false);
      expect(mayor(6.000000000000001, 6)).toBe(false);
    });

    it("un valor claramente mayor sí lo es", () => {
      expect(mayor(6.01, 6)).toBe(true);
      expect(mayor(-4.99, -5)).toBe(true);
    });
  });

  describe("iguales", () => {
    it("absorbe artefactos de coma flotante (0.1 × 3 = 0.30000000000000004)", () => {
      expect(iguales(0.1 * 3, 0.3)).toBe(true);
      expect(iguales(7 * 0.5, 3.5)).toBe(true);
      expect(iguales(1e6 * (1 + 1e-12), 1e6)).toBe(true);
    });

    it("diferencias reales no son iguales", () => {
      expect(iguales(3.5, 3.6)).toBe(false);
      expect(iguales(0.3, 0.30000001)).toBe(false);
      expect(iguales(-5, 5)).toBe(false);
    });

    it("mismo resultado que la fórmula duplicada que reemplaza, también con no finitos", () => {
      const viejo = (a: number, b: number) =>
        Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
      const casos: [number, number][] = [
        [Infinity, Infinity],
        [Infinity, 1],
        [NaN, NaN],
        [0, -0],
        [66, 66.00000000000001],
        [3.5, 3.5000001],
      ];
      for (const [a, b] of casos) expect(iguales(a, b), `${a} vs ${b}`).toBe(viejo(a, b));
    });
  });
});
