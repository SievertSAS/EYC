import { describe, it, expect } from "vitest";
import {
  getPackage,
  hasPackage,
  getPackagedEquipmentTypes,
  tiposEquipoSeleccionables,
  getModules,
  getDefaultModules,
  getRequiredModules,
  canCreateVisitFor,
  assertCanCreateVisitFor,
  NoPackageError,
} from "./registry";
import { TIPOS_EQUIPO, tipoDePaquete } from "@/lib/db/types";

describe("registry — paquetes por tipo de equipo", () => {
  it("CONVENCIONAL y los dos periapicales tienen paquete hoy", () => {
    expect(getPackagedEquipmentTypes()).toEqual([
      "CONVENCIONAL",
      "PERIAPICAL",
      "PERIAPICAL_PORTATIL",
    ]);
    expect(hasPackage("CONVENCIONAL")).toBe(true);
    expect(getPackage("CONVENCIONAL")).toBeDefined();
  });

  it("los demás tipos no tienen paquete", () => {
    for (const tipo of TIPOS_EQUIPO) {
      if (tipo === "CONVENCIONAL" || tipo === "PERIAPICAL" || tipo === "PERIAPICAL_PORTATIL") {
        continue;
      }
      expect(hasPackage(tipo), tipo).toBe(false);
      expect(getPackage(tipo), tipo).toBeUndefined();
    }
  });

  it("getModules cae a MODULOS_DEFAULT para tipos sin paquete", () => {
    const conv = getModules("CONVENCIONAL").map((m) => m.id);
    const ct = getModules("CT").map((m) => m.id);
    expect(conv).not.toEqual(ct);
    expect(ct).toEqual(getDefaultModules().map((m) => m.id));
  });

  it("getRequiredModules de CONVENCIONAL", () => {
    const req = getRequiredModules("CONVENCIONAL");
    expect(req.length).toBeGreaterThan(0);
    // los requeridos del paquete CONVENCIONAL son grupo-a/b/d/e (no info ni pre-informe)
    expect(req).toContain("grupo-a");
  });
});

describe("registry — guard del hallazgo #7 (canCreateVisitFor)", () => {
  it("permite CONVENCIONAL", () => {
    expect(canCreateVisitFor("CONVENCIONAL")).toBe(true);
    expect(() => assertCanCreateVisitFor("CONVENCIONAL")).not.toThrow();
  });

  it("rechaza cualquier tipo sin paquete con NoPackageError", () => {
    for (const tipo of ["CT", "MAMOGRAFO", "PANORAMICO"] as const) {
      expect(canCreateVisitFor(tipo), tipo).toBe(false);
      let caught: unknown;
      try {
        assertCanCreateVisitFor(tipo);
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(NoPackageError);
      expect((caught as NoPackageError).tipoEquipo).toBe(tipo);
      expect((caught as Error).message).toContain("#7");
    }
  });
});

describe("NoPackageError — mensaje genérico", () => {
  it("incluye el tipo, no nombra a CONVENCIONAL y conserva la referencia al hallazgo #7", () => {
    const msg = new NoPackageError("CT").message;
    expect(msg).toContain("CT");
    expect(msg).not.toContain("CONVENCIONAL");
    expect(msg).toContain("#7");
  });

  it("canCreateVisitFor sigue rechazando un tipo sin paquete", () => {
    expect(canCreateVisitFor("CT")).toBe(false);
  });
});

describe("registry — hooks de los paquetes registrados", () => {
  it("CONVENCIONAL define los tres hooks de despacho", () => {
    const pkg = getPackage("CONVENCIONAL")!;
    expect(pkg.estadoPruebasPorModulo).toBeTypeOf("function");
    expect(pkg.evaluarConceptoGeneral).toBeTypeOf("function");
    expect(pkg.plantillaBase).toBeTypeOf("function");
  });

  it.each(["PERIAPICAL", "PERIAPICAL_PORTATIL"] as const)(
    "%s define los tres hooks de despacho y permite crear visitas",
    (tipo) => {
      const pkg = getPackage(tipo)!;
      expect(pkg.estadoPruebasPorModulo).toBeTypeOf("function");
      expect(pkg.evaluarConceptoGeneral).toBeTypeOf("function");
      expect(pkg.plantillaBase).toBeTypeOf("function");
      expect(canCreateVisitFor(tipo)).toBe(true);
    }
  );
});

describe("tiposEquipoSeleccionables — selector de tipos con paquete", () => {
  it("ofrece solo los tipos con paquete, sin el alias legacy PERIAPICAL_PORTATIL (#295)", () => {
    expect(tiposEquipoSeleccionables()).toEqual(["CONVENCIONAL", "PERIAPICAL"]);
  });

  it("#295: editar un legacy PERIAPICAL_PORTATIL tampoco lo vuelve a ofrecer", () => {
    expect(tiposEquipoSeleccionables("PERIAPICAL_PORTATIL")).toEqual([
      "CONVENCIONAL",
      "PERIAPICAL",
    ]);
  });

  it("editar un equipo de un tipo sin paquete conserva ese tipo y ningún otro no empaquetado", () => {
    const tipos = tiposEquipoSeleccionables("VARIOS_RX");
    expect(tipos).toContain("CONVENCIONAL");
    expect(tipos).toContain("VARIOS_RX");
    expect(tipos).toHaveLength(3);
  });

  it("un equipo legacy RX_PORTATIL sigue mostrando su tipo al editarlo (#187)", () => {
    expect(tiposEquipoSeleccionables("RX_PORTATIL")).toContain("RX_PORTATIL");
    expect(tiposEquipoSeleccionables("CONVENCIONAL")).toEqual(["CONVENCIONAL", "PERIAPICAL"]);
  });

  it("un tipo recién registrado aparece sin tocar el selector", () => {
    expect(tiposEquipoSeleccionables(undefined, ["CONVENCIONAL", "CT"])).toEqual([
      "CONVENCIONAL",
      "CT",
    ]);
    expect(tiposEquipoSeleccionables("CT", ["CONVENCIONAL", "CT"])).toEqual(["CONVENCIONAL", "CT"]);
  });
});

describe("tipoDePaquete — variante periapical por tipo de instalación (#295)", () => {
  it("el portátil nuevo y el legacy resuelven el mismo paquete portátil", () => {
    const portatil = getPackage("PERIAPICAL_PORTATIL");
    const nuevo = tipoDePaquete({ tipo_equipo: "PERIAPICAL", tipo_instalacion: "portatil" });
    expect(getPackage(nuevo!)).toBe(portatil);
    expect(getPackage(tipoDePaquete({ tipo_equipo: "PERIAPICAL_PORTATIL" })!)).toBe(portatil);
  });

  it("el fijo y los demás tipos resuelven su propio paquete", () => {
    expect(tipoDePaquete({ tipo_equipo: "PERIAPICAL", tipo_instalacion: "fijo" })).toBe(
      "PERIAPICAL"
    );
    expect(tipoDePaquete({ tipo_equipo: "CONVENCIONAL", tipo_instalacion: "portatil" })).toBe(
      "CONVENCIONAL"
    );
    expect(tipoDePaquete({ tipo_equipo: "CT" })).toBe("CT");
    expect(tipoDePaquete(undefined)).toBeUndefined();
  });
});
