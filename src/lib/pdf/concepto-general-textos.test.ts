import { describe, expect, it } from "vitest";
import { notasConceptoGeneral } from "./concepto-general-textos";

describe("notasConceptoGeneral (#267)", () => {
  it("FAVORABLE y NO FAVORABLE no llevan nota", () => {
    expect(notasConceptoGeneral("FAVORABLE", { sinDatos: 0, noEjecutadas: 0 })).toEqual([]);
    expect(notasConceptoGeneral("NO FAVORABLE", { sinDatos: 2, noEjecutadas: 1 })).toEqual([]);
  });

  it("PENDIENTE cuenta por separado (plural) y nunca dice 'Quedan 0'", () => {
    expect(notasConceptoGeneral("PENDIENTE", { sinDatos: 3, noEjecutadas: 2 })).toEqual([
      "Quedan 3 pruebas sin datos suficientes para emitir concepto. El concepto definitivo del equipo se emitirá al completarlas.",
      "Quedan 2 pruebas que no se pudieron ejecutar. El concepto definitivo del equipo se emitirá al realizarlas.",
    ]);
    expect(notasConceptoGeneral("PENDIENTE", { sinDatos: 1, noEjecutadas: 0 })).toEqual([
      "Queda 1 prueba sin datos suficientes para emitir concepto. El concepto definitivo del equipo se emitirá al completarla.",
    ]);
  });

  it("CONDICIONADO explica que queda condicionado a las no ejecutadas", () => {
    expect(notasConceptoGeneral("CONDICIONADO", { sinDatos: 0, noEjecutadas: 3 })).toEqual([
      "El concepto queda condicionado a la realización de las 3 pruebas que no se pudieron ejecutar durante la visita, identificadas como NO EJECUTADA en el resumen de resultados.",
    ]);
  });
});
