import { describe, expect, it } from "vitest";
import type { DisparoRaysafe } from "../tipos";
import { agrupar, principales } from "./disparos";

const d = (p: Partial<DisparoRaysafe>): DisparoRaysafe => ({
  tipo_medicion: "principal",
  toma_numero: 1,
  ...p,
});

describe("principales", () => {
  const todos = [
    d({ grupo_numero: 1, toma_numero: 1 }),
    d({ grupo_numero: 2, toma_numero: 2 }),
    d({ grupo_numero: 6, toma_numero: 3 }),
    d({ grupo_numero: 1, toma_numero: 4, tipo_medicion: "rep" }),
    d({ toma_numero: 5 }),
  ];

  it("filtra por tipo principal y por el conjunto de grupos", () => {
    const r = principales(todos, new Set([1, 2]));
    expect(r.map((x) => x.toma_numero)).toEqual([1, 2]);
  });

  it("grupos null = todos los principales (incluso sin grupo)", () => {
    expect(principales(todos, null).map((x) => x.toma_numero)).toEqual([1, 2, 3, 5]);
  });

  it("un disparo sin grupo no entra cuando hay conjunto explícito", () => {
    expect(principales([d({ toma_numero: 9 })], new Set([1]))).toEqual([]);
    expect(principales([d({ toma_numero: 9, grupo_numero: 1 })], new Set([1]))).toHaveLength(1);
  });
});

describe("agrupar", () => {
  it("ordena las claves de forma lexicográfica y conserva el orden de inserción", () => {
    const a = d({ kv_nominal: 80, tiempo_nominal_s: 0.2, toma_numero: 1 });
    const b = d({ kv_nominal: 60, tiempo_nominal_s: 0.4, toma_numero: 2 });
    const c = d({ kv_nominal: 80, tiempo_nominal_s: 0.1, toma_numero: 3 });
    const e = d({ kv_nominal: 60, tiempo_nominal_s: 0.4, toma_numero: 4 });
    const r = agrupar([a, b, c, e], (x) => [x.kv_nominal!, x.tiempo_nominal_s!]);
    expect(r.map((g) => g.clave)).toEqual([
      [60, 0.4],
      [80, 0.1],
      [80, 0.2],
    ]);
    expect(r[0].disparos).toEqual([b, e]);
  });

  it("omite los disparos cuya clave es undefined", () => {
    const a = d({ kv_nominal: 70, toma_numero: 1 });
    const b = d({ toma_numero: 2 });
    const r = agrupar([a, b], (x) => (x.kv_nominal == null ? undefined : [x.kv_nominal]));
    expect(r).toEqual([{ clave: [70], disparos: [a] }]);
  });

  it("ordena claves de un solo valor numéricamente (no como texto)", () => {
    const r = agrupar(
      [d({ kv_nominal: 100 }), d({ kv_nominal: 9 }), d({ kv_nominal: 80 })],
      (x) => [x.kv_nominal!]
    );
    expect(r.map((g) => g.clave[0])).toEqual([9, 80, 100]);
  });

  it("claves de distinta longitud con el mismo prefijo: la más corta va primero", () => {
    const largo = d({ kv_nominal: 70, tiempo_nominal_s: 0.1 });
    const corto = d({ kv_nominal: 70 });
    const r = agrupar([largo, corto], (x) =>
      x.tiempo_nominal_s == null ? [x.kv_nominal!] : [x.kv_nominal!, x.tiempo_nominal_s]
    );
    expect(r.map((g) => g.clave)).toEqual([[70], [70, 0.1]]);
  });

  it("sin disparos -> sin grupos", () => {
    expect(agrupar([d({ kv_nominal: 1 })].slice(1), (x) => [x.kv_nominal!])).toEqual([]);
  });
});
