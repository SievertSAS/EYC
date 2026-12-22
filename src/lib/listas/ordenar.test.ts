import { describe, expect, it } from "vitest";
import { collator } from "./comun";
import { ordenarFilas, type AccesoresOrden } from "./ordenar";

// ============================================================
//  #288 — Orden por columna de los listados
// ============================================================

interface Fila {
  id: string;
  nombre?: string | null;
  n?: number | null;
  fecha?: string | Date | null;
  par?: [string | null, string | null];
}

const accesores: AccesoresOrden<Fila, "nombre" | "n" | "fecha" | "par"> = {
  nombre: (f) => f.nombre,
  n: (f) => f.n,
  fecha: (f) => f.fecha,
  par: (f) => f.par,
};

const ids = (filas: Fila[]) => filas.map((f) => f.id);

describe("collator compartido", () => {
  it("es el mismo de comun.ts: sin distinguir mayúsculas ni tildes", () => {
    expect(collator.compare("clínica", "CLINICA")).toBe(0);
  });
});

describe("ordenarFilas", () => {
  it("sin columna devuelve el orden original (otra copia, sin mutar)", () => {
    const filas: Fila[] = [
      { id: "b", nombre: "B" },
      { id: "a", nombre: "A" },
    ];
    const r = ordenarFilas(filas, null, accesores);
    expect(ids(r)).toEqual(["b", "a"]);
    expect(r).not.toBe(filas);
  });

  it("texto sin distinguir mayúsculas ni tildes, en ambos sentidos", () => {
    const filas: Fila[] = [
      { id: "z", nombre: "Zona" },
      { id: "e", nombre: "Éxito" },
      { id: "a", nombre: "árbol" },
      { id: "c", nombre: "CLÍNICA" },
    ];
    expect(ids(ordenarFilas(filas, { columna: "nombre", sentido: "asc" }, accesores))).toEqual([
      "a",
      "c",
      "e",
      "z",
    ]);
    expect(ids(ordenarFilas(filas, { columna: "nombre", sentido: "desc" }, accesores))).toEqual([
      "z",
      "e",
      "c",
      "a",
    ]);
  });

  it("no muta el arreglo de entrada", () => {
    const filas: Fila[] = [
      { id: "b", nombre: "B" },
      { id: "a", nombre: "A" },
    ];
    ordenarFilas(filas, { columna: "nombre", sentido: "asc" }, accesores);
    expect(ids(filas)).toEqual(["b", "a"]);
  });

  it("números por valor, no como texto", () => {
    const filas: Fila[] = [
      { id: "10", n: 10 },
      { id: "9", n: 9 },
      { id: "100", n: 100 },
      { id: "0", n: 0 },
    ];
    expect(ids(ordenarFilas(filas, { columna: "n", sentido: "asc" }, accesores))).toEqual([
      "0",
      "9",
      "10",
      "100",
    ]);
    expect(ids(ordenarFilas(filas, { columna: "n", sentido: "desc" }, accesores))).toEqual([
      "100",
      "10",
      "9",
      "0",
    ]);
  });

  it("fechas ISO (texto) y Date por su valor", () => {
    const iso: Fila[] = [
      { id: "mar", fecha: "2026-03-10" },
      { id: "ene", fecha: "2026-01-05" },
      { id: "dic", fecha: "2025-12-31" },
    ];
    expect(ids(ordenarFilas(iso, { columna: "fecha", sentido: "asc" }, accesores))).toEqual([
      "dic",
      "ene",
      "mar",
    ]);
    const fechas: Fila[] = [
      { id: "b", fecha: new Date("2026-02-01") },
      { id: "a", fecha: new Date("2025-02-01") },
      { id: "c", fecha: new Date("2027-02-01") },
    ];
    expect(ids(ordenarFilas(fechas, { columna: "fecha", sentido: "desc" }, accesores))).toEqual([
      "c",
      "b",
      "a",
    ]);
  });

  it('vacíos (null, undefined, "", fecha inválida) siempre al final, en ambos sentidos', () => {
    const filas: Fila[] = [
      { id: "nulo", nombre: null },
      { id: "b", nombre: "Beta" },
      { id: "vacio", nombre: "" },
      { id: "indef" },
      { id: "a", nombre: "Alfa" },
      { id: "blanco", nombre: "   " },
    ];
    expect(ids(ordenarFilas(filas, { columna: "nombre", sentido: "asc" }, accesores))).toEqual([
      "a",
      "b",
      "nulo",
      "vacio",
      "indef",
      "blanco",
    ]);
    expect(ids(ordenarFilas(filas, { columna: "nombre", sentido: "desc" }, accesores))).toEqual([
      "b",
      "a",
      "nulo",
      "vacio",
      "indef",
      "blanco",
    ]);
    const num: Fila[] = [
      { id: "nan", n: Number.NaN },
      { id: "uno", n: 1 },
      { id: "nulo", n: null },
    ];
    expect(ids(ordenarFilas(num, { columna: "n", sentido: "desc" }, accesores))).toEqual([
      "uno",
      "nan",
      "nulo",
    ]);
    const fechas: Fila[] = [
      { id: "mal", fecha: new Date("x") },
      { id: "ok", fecha: new Date(0) },
    ];
    expect(ids(ordenarFilas(fechas, { columna: "fecha", sentido: "asc" }, accesores))).toEqual([
      "ok",
      "mal",
    ]);
  });

  it("estable: los empates conservan el orden original en ambos sentidos", () => {
    const filas: Fila[] = [
      { id: "1", nombre: "igual" },
      { id: "x", nombre: "Otro" },
      { id: "2", nombre: "ÍGUAL" },
      { id: "3", nombre: "Igual" },
    ];
    expect(ids(ordenarFilas(filas, { columna: "nombre", sentido: "asc" }, accesores))).toEqual([
      "1",
      "2",
      "3",
      "x",
    ]);
    expect(ids(ordenarFilas(filas, { columna: "nombre", sentido: "desc" }, accesores))).toEqual([
      "x",
      "1",
      "2",
      "3",
    ]);
  });

  it("valores compuestos: compara por partes y un componente vacío va al final", () => {
    const filas: Fila[] = [
      { id: "s2-i1", par: ["SOL-002", "INF-001"] },
      { id: "s1-sin", par: ["SOL-001", null] },
      { id: "s1-i2", par: ["SOL-001", "INF-002"] },
      { id: "nada", par: [null, null] },
      { id: "sin-s", par: [null, "INF-009"] },
    ];
    expect(ids(ordenarFilas(filas, { columna: "par", sentido: "asc" }, accesores))).toEqual([
      "s1-i2",
      "s1-sin",
      "s2-i1",
      "sin-s",
      "nada",
    ]);
    expect(ids(ordenarFilas(filas, { columna: "par", sentido: "desc" }, accesores))).toEqual([
      "s2-i1",
      "s1-i2",
      "s1-sin",
      "sin-s",
      "nada",
    ]);
  });

  it("una columna sin accesor deja el orden original", () => {
    const filas: Fila[] = [
      { id: "b", nombre: "B" },
      { id: "a", nombre: "A" },
    ];
    const r = ordenarFilas(filas, { columna: "otra" as "nombre", sentido: "asc" }, accesores);
    expect(ids(r)).toEqual(["b", "a"]);
  });
});
