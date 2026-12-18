import { describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { PERIAPICAL_PACKAGE, PERIAPICAL_PORTATIL_PACKAGE } from "./index";
import { MODULOS_PERIAPICAL } from "./modulos";
import { GRUPOS_PERIAPICAL } from "./grupos";
import { CATALOGO_SECCIONES_PERI } from "./informe-secciones";
import { canCreateVisitFor, getPackage, getPackagedEquipmentTypes } from "@/lib/equipos/registry";

describe("PERIAPICAL_PACKAGE (sin registrar)", () => {
  it("expone módulos, grupos, plantilla y catálogo de PERIAPICAL", () => {
    expect(PERIAPICAL_PACKAGE.tipo_equipo).toBe("PERIAPICAL");
    expect(PERIAPICAL_PACKAGE.plantilla_informe).toBe("FT-LEC-6a");
    expect(PERIAPICAL_PACKAGE.modulos).toBe(MODULOS_PERIAPICAL);
    expect(PERIAPICAL_PACKAGE.grupos).toBe(GRUPOS_PERIAPICAL);
    expect(PERIAPICAL_PACKAGE.catalogoSecciones?.()).toBe(CATALOGO_SECCIONES_PERI);
    expect(PERIAPICAL_PACKAGE.catalogoSecciones?.().map((s) => s.codigo)).toHaveLength(9);
    const plantilla = PERIAPICAL_PACKAGE.plantillaBase?.();
    expect(plantilla?.codigo).toBe("FT-LEC-6a");
    expect(plantilla?.pruebas).toHaveLength(9);
  });

  it("generarInforme es un stub: señala no implementado sin producir documento", async () => {
    await expect(PERIAPICAL_PACKAGE.generarInforme("v1")).resolves.toBeNull();
  });

  describe("hooks llamados directamente", () => {
    beforeEach(async () => {
      await resetTestDb();
    });

    it("estadoPruebasPorModulo y evaluarConceptoGeneral responden sobre una visita real", async () => {
      const g = await seedGraph({ tipoEquipo: "PERIAPICAL" });
      const visitaId = g.visita!.id!;
      expect(await PERIAPICAL_PACKAGE.estadoPruebasPorModulo?.(visitaId)).toStrictEqual({
        "grupo-a": { total: 2, pendientes: 2 },
        "grupo-b": { total: 5, pendientes: 5 },
        "grupo-c": { total: 2, pendientes: 2 },
      });
      expect(await PERIAPICAL_PACKAGE.evaluarConceptoGeneral?.(visitaId)).toBe("FAVORABLE");
      await db.conv_mediciones.add({
        id: "m",
        visita_id: visitaId,
        punto_numero: 1,
        concepto: "No_conforme",
      } as never);
      expect(await PERIAPICAL_PACKAGE.evaluarConceptoGeneral?.(visitaId)).toBe("NO_FAVORABLE");
    });
  });

  it("no está registrado: sin paquete, sin creación de visita, fuera de los tipos con paquete", () => {
    expect(getPackage("PERIAPICAL")).toBeUndefined();
    expect(canCreateVisitFor("PERIAPICAL")).toBe(false);
    expect(getPackagedEquipmentTypes()).not.toContain("PERIAPICAL");
  });
});

describe("PERIAPICAL_PORTATIL_PACKAGE (sin registrar)", () => {
  it("comparte catálogo y plantilla de PERIAPICAL con su propio tipo y nombre", () => {
    expect(PERIAPICAL_PORTATIL_PACKAGE.tipo_equipo).toBe("PERIAPICAL_PORTATIL");
    expect(PERIAPICAL_PORTATIL_PACKAGE.nombre).not.toBe(PERIAPICAL_PACKAGE.nombre);
    expect(PERIAPICAL_PORTATIL_PACKAGE.catalogoSecciones?.()).toBe(CATALOGO_SECCIONES_PERI);
    expect(PERIAPICAL_PORTATIL_PACKAGE.plantillaBase?.().codigo).toBe("FT-LEC-6a");
    expect(PERIAPICAL_PORTATIL_PACKAGE.generarInforme).toBe(PERIAPICAL_PACKAGE.generarInforme);
  });

  it("no está registrado y marca pruebasEnTablasPropias en ambos paquetes", () => {
    expect(getPackage("PERIAPICAL_PORTATIL")).toBeUndefined();
    expect(PERIAPICAL_PACKAGE.pruebasEnTablasPropias).toBe(true);
    expect(PERIAPICAL_PORTATIL_PACKAGE.pruebasEnTablasPropias).toBe(true);
  });
});
