import { describe, it, expect } from "vitest";
import {
  TIPOS_EQUIPO,
  TIPO_LABELS,
  etiquetaTipoEquipo,
  tipoEquipoVisible,
  tiposEquipoSeleccionables,
} from "./types";

describe("tiposEquipoSeleccionables (#187)", () => {
  it("no ofrece RX_PORTATIL: el portátil es un CONVENCIONAL marcado como portátil", () => {
    const tipos = tiposEquipoSeleccionables();
    expect(tipos).not.toContain("RX_PORTATIL");
    expect(tipos).toContain("CONVENCIONAL");
  });

  it("conserva el resto de tipos en el mismo orden", () => {
    expect(tiposEquipoSeleccionables()).toEqual(TIPOS_EQUIPO.filter((t) => t !== "RX_PORTATIL"));
  });

  it("un equipo existente de tipo RX_PORTATIL sigue mostrando su tipo al editarlo", () => {
    expect(tiposEquipoSeleccionables("RX_PORTATIL")).toContain("RX_PORTATIL");
  });

  it("editar un equipo de otro tipo no vuelve a ofrecer RX_PORTATIL", () => {
    expect(tiposEquipoSeleccionables("CONVENCIONAL")).not.toContain("RX_PORTATIL");
  });
});

describe("tipoEquipoVisible", () => {
  it("un CONVENCIONAL portátil se agrupa como RX_PORTATIL", () => {
    expect(tipoEquipoVisible({ tipo_equipo: "CONVENCIONAL", tipo_instalacion: "portatil" })).toBe(
      "RX_PORTATIL"
    );
  });

  it("un CONVENCIONAL fijo sigue siendo CONVENCIONAL", () => {
    expect(tipoEquipoVisible({ tipo_equipo: "CONVENCIONAL", tipo_instalacion: "fijo" })).toBe(
      "CONVENCIONAL"
    );
  });

  it("sin tipo_instalacion se considera fijo", () => {
    expect(tipoEquipoVisible({ tipo_equipo: "CONVENCIONAL" })).toBe("CONVENCIONAL");
  });

  it("otros tipos no cambian aunque estén marcados como portátiles", () => {
    expect(tipoEquipoVisible({ tipo_equipo: "CT" })).toBe("CT");
    expect(tipoEquipoVisible({ tipo_equipo: "MAMOGRAFO", tipo_instalacion: "portatil" })).toBe(
      "MAMOGRAFO"
    );
  });

  it("un equipo legacy RX_PORTATIL queda en el mismo grupo", () => {
    expect(tipoEquipoVisible({ tipo_equipo: "RX_PORTATIL" })).toBe("RX_PORTATIL");
  });

  it("sin equipo o sin tipo devuelve undefined", () => {
    expect(tipoEquipoVisible(undefined)).toBeUndefined();
    expect(tipoEquipoVisible({})).toBeUndefined();
  });
});

describe("etiquetaTipoEquipo", () => {
  it("portátil → RAYOS X PORTÁTIL", () => {
    expect(etiquetaTipoEquipo({ tipo_equipo: "CONVENCIONAL", tipo_instalacion: "portatil" })).toBe(
      "RAYOS X PORTÁTIL"
    );
  });

  it("legacy RX_PORTATIL → RAYOS X PORTÁTIL", () => {
    expect(etiquetaTipoEquipo({ tipo_equipo: "RX_PORTATIL" })).toBe("RAYOS X PORTÁTIL");
  });

  it("fijo o sin marca → CONVENCIONAL", () => {
    expect(etiquetaTipoEquipo({ tipo_equipo: "CONVENCIONAL", tipo_instalacion: "fijo" })).toBe(
      "CONVENCIONAL"
    );
    expect(etiquetaTipoEquipo({ tipo_equipo: "CONVENCIONAL" })).toBe("CONVENCIONAL");
  });

  it("otros tipos: guiones bajos a espacios, como antes", () => {
    expect(etiquetaTipoEquipo({ tipo_equipo: "PERIAPICAL_PORTATIL" })).toBe("PERIAPICAL PORTATIL");
    expect(etiquetaTipoEquipo({ tipo_equipo: "CT" })).toBe("CT");
  });

  it("sin equipo o sin tipo devuelve undefined", () => {
    expect(etiquetaTipoEquipo(undefined)).toBeUndefined();
    expect(etiquetaTipoEquipo({})).toBeUndefined();
  });
});

describe("TIPO_LABELS", () => {
  it("RX_PORTATIL se etiqueta como Rayos X Portátil", () => {
    expect(TIPO_LABELS.RX_PORTATIL).toBe("Rayos X Portátil");
  });
});
