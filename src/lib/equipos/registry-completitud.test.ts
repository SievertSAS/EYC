import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import type { TipoEquipo } from "@/lib/db/types";
import { componenteDeModulo } from "@/components/visita-modulos/modulos-por-tipo";
import { tiposConAdaptadorPdf } from "@/lib/pdf/adaptadores-pdf";
import { getPackage, getPackagedEquipmentTypes } from "./registry";

// Completitud del registro: todo tipo con paquete debe tener un componente UI
// por cada módulo que declara y un adaptador PDF. Se evalúa sobre una lista
// inyectable para poder probar el caso negativo sin tocar el registro real.

interface TipoDeclarado {
  tipo: TipoEquipo;
  moduloIds: string[];
}

function faltantes(
  tipos: TipoDeclarado[],
  tieneComponente: (tipo: TipoEquipo, moduloId: string) => boolean,
  conAdaptador: TipoEquipo[]
): string[] {
  const out: string[] = [];
  for (const { tipo, moduloIds } of tipos) {
    for (const id of moduloIds) {
      if (!tieneComponente(tipo, id)) out.push(`${tipo}: módulo "${id}" sin componente UI`);
    }
    if (!conAdaptador.includes(tipo)) out.push(`${tipo}: sin adaptador PDF`);
  }
  return out;
}

const tieneComponenteReal = (tipo: TipoEquipo, id: string) =>
  componenteDeModulo(tipo, id) !== undefined;

describe("completitud del registro de paquetes", () => {
  it("cada tipo con paquete tiene componente por módulo y adaptador PDF", () => {
    const tipos = getPackagedEquipmentTypes();
    expect(tipos.length).toBeGreaterThan(0);
    const declarados = tipos.map((tipo) => ({
      tipo,
      moduloIds: getPackage(tipo)!.modulos.map((m) => m.id),
    }));
    expect(declarados[0].moduloIds).toContain("pre-informe");
    expect(faltantes(declarados, tieneComponenteReal, tiposConAdaptadorPdf())).toEqual([]);
  });

  it("un paquete nuevo sin componente ni adaptador falla nombrando tipo y módulo", () => {
    const fallos = faltantes(
      [{ tipo: "CT", moduloIds: ["grupo-x", "info"] }],
      tieneComponenteReal,
      tiposConAdaptadorPdf()
    );
    expect(fallos).toEqual(['CT: módulo "grupo-x" sin componente UI', "CT: sin adaptador PDF"]);
  });
});
