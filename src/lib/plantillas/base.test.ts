import { describe, it, expect, afterEach, vi } from "vitest";
import * as registry from "@/lib/equipos/registry";
import type { EquipmentPackage } from "@/lib/equipos/types";
import { CATALOGO_SECCIONES } from "@/lib/equipos/convencional/informe-secciones";

vi.mock("@/lib/equipos/registry", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/equipos/registry")>();
  return { ...real, getPackage: vi.fn(real.getPackage) };
});

import { plantillaBase } from "./base";

// `plantillaBase(tipo)` despacha por el hook `plantillaBase` del paquete;
// sin hook usa la plantilla genérica del catálogo seed.

function paqueteFalso(over: Partial<EquipmentPackage>): EquipmentPackage {
  return {
    tipo_equipo: "PANORAMICO",
    nombre: "Falso",
    plantilla_informe: "FT-X",
    modulos: [],
    grupos: [],
    generarInforme: async () => null,
    ...over,
  };
}

function conPaquete(pkg: EquipmentPackage) {
  const real = vi.mocked(registry.getPackage).getMockImplementation()!;
  vi.mocked(registry.getPackage).mockImplementation((t) => (t === "PANORAMICO" ? pkg : real(t)));
}

describe("plantillaBase — despacho por hook", () => {
  afterEach(() => {
    vi.mocked(registry.getPackage).mockRestore();
  });

  it("paquete con hook → devuelve lo del hook", () => {
    const propia = {
      codigo: "FT-HOOK",
      tituloInforme: "T",
      introduccion: "I",
      pruebas: [],
      textoPorDefecto: {},
    };
    conPaquete(paqueteFalso({ plantillaBase: () => propia }));
    expect(plantillaBase("PANORAMICO")).toBe(propia);
  });

  it("paquete sin hook → plantilla genérica del catálogo", () => {
    const generica = plantillaBase("PANORAMICO");
    conPaquete(paqueteFalso({}));
    expect(plantillaBase("PANORAMICO")).toEqual(generica);
  });

  it("tipo sin paquete → plantilla genérica (sin variantes)", () => {
    const p = plantillaBase("PANORAMICO");
    expect(p.variantes).toBeUndefined();
    expect(p.pruebas.length).toBeGreaterThan(0);
  });

  it("CONVENCIONAL → catálogo de secciones y variante portátil", () => {
    const p = plantillaBase("CONVENCIONAL");
    expect(p.codigo).toBe("FT-LEC-6c");
    expect(p.pruebas.map((x) => x.codigo)).toEqual(CATALOGO_SECCIONES.map((c) => c.codigo));
    expect(p.variantes?.portatil).toBeDefined();
  });
});
