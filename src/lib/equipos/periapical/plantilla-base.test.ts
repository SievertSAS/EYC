import { describe, it, expect } from "vitest";
import { plantillaBase, CODIGO_PLANTILLA_PERI } from "./plantilla-base";
import { CATALOGO_SECCIONES_PERI } from "./informe-secciones";
import { contenidoPlantillaSchema } from "@/lib/plantillas/types";

describe("plantillaBase de PERIAPICAL", () => {
  const base = plantillaBase();

  it("usa el código FT-LEC-6a y el título de CE_NIT A11 (radiografía intraoral)", () => {
    expect(CODIGO_PLANTILLA_PERI).toBe("FT-LEC-6a");
    expect(base.codigo).toBe("FT-LEC-6a");
    expect(base.tituloInforme).toBe(
      "CONTROL DE CALIDAD Y ESTUDIO AMBIENTAL EN UNIDADES DE RADIOGRAFÍA INTRAORAL"
    );
  });

  it("la introducción es la de CE_NIT A148, en párrafos", () => {
    const parrafos = base.introduccion.split("\n\n");
    expect(parrafos.length).toBeGreaterThanOrEqual(4);
    expect(parrafos[0]).toMatch(/^El presente informe técnico documenta/);
    expect(parrafos[0]).toMatch(/radiografía dental intraoral \(periapical\)/);
    expect(parrafos.join(" ")).toMatch(/IAEA-TECDOC-1958/);
    expect(parrafos.join(" ")).toMatch(/Capítulo 3\.A/);
    expect(parrafos.at(-1)).toMatch(/vigencia máxima de dos \(2\) años/);
  });

  it("no reutiliza la redacción de radiografía general", () => {
    const todo = JSON.stringify(base);
    expect(todo).not.toMatch(/radiograf[ií]a general|radiolog[ií]a general/i);
  });

  it("trae las 9 pruebas del catálogo, con sus textos, y ninguna variante", () => {
    expect(base.pruebas.map((p) => p.codigo)).toEqual(CATALOGO_SECCIONES_PERI.map((s) => s.codigo));
    expect(base.pruebas).toHaveLength(9);
    expect(base.variantes).toBeUndefined();
    for (const p of base.pruebas) {
      const cat = CATALOGO_SECCIONES_PERI.find((s) => s.codigo === p.codigo)!;
      expect(p.nombre).toBe(cat.nombre);
      expect(p.textos.objetivo).toBe(cat.objetivo);
      expect(p.textos.metodologiaNoAplica).toBe(cat.metodologiaNoAplica);
      // soloTextos: no se cuelan campos que no son de plantilla (comoSeEvalua, grupo, orden…)
      expect(Object.keys(p.textos)).not.toContain("comoSeEvalua");
      expect(Object.keys(p.textos)).not.toContain("grupo");
    }
  });

  it("valida contra el esquema Zod de la plantilla (códigos 3.A.n)", () => {
    const contenido = {
      tituloInforme: base.tituloInforme,
      introduccion: base.introduccion,
      pruebas: Object.fromEntries(base.pruebas.map((p) => [p.codigo, p.textos])),
    };
    expect(contenidoPlantillaSchema.safeParse(contenido).success).toBe(true);
  });
});
