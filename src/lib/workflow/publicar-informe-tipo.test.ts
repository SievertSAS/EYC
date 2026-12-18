import { describe, it, expect, beforeEach, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";

const generarPreInforme = vi.fn();
vi.mock("@/lib/pdf/generar-pre-informe", () => ({
  generarPreInforme: (...a: unknown[]) => generarPreInforme(...a),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    storage: { from: () => ({ upload: vi.fn().mockResolvedValue({ error: null }) }) },
  }),
}));
vi.mock("@/lib/supabase/sync-engine", () => ({ updateAndSync: vi.fn().mockResolvedValue(true) }));

// Valor distinto del legacy para probar que el publicador usa la constante.
vi.mock("@/lib/pdf/adaptadores-pdf", () => ({ TIPO_INFORME_SIN_EQUIPO: "PERIAPICAL" }));

const obtenerPlantillaVigente = vi.fn();
vi.mock("@/lib/plantillas/resolver", () => ({
  obtenerPlantillaVigente: (...a: unknown[]) => obtenerPlantillaVigente(...a),
}));

import { publicarVersionOficial } from "./publicar-informe";

beforeEach(async () => {
  await resetTestDb();
  generarPreInforme.mockReset().mockResolvedValue(new Blob(["pdf"]));
  obtenerPlantillaVigente.mockReset().mockResolvedValue({ plantillaId: null, version: 0 });
});

describe("publicarVersionOficial — tipo explícito sin equipo", () => {
  it("una visita sin equipo usa TIPO_INFORME_SIN_EQUIPO, no un literal", async () => {
    const { visita, equipo, ubicacion } = await seedGraph({ estadoVisita: "aprobada" });
    await db.visitas.update(visita!.id!, { equipo_id: undefined });
    await db.informes.add({
      id: "inf-1",
      visita_id: visita!.id!,
      equipo_id: equipo.id!,
      ubicacion_id: ubicacion.id!,
      numero_informe: "EYC-2026-001",
      version_actual: 1,
      concepto_general: "FAVORABLE",
      qr_token: "qr-1",
      fecha_emision: "2026-01-01",
      fecha_vencimiento: "2028-01-01",
      estado: "aprobado",
      creado_en: "2026-01-01",
      sync_status: "synced",
      last_modified: "2026-01-01",
    });

    await publicarVersionOficial("inf-1", visita!.id!);

    expect(obtenerPlantillaVigente).toHaveBeenCalledWith("PERIAPICAL", "fijo");
  });
});
