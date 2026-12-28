import { describe, it, expect } from "vitest";
import {
  capturaInstalacionYConsola,
  esPeriapicalPortatil,
  esTipoPeriapical,
  etiquetaTipoEquipo,
  normalizarTipoEquipo,
  tipoEquipoVisible,
} from "./types";

// #295: el periapical es un solo tipo con selector Fijo/Portátil. El valor
// `PERIAPICAL_PORTATIL` queda como alias legacy (filas viejas / dispositivos sin sincronizar).

describe("esPeriapicalPortatil — tabla de verdad", () => {
  it.each([
    [{ tipo_equipo: "PERIAPICAL_PORTATIL" }, true],
    [{ tipo_equipo: "PERIAPICAL_PORTATIL", tipo_instalacion: "fijo" }, true],
    [{ tipo_equipo: "PERIAPICAL_PORTATIL", tipo_instalacion: "portatil" }, true],
    [{ tipo_equipo: "PERIAPICAL", tipo_instalacion: "portatil" }, true],
    [{ tipo_equipo: "PERIAPICAL", tipo_instalacion: "fijo" }, false],
    [{ tipo_equipo: "PERIAPICAL" }, false],
    [{ tipo_equipo: "PERIAPICAL", tipo_instalacion: null }, false],
    [{ tipo_equipo: "CONVENCIONAL", tipo_instalacion: "portatil" }, false],
    [{ tipo_equipo: "RX_PORTATIL" }, false],
    [{}, false],
    [undefined, false],
  ] as const)("%j -> %s", (equipo, esperado) => {
    expect(esPeriapicalPortatil(equipo)).toBe(esperado);
  });
});

describe("esTipoPeriapical", () => {
  it("PERIAPICAL y el legacy PERIAPICAL_PORTATIL; ningún otro", () => {
    expect(esTipoPeriapical("PERIAPICAL")).toBe(true);
    expect(esTipoPeriapical("PERIAPICAL_PORTATIL")).toBe(true);
    expect(esTipoPeriapical("CONVENCIONAL")).toBe(false);
    expect(esTipoPeriapical(undefined)).toBe(false);
    expect(esTipoPeriapical("")).toBe(false);
  });
});

describe("capturaInstalacionYConsola", () => {
  it("CONVENCIONAL y PERIAPICAL capturan instalación y parámetros de consola", () => {
    expect(capturaInstalacionYConsola("CONVENCIONAL")).toBe(true);
    expect(capturaInstalacionYConsola("PERIAPICAL")).toBe(true);
  });
  it("otros tipos (y el legacy, que el formulario ya normalizó) no", () => {
    expect(capturaInstalacionYConsola("PANORAMICO")).toBe(false);
    expect(capturaInstalacionYConsola("PERIAPICAL_PORTATIL")).toBe(false);
    expect(capturaInstalacionYConsola("")).toBe(false);
    expect(capturaInstalacionYConsola(undefined)).toBe(false);
  });
});

describe("normalizarTipoEquipo", () => {
  it("el legacy PERIAPICAL_PORTATIL pasa a PERIAPICAL + portátil", () => {
    expect(
      normalizarTipoEquipo({ tipo_equipo: "PERIAPICAL_PORTATIL", tipo_instalacion: "fijo" })
    ).toEqual({ tipo_equipo: "PERIAPICAL", tipo_instalacion: "portatil" });
    expect(normalizarTipoEquipo({ tipo_equipo: "PERIAPICAL_PORTATIL" })).toEqual({
      tipo_equipo: "PERIAPICAL",
      tipo_instalacion: "portatil",
    });
  });
  it("los demás conservan tipo e instalación", () => {
    expect(normalizarTipoEquipo({ tipo_equipo: "PERIAPICAL" })).toEqual({
      tipo_equipo: "PERIAPICAL",
      tipo_instalacion: undefined,
    });
    expect(
      normalizarTipoEquipo({ tipo_equipo: "CONVENCIONAL", tipo_instalacion: "portatil" })
    ).toEqual({ tipo_equipo: "CONVENCIONAL", tipo_instalacion: "portatil" });
    expect(normalizarTipoEquipo(undefined)).toEqual({
      tipo_equipo: undefined,
      tipo_instalacion: undefined,
    });
  });
});

describe("tipoEquipoVisible — un solo grupo Periapical", () => {
  it("el legacy y el portátil nuevo se agrupan como PERIAPICAL", () => {
    expect(tipoEquipoVisible({ tipo_equipo: "PERIAPICAL_PORTATIL" })).toBe("PERIAPICAL");
    expect(tipoEquipoVisible({ tipo_equipo: "PERIAPICAL", tipo_instalacion: "portatil" })).toBe(
      "PERIAPICAL"
    );
    expect(tipoEquipoVisible({ tipo_equipo: "PERIAPICAL", tipo_instalacion: "fijo" })).toBe(
      "PERIAPICAL"
    );
  });
});

describe("etiquetaTipoEquipo — periapical", () => {
  it("portátil (nuevo o legacy) -> PERIAPICAL PORTÁTIL", () => {
    expect(etiquetaTipoEquipo({ tipo_equipo: "PERIAPICAL", tipo_instalacion: "portatil" })).toBe(
      "PERIAPICAL PORTÁTIL"
    );
    expect(etiquetaTipoEquipo({ tipo_equipo: "PERIAPICAL_PORTATIL" })).toBe("PERIAPICAL PORTÁTIL");
  });
  it("fijo o sin marca -> PERIAPICAL", () => {
    expect(etiquetaTipoEquipo({ tipo_equipo: "PERIAPICAL", tipo_instalacion: "fijo" })).toBe(
      "PERIAPICAL"
    );
    expect(etiquetaTipoEquipo({ tipo_equipo: "PERIAPICAL" })).toBe("PERIAPICAL");
  });
});
