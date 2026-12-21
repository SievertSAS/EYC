import { describe, expect, it } from "vitest";
import {
  COLOR_BAD,
  COLOR_GRAY,
  COLOR_OK,
  COLOR_PENDIENTE,
  didParseVeredictoCell,
  veredictoColor,
} from "./estilo-informe";

describe("veredictoColor", () => {
  it.each([
    ["FAVORABLE", COLOR_OK],
    ["NO FAVORABLE", COLOR_BAD],
    ["PENDIENTE", COLOR_PENDIENTE],
    // #267: el concepto general CONDICIONADO va en ámbar, como PENDIENTE.
    ["CONDICIONADO", COLOR_PENDIENTE],
    ["NO APLICA", COLOR_GRAY],
  ])("%s", (label, color) => {
    expect(veredictoColor(label)).toEqual(color);
  });

  it("la celda CONDICIONADO del cuerpo va en ámbar y negrita", () => {
    const cell = { raw: "CONDICIONADO", styles: { textColor: null as unknown, fontStyle: "" } };
    didParseVeredictoCell(1)({ section: "body", column: { index: 1 }, cell });
    expect(cell.styles).toEqual({ textColor: COLOR_PENDIENTE, fontStyle: "bold" });
  });
});
