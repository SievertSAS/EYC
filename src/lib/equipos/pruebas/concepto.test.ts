import { describe, expect, it, vi } from "vitest";
import {
  conceptoEfectivo,
  conceptoGeneralDe,
  estadoPorGrupo,
  etiquetaConceptoGeneral,
} from "./concepto";
import type { SeccionConcepto, Veredicto } from "./tipos";

const sec = (p: Partial<SeccionConcepto> = {}): SeccionConcepto => ({
  incluida: true,
  prueba_codigo: "X",
  ...p,
});

describe("conceptoEfectivo", () => {
  it("!incluida -> No_aplica sin evaluar", () => {
    const evaluar = vi.fn(() => "Conforme" as Veredicto);
    expect(conceptoEfectivo(sec({ incluida: false }), evaluar)).toBe("No_aplica");
    expect(evaluar).not.toHaveBeenCalled();
  });

  it("override No_favorable_no_ejecutada gana al evaluador", () => {
    const evaluar = vi.fn(() => "Conforme" as Veredicto);
    expect(conceptoEfectivo(sec({ concepto: "No_favorable_no_ejecutada" }), evaluar)).toBe(
      "No_favorable_no_ejecutada"
    );
    expect(evaluar).not.toHaveBeenCalled();
  });

  it("override también gana sin evaluador; !incluida gana al override", () => {
    expect(conceptoEfectivo(sec({ concepto: "No_favorable_no_ejecutada" }), undefined)).toBe(
      "No_favorable_no_ejecutada"
    );
    expect(
      conceptoEfectivo(sec({ incluida: false, concepto: "No_favorable_no_ejecutada" }), undefined)
    ).toBe("No_aplica");
  });

  it("sin evaluador (datos no cargados) -> pendiente", () => {
    expect(conceptoEfectivo(sec(), undefined)).toBeUndefined();
  });

  it("delega al evaluador y propaga su veredicto (también undefined)", () => {
    expect(conceptoEfectivo(sec({ concepto: "Conforme" }), () => "No_conforme")).toBe(
      "No_conforme"
    );
    expect(conceptoEfectivo(sec(), () => undefined)).toBeUndefined();
  });
});

// #267: regla única del concepto general (todos los tipos de equipo).
describe("conceptoGeneralDe (concepto guardado)", () => {
  it.each<[string, Veredicto[], string]>([
    [
      "No conforme gana a no ejecutada",
      ["No_favorable_no_ejecutada", "No_conforme"],
      "NO_FAVORABLE",
    ],
    ["No conforme solo", ["Conforme", "No_conforme"], "NO_FAVORABLE"],
    ["no ejecutada sin No conformes", ["Conforme", "No_favorable_no_ejecutada"], "CONDICIONADO"],
    ["no ejecutada con No aplica", ["No_aplica", "No_favorable_no_ejecutada"], "CONDICIONADO"],
    ["todas Conformes o No aplica", ["Conforme", "No_aplica"], "FAVORABLE"],
    ["pendiente y No aplica no fallan", [undefined, "No_aplica", "Conforme"], "FAVORABLE"],
    ["vacío", [], "FAVORABLE"],
  ])("%s", (_, efectivos, esperado) => {
    expect(conceptoGeneralDe(efectivos)).toBe(esperado);
  });

  it("acepta cualquier Iterable", () => {
    expect(conceptoGeneralDe(new Set<Veredicto>(["No_conforme"]))).toBe("NO_FAVORABLE");
  });
});

describe("etiquetaConceptoGeneral (PDF)", () => {
  it.each<[string, Veredicto[], string]>([
    [
      "No conforme gana a todo",
      ["No_favorable_no_ejecutada", undefined, "No_conforme"],
      "NO FAVORABLE",
    ],
    ["pendiente real gana a no ejecutada", ["No_favorable_no_ejecutada", undefined], "PENDIENTE"],
    ["no ejecutada sin pendientes", ["Conforme", "No_favorable_no_ejecutada"], "CONDICIONADO"],
    ["todas Conformes o No aplica", ["Conforme", "No_aplica"], "FAVORABLE"],
  ])("%s", (_, efectivos, esperado) => {
    expect(etiquetaConceptoGeneral(efectivos)).toBe(esperado);
  });
});

describe("estadoPorGrupo", () => {
  const cat = [
    { codigo: "a", grupo: "g1" },
    { codigo: "b", grupo: "g1" },
    { codigo: "c", grupo: "g2" },
    { codigo: "d", grupo: "g2" },
  ];

  it("cuenta total y pendientes; omite no incluidas y sin criterio", () => {
    const veredictos: Record<string, Veredicto> = { a: "Conforme", b: undefined, c: undefined };
    const r = estadoPorGrupo(cat, {
      incluida: (c) => c !== "d",
      tieneCriterio: (c) => c !== "c",
      evaluar: (c) => veredictos[c],
    });
    // g1: a resuelta, b pendiente. g2: c sin criterio, d no incluida.
    expect(r).toEqual({ g1: { total: 2, pendientes: 1 }, g2: { total: 2, pendientes: 0 } });
  });

  it("catálogo vacío -> {}", () => {
    expect(
      estadoPorGrupo([], {
        incluida: () => true,
        tieneCriterio: () => true,
        evaluar: () => undefined,
      })
    ).toEqual({});
  });

  it("#267: una prueba no ejecutada está resuelta, aunque no tenga datos", () => {
    const evaluar = vi.fn((): Veredicto => undefined);
    const r = estadoPorGrupo(cat, {
      incluida: () => true,
      tieneCriterio: () => true,
      noEjecutada: (c) => c === "a" || c === "c",
      evaluar,
    });
    expect(r).toEqual({ g1: { total: 2, pendientes: 1 }, g2: { total: 2, pendientes: 1 } });
    expect(evaluar).not.toHaveBeenCalledWith("a");
  });

  it("no evalúa lo que no aplica", () => {
    const evaluar = vi.fn((): Veredicto => undefined);
    estadoPorGrupo(cat, { incluida: () => false, tieneCriterio: () => true, evaluar });
    expect(evaluar).not.toHaveBeenCalled();
  });
});
