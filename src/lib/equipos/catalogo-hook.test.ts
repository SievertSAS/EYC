import { describe, it, expect } from "vitest";
import type { EquipmentPackage } from "./types";
import type { SeccionInfoCatalogo } from "./catalogo-types";
import { CONVENCIONAL_PACKAGE } from "./convencional";
import { CATALOGO_SECCIONES } from "./convencional/informe-secciones";

const BASE: EquipmentPackage = {
  tipo_equipo: "CONVENCIONAL",
  nombre: "Fake",
  plantilla_informe: "FT-FAKE",
  modulos: [],
  grupos: [],
  generarInforme: async () => null,
};

/** Consumidor hipotético: usa el hook si existe, si no la ruta legacy (catálogo seed). */
function catalogoDe(
  pkg: EquipmentPackage,
  legacy: readonly SeccionInfoCatalogo[]
): readonly SeccionInfoCatalogo[] {
  return pkg.catalogoSecciones ? pkg.catalogoSecciones() : legacy;
}

describe("hook opcional catalogoSecciones", () => {
  it("paquete sin hook: ruta legacy, sin error", () => {
    expect(BASE.catalogoSecciones).toBeUndefined();
    expect(catalogoDe(BASE, CATALOGO_SECCIONES)).toBe(CATALOGO_SECCIONES);
  });

  it("paquete con hook: devuelve su catálogo", () => {
    const seccion: SeccionInfoCatalogo = {
      codigo: "9.9",
      nombre: "Prueba falsa",
      grupo: "A",
      orden: 1,
      objetivo: "o",
      instrumentacion: "i",
      metodologia: "m",
      metodologiaNoAplica: "n",
      criterio: "c",
    };
    const fake: EquipmentPackage = { ...BASE, catalogoSecciones: () => [seccion] };
    expect(catalogoDe(fake, CATALOGO_SECCIONES)).toEqual([seccion]);
  });

  it("CONVENCIONAL implementa el hook con su catálogo sin cambios", () => {
    expect(CONVENCIONAL_PACKAGE.catalogoSecciones?.()).toBe(CATALOGO_SECCIONES);
  });
});
