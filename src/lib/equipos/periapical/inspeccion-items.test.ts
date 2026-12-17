import { describe, it, expect } from "vitest";
import {
  ITEMS_INSPECCION_EQUIPO_PERI,
  ITEMS_CONDICIONES_OPERACION_PERI,
  CATALOGO_ELEMENTOS_PROTECCION_PERI,
} from "./inspeccion-items";

describe("inspeccion-items PERIAPICAL", () => {
  it("6 ítems de equipo y 12 condiciones de operación", () => {
    expect(ITEMS_INSPECCION_EQUIPO_PERI).toHaveLength(6);
    expect(ITEMS_CONDICIONES_OPERACION_PERI).toHaveLength(12);
  });

  it("descripciones no vacías y sin repetidos", () => {
    for (const lista of [
      ITEMS_INSPECCION_EQUIPO_PERI,
      ITEMS_CONDICIONES_OPERACION_PERI,
      CATALOGO_ELEMENTOS_PROTECCION_PERI,
    ]) {
      for (const t of lista) expect(t.trim().length).toBeGreaterThan(0);
      expect(new Set(lista).size).toBe(lista.length);
    }
  });

  it("el orden del equipo sigue la plantilla (item_numero estable)", () => {
    expect(ITEMS_INSPECCION_EQUIPO_PERI[0]).toMatch(
      /^Verificación visual de la conexión entre el tubo/
    );
    expect(ITEMS_INSPECCION_EQUIPO_PERI[2]).toMatch(/fugas de aceite/);
    expect(ITEMS_INSPECCION_EQUIPO_PERI[5]).toMatch(/^Medición de la longitud del cable/);
  });

  it("el orden de las condiciones sigue la plantilla (1 indicadores ... 12 equipos en sala)", () => {
    expect(ITEMS_CONDICIONES_OPERACION_PERI[0]).toMatch(/^Indicadores de parámetros técnicos/);
    expect(ITEMS_CONDICIONES_OPERACION_PERI[3]).toMatch(/indicación visible del tubo/);
    expect(ITEMS_CONDICIONES_OPERACION_PERI[11]).toBe(
      "Número de equipos en funcionamiento en la sala."
    );
  });

  it("el vocabulario de protección incluye 'Otro' al final", () => {
    expect(CATALOGO_ELEMENTOS_PROTECCION_PERI.at(-1)).toBe("Otro");
    expect(CATALOGO_ELEMENTOS_PROTECCION_PERI.length).toBeGreaterThan(1);
  });
});
