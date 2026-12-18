import { describe, it, expect } from "vitest";
import { PERIAPICAL_PACKAGE, PERIAPICAL_PORTATIL_PACKAGE } from "./index";
import { CATALOGO_SECCIONES_PERI } from "./informe-secciones";
import { getPackage } from "@/lib/equipos/registry";

describe("PERIAPICAL_PORTATIL_PACKAGE (registrado)", () => {
  it("comparte catálogo y plantilla de PERIAPICAL con su propio tipo y nombre", () => {
    expect(PERIAPICAL_PORTATIL_PACKAGE.tipo_equipo).toBe("PERIAPICAL_PORTATIL");
    expect(PERIAPICAL_PORTATIL_PACKAGE.nombre).not.toBe(PERIAPICAL_PACKAGE.nombre);
    expect(PERIAPICAL_PORTATIL_PACKAGE.catalogoSecciones?.()).toBe(CATALOGO_SECCIONES_PERI);
    expect(PERIAPICAL_PORTATIL_PACKAGE.plantillaBase?.().codigo).toBe("FT-LEC-6a");
    expect(PERIAPICAL_PORTATIL_PACKAGE.generarInforme).toBe(PERIAPICAL_PACKAGE.generarInforme);
  });

  it("está registrado y marca pruebasEnTablasPropias en ambos paquetes", () => {
    expect(getPackage("PERIAPICAL_PORTATIL")).toBe(PERIAPICAL_PORTATIL_PACKAGE);
    expect(PERIAPICAL_PACKAGE.pruebasEnTablasPropias).toBe(true);
    expect(PERIAPICAL_PORTATIL_PACKAGE.pruebasEnTablasPropias).toBe(true);
  });
});
