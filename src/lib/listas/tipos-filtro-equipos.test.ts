import { describe, expect, it } from "vitest";
import { tiposFiltroEquipos } from "./tipos-filtro-equipos";

describe("tiposFiltroEquipos — chips del filtro de equipos", () => {
  const fijo = { tipo_equipo: "CONVENCIONAL", tipo_instalacion: "fijo" } as const;
  const portatil = { tipo_equipo: "CONVENCIONAL", tipo_instalacion: "portatil" } as const;
  const varios = { tipo_equipo: "VARIOS_RX" } as const;

  it("solo ofrece tipos con paquete; el portátil conserva su propio chip", () => {
    expect(tiposFiltroEquipos([fijo, portatil, varios])).toEqual(["CONVENCIONAL", "RX_PORTATIL"]);
  });

  it("solo muestra los tipos que existen en la lista", () => {
    expect(tiposFiltroEquipos([fijo, varios])).toEqual(["CONVENCIONAL"]);
    expect(tiposFiltroEquipos([varios])).toEqual([]);
  });

  it("un paquete registrado después aparece sin cambiar el selector (paquete falso)", () => {
    const ct = { tipo_equipo: "CT" } as const;
    expect(tiposFiltroEquipos([fijo, ct, varios], ["CONVENCIONAL", "CT"])).toEqual([
      "CONVENCIONAL",
      "CT",
    ]);
  });

  it("#295: un solo chip Periapical para el fijo, el portátil y el legacy PERIAPICAL_PORTATIL", () => {
    const periFijo = { tipo_equipo: "PERIAPICAL", tipo_instalacion: "fijo" } as const;
    const periPortatil = { tipo_equipo: "PERIAPICAL", tipo_instalacion: "portatil" } as const;
    const legacy = { tipo_equipo: "PERIAPICAL_PORTATIL" } as const;
    expect(tiposFiltroEquipos([periFijo, periPortatil, legacy])).toEqual(["PERIAPICAL"]);
    expect(tiposFiltroEquipos([legacy])).toEqual(["PERIAPICAL"]);
  });
});
