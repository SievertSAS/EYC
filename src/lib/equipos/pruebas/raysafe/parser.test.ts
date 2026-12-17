import { describe, expect, it } from "vitest";
import { filasDesdeMatriz, parseRaysafeTsv, toNum } from "./parser";

// Mismos casos que convencional/raysafe-parser.test.ts, pero sobre el núcleo
// puro (sin xlsx): `filasDesdeMatriz` recibe la matriz ya leída de la hoja.

const VACIA = { kv: null, dosis_mgy: null, tiempo_s: null, chr_mmal: null };

describe("toNum", () => {
  it("normaliza coma decimal, vacíos y no numéricos", () => {
    expect(toNum("70,25")).toBe(70.25);
    expect(toNum(3)).toBe(3);
    expect(toNum("")).toBeNull();
    expect(toNum(null)).toBeNull();
    expect(toNum(undefined)).toBeNull();
    expect(toNum("N/A")).toBeNull();
  });
});

describe("parseRaysafeTsv", () => {
  it("parsea una fila completa y descarta cabeceras/ceros/negativos", () => {
    const fila = ["1", "", "", "", "80.5", "", "1.23", "", "0.100", "", "2.35", "", "45.6"];
    const tsv = ["No\tkV", "", fila.join("\t"), `0\t\t\t\t80`, `-1\t\t\t\t80`].join("\r\n");
    expect(parseRaysafeTsv(tsv)).toEqual([
      {
        numero: 1,
        kv: 80.5,
        dosis_mgy: 1.23,
        tiempo_s: 0.1,
        chr_mmal: 2.35,
        rendimiento_mgy_min: 45.6,
      },
    ]);
  });

  it("layout inesperado → fila con todo null, sin error", () => {
    expect(parseRaysafeTsv("5\tx\ty")[0]).toEqual({
      numero: 5,
      ...VACIA,
      rendimiento_mgy_min: null,
    });
    expect(parseRaysafeTsv("")).toEqual([]);
  });
});

describe("filasDesdeMatriz", () => {
  it("sin cabecera 'Grupo': offset 0 (xlsx nativo RaySafe)", () => {
    const filas = filasDesdeMatriz([[1, "", "", "", 75, "", 2.0]]);
    expect(filas).toEqual([
      {
        numero: 1,
        kv: 75,
        dosis_mgy: 2,
        tiempo_s: null,
        chr_mmal: null,
        rendimiento_mgy_min: null,
      },
    ]);
  });

  it("plantilla Sievert: 'Grupo' en col A de la fila 0 → offset 6", () => {
    const header = Array(19).fill("");
    header[0] = "Grupo";
    const dato = Array(19).fill("");
    dato[6] = 1;
    dato[10] = 80;
    dato[12] = 1.5;
    dato[14] = "0,1";
    dato[16] = 2.3;
    dato[18] = 45;
    expect(filasDesdeMatriz([header, dato])).toEqual([
      { numero: 1, kv: 80, dosis_mgy: 1.5, tiempo_s: 0.1, chr_mmal: 2.3, rendimiento_mgy_min: 45 },
    ]);
  });

  it("plantilla Sievert: 'Grupo' detectado también en la fila 1", () => {
    const dato = Array(13).fill("");
    dato[6] = 2;
    dato[10] = 90;
    const filas = filasDesdeMatriz([["Titulo"], ["Grupo"], dato]);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ numero: 2, kv: 90 });
  });

  it("descarta filas con número no entero positivo y matriz vacía", () => {
    expect(filasDesdeMatriz([["x"], [0], [-3], [""]])).toEqual([]);
    expect(filasDesdeMatriz([])).toEqual([]);
  });
});
