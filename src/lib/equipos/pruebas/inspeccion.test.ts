import { describe, expect, it } from "vitest";
import { evaluarInspeccion } from "./inspeccion";

describe("evaluarInspeccion", () => {
  it("sin iniciar (sin conceptos ni elementos) -> undefined", () => {
    expect(evaluarInspeccion([], [])).toBeUndefined();
    expect(evaluarInspeccion([{}, {}], [])).toBeUndefined();
  });

  it("parcialmente respondida sin NC -> Conforme", () => {
    expect(evaluarInspeccion([{ concepto: "Conforme" }, {}, {}], [])).toBe("Conforme");
  });

  it("solo elementos de protección cuenta como iniciada", () => {
    expect(evaluarInspeccion([], [{ concepto: "Conforme" }])).toBe("Conforme");
    expect(evaluarInspeccion([], [{}])).toBe("Conforme");
  });

  it("NC en un ítem o en un elemento -> No_conforme", () => {
    expect(evaluarInspeccion([{ concepto: "No_conforme" }], [])).toBe("No_conforme");
    expect(evaluarInspeccion([{ concepto: "Conforme" }], [{ concepto: "No_conforme" }])).toBe(
      "No_conforme"
    );
  });

  it("otros conceptos (No_aplica) no fallan", () => {
    expect(evaluarInspeccion([{ concepto: "No_aplica" }], [])).toBe("Conforme");
  });
});
