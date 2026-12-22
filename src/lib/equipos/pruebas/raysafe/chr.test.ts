import { describe, expect, it } from "vitest";
import type { DisparoRaysafe } from "../tipos";
import { calcularChr, escalonInferior, veredictoChr, type ConfigChr } from "./chr";

const CFG_ESCALON: ConfigChr = { grupos: null, chrMinima: (kv) => (kv <= 70 ? 1.5 : 2.1) };

const disparo = (kv: number | undefined, chr: number | undefined, grupo = 1): DisparoRaysafe => ({
  tipo_medicion: "principal",
  grupo_numero: grupo,
  toma_numero: 1,
  kv_nominal: kv,
  chr_medido_mmal: chr,
});

describe("calcularChr", () => {
  it("60 kV con 1.5 mmAl cumple el mínimo 1.5; con 1.4 no", () => {
    const [ok] = calcularChr([disparo(60, 1.5)], CFG_ESCALON);
    expect(ok).toStrictEqual({
      grupoNumero: 1,
      kvNominal: 60,
      chrProm: 1.5,
      chrMin: 1.5,
      conforme: true,
    });
    const [mal] = calcularChr([disparo(60, 1.4)], CFG_ESCALON);
    expect(mal.conforme).toBe(false);
  });

  it("75 kV con 2.0 mmAl no cumple 2.1; el escalón cambia entre 70 y 70.1", () => {
    expect(calcularChr([disparo(75, 2.0)], CFG_ESCALON)[0].conforme).toBe(false);
    expect(calcularChr([disparo(70, 1.5)], CFG_ESCALON)[0].chrMin).toBe(1.5);
    expect(calcularChr([disparo(70.1, 1.5)], CFG_ESCALON)[0].chrMin).toBe(2.1);
  });

  it("promedia los disparos de un mismo kV y ordena por kV", () => {
    const rs = calcularChr(
      [disparo(80, 2.2), disparo(60, 1.6), disparo(80, 2.4), disparo(60, 1.8)],
      CFG_ESCALON
    );
    expect(rs.map((r) => r.kvNominal)).toEqual([60, 80]);
    expect(rs[0].chrProm).toBeCloseTo(1.7, 12);
    expect(rs[1].chrProm).toBeCloseTo(2.3, 12);
  });

  it("descarta disparos sin kV o sin CHR y respeta el filtro de grupos", () => {
    expect(calcularChr([disparo(undefined, 1.5), disparo(60, undefined)], CFG_ESCALON)).toEqual([]);
    expect(calcularChr([disparo(60, 1.5, 3)], { ...CFG_ESCALON, grupos: new Set([1]) })).toEqual(
      []
    );
  });

  it("sin mínimo para el kV el grupo no es conforme y conserva chrMin undefined", () => {
    const [r] = calcularChr([disparo(55, 9)], { grupos: null, chrMinima: () => undefined });
    expect(r).toStrictEqual({
      grupoNumero: 1,
      kvNominal: 55,
      chrProm: 9,
      chrMin: undefined,
      conforme: false,
    });
  });
});

describe("veredictoChr", () => {
  it("ignora los grupos sin mínimo; todos sin mínimo -> pendiente", () => {
    const sinMin = { chrMin: undefined, conforme: false };
    expect(veredictoChr([sinMin])).toBeUndefined();
    expect(veredictoChr([])).toBeUndefined();
    expect(veredictoChr([sinMin, { chrMin: 1.5, conforme: true }])).toBe("Conforme");
    expect(veredictoChr([sinMin, { chrMin: 1.5, conforme: false }])).toBe("No_conforme");
  });
});

describe("escalonInferior", () => {
  const f = escalonInferior({ 60: 1.8, 70: 2.1, 80: 2.3 });

  it("toma el escalón más alto que no supera el kV", () => {
    expect(f(60)).toBe(1.8);
    expect(f(69.9)).toBe(1.8);
    expect(f(70)).toBe(2.1);
    expect(f(81)).toBe(2.3);
    expect(f(500)).toBe(2.3);
  });

  it("por debajo del escalón más bajo -> undefined", () => {
    expect(f(59.9)).toBeUndefined();
  });

  it("lee la tabla en cada llamada y no depende del orden de las claves", () => {
    const tabla: Record<number, number> = { 90: 3, 50: 1 };
    const g = escalonInferior(tabla);
    expect(g(60)).toBe(1);
    tabla[55] = 2;
    expect(g(60)).toBe(2);
  });
});

describe("calcularChr — mínimo inclusivo con coma flotante (#268)", () => {
  it("promedio exactamente 2.1 (calculado 2.0999999999999996) cumple el mínimo 2.1", () => {
    const [r] = calcularChr([disparo(75, 2.09), disparo(75, 2.11), disparo(75, 2.1)], CFG_ESCALON);
    expect(r.chrProm).toBe(2.0999999999999996);
    expect(r.conforme).toBe(true);
  });
});
