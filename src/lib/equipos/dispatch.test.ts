import { describe, it, expect } from "vitest";
import type { EquipmentPackage, EstadoPruebasModulo, ConceptoGeneral } from "./types";
import type { PlantillaBase } from "@/lib/plantillas/textos-base";
import { CONVENCIONAL_PACKAGE } from "./convencional";

// ============================================================
//  Contrato de hooks opcionales de EquipmentPackage. Un paquete nuevo
//  los implementa (o no) sin que el núcleo toque su `codigo` de pruebas.
//  Este archivo se valida con `tsc --noEmit` (strict): si los tipos
//  no existen, no compila.
// ============================================================

const paqueteFalso: EquipmentPackage = {
  tipo_equipo: "CT",
  nombre: "Falso",
  plantilla_informe: "FT-X",
  modulos: [],
  grupos: [],
  generarInforme: async () => null,
  estadoPruebasPorModulo: async (): Promise<Record<string, EstadoPruebasModulo>> => ({
    "grupo-x": { total: 2, pendientes: 1 },
  }),
  evaluarConceptoGeneral: async (): Promise<ConceptoGeneral> => "NO_FAVORABLE",
  plantillaBase: (): PlantillaBase => ({
    codigo: "FT-X",
    tituloInforme: "T",
    introduccion: "I",
    pruebas: [],
    textoPorDefecto: {},
  }),
};

describe("hooks de EquipmentPackage", () => {
  it("un paquete puede implementar los tres hooks", async () => {
    expect(await paqueteFalso.estadoPruebasPorModulo?.("v1")).toEqual({
      "grupo-x": { total: 2, pendientes: 1 },
    });
    expect(await paqueteFalso.evaluarConceptoGeneral?.("v1")).toBe("NO_FAVORABLE");
    expect(paqueteFalso.plantillaBase?.().codigo).toBe("FT-X");
  });

  it("los hooks son opcionales", () => {
    const sinHooks: EquipmentPackage = {
      tipo_equipo: "CT",
      nombre: "Sin hooks",
      plantilla_informe: "FT-Y",
      modulos: [],
      grupos: [],
      generarInforme: async () => null,
    };
    expect(sinHooks.estadoPruebasPorModulo).toBeUndefined();
    expect(sinHooks.evaluarConceptoGeneral).toBeUndefined();
    expect(sinHooks.plantillaBase).toBeUndefined();
  });

  it("un paquete nuevo puede reutilizar los hooks de CONVENCIONAL (semilla de pruebas compartidas)", () => {
    const reutiliza: EquipmentPackage = {
      tipo_equipo: "CT",
      nombre: "Reutiliza",
      plantilla_informe: "FT-Z",
      modulos: [],
      grupos: [],
      generarInforme: async () => null,
      estadoPruebasPorModulo: CONVENCIONAL_PACKAGE.estadoPruebasPorModulo,
      evaluarConceptoGeneral: CONVENCIONAL_PACKAGE.evaluarConceptoGeneral,
      plantillaBase: CONVENCIONAL_PACKAGE.plantillaBase,
    };
    expect(reutiliza.estadoPruebasPorModulo).toBe(CONVENCIONAL_PACKAGE.estadoPruebasPorModulo);
  });
});
