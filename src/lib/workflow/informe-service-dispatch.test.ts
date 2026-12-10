import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import * as registry from "@/lib/equipos/registry";
import type { EquipmentPackage } from "@/lib/equipos/types";

vi.mock("@/lib/supabase/sync-engine", () => ({ pushSingle: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/equipos/registry", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/equipos/registry")>();
  return { ...real, getPackage: vi.fn(real.getPackage) };
});

import { crearInformeDesdeVisita } from "./informe-service";

// El concepto general se despacha por el hook del paquete; sin hook o sin
// paquete cae a la ruta legacy (`prueba_resultados`).

function paqueteFalso(over: Partial<EquipmentPackage>): EquipmentPackage {
  return {
    tipo_equipo: "CT",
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
  vi.mocked(registry.getPackage).mockImplementation((t) => (t === "CT" ? pkg : real(t)));
}

async function pruebaLegacyNoFavorable(visitaId: string) {
  await db.prueba_resultados.add({
    id: "p-legacy",
    visita_id: visitaId,
    prueba_definicion_id: "d1",
    equipo_id: "e",
    completado: true,
    concepto: "NO_FAVORABLE",
    sync_status: "synced",
    last_modified: "x",
  });
}

describe("determinarConceptoGeneral — despacho por hook", () => {
  beforeEach(async () => {
    await resetTestDb();
  });
  afterEach(() => {
    vi.mocked(registry.getPackage).mockRestore();
  });

  it("paquete con hook → usa el hook (ignora prueba_resultados)", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CT" });
    conPaquete(paqueteFalso({ evaluarConceptoGeneral: async () => "NO_FAVORABLE" }));
    const inf = await crearInformeDesdeVisita(visita!.id!, "ing", "tec");
    expect(inf.concepto_general).toBe("NO_FAVORABLE");
  });

  it("paquete sin hook → ruta legacy", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CT" });
    await pruebaLegacyNoFavorable(visita!.id!);
    conPaquete(paqueteFalso({}));
    const inf = await crearInformeDesdeVisita(visita!.id!, "ing", "tec");
    expect(inf.concepto_general).toBe("NO_FAVORABLE");
  });

  it("tipo sin paquete → ruta legacy", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CT" });
    const inf = await crearInformeDesdeVisita(visita!.id!, "ing", "tec");
    expect(inf.concepto_general).toBe("FAVORABLE");
  });
});
