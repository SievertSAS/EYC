import { describe, expect, it } from "vitest";
import { TAMANO_COLUMNA_KANBAN, TAMANO_PAGINA, paginar, parsePagina } from "./paginacion";

const numeros = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("constantes", () => {
  it("tamaños por defecto", () => {
    expect(TAMANO_PAGINA).toBe(25);
    expect(TAMANO_COLUMNA_KANBAN).toBe(20);
  });
});

describe("paginar", () => {
  it("primera página con el tamaño por defecto", () => {
    const r = paginar(numeros(60), 1);
    expect(r.items).toEqual(numeros(25));
    expect(r).toMatchObject({ pagina: 1, totalPaginas: 3, desde: 1, hasta: 25, total: 60 });
  });

  it("última página parcial", () => {
    const r = paginar(numeros(60), 3);
    expect(r.items).toEqual([51, 52, 53, 54, 55, 56, 57, 58, 59, 60]);
    expect(r).toMatchObject({ pagina: 3, totalPaginas: 3, desde: 51, hasta: 60 });
  });

  it("respeta un tamaño explícito", () => {
    const r = paginar(numeros(10), 2, 4);
    expect(r.items).toEqual([5, 6, 7, 8]);
    expect(r).toMatchObject({ pagina: 2, totalPaginas: 3, desde: 5, hasta: 8, total: 10 });
  });

  it("una página exacta", () => {
    const r = paginar(numeros(25), 1);
    expect(r).toMatchObject({ totalPaginas: 1, desde: 1, hasta: 25 });
  });

  it("lista vacía: una página, desde/hasta en 0", () => {
    const r = paginar([], 1);
    expect(r).toEqual({ items: [], pagina: 1, totalPaginas: 1, desde: 0, hasta: 0, total: 0 });
  });

  it("acota páginas fuera de rango", () => {
    expect(paginar(numeros(60), 9).pagina).toBe(3);
    expect(paginar(numeros(60), 9).items[0]).toBe(51);
    expect(paginar(numeros(60), 0).pagina).toBe(1);
    expect(paginar(numeros(60), -4).pagina).toBe(1);
    expect(paginar([], 5).pagina).toBe(1);
  });

  it("NaN, infinito o decimales caen en una página válida", () => {
    expect(paginar(numeros(60), Number.NaN).pagina).toBe(1);
    expect(paginar(numeros(60), Number.POSITIVE_INFINITY).pagina).toBe(3);
    expect(paginar(numeros(60), 2.7).pagina).toBe(2);
  });

  it("no muta el arreglo original", () => {
    const items = numeros(30);
    paginar(items, 2);
    expect(items).toHaveLength(30);
  });
});

describe("parsePagina", () => {
  it("lee un entero positivo", () => {
    expect(parsePagina(new URLSearchParams("pagina=3"))).toBe(3);
  });

  it.each(["", "pagina=", "pagina=0", "pagina=-2", "pagina=abc", "pagina=2.5", "pagina=3x"])(
    "valor inválido (%s) → 1",
    (qs) => {
      expect(parsePagina(new URLSearchParams(qs))).toBe(1);
    }
  );
});
