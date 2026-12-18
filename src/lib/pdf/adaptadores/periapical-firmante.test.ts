import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { recopilarDatos } from "./periapical";

vi.mock("@/lib/supabase/storage", () => ({
  descargarEvidencia: vi.fn(async () => null),
}));
vi.mock("@/lib/pdf/imagen-pdf", () => ({
  reducirParaPdf: vi.fn(async () => null),
}));

// #266 en el PERIAPICAL: firma el técnico asignado, no quien genera.
describe("recopilarDatos (PERIAPICAL) — responsable de generación", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it("usa el técnico asignado aunque genere otro usuario", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "PERIAPICAL" });
    await db.usuarios.bulkAdd([
      { id: "u-tecnico", nombre: "TECNICO-PERI", cedula: "100", cargo: "tecnico", activo: true },
      { id: "u-otro", nombre: "OTRO-PERI", cedula: "200", cargo: "coordinador", activo: true },
    ]);
    await db.visitas.update(visita!.id!, { tecnico_id: "u-tecnico" });

    const datos = await recopilarDatos(visita!.id!, undefined, { usuarioGeneradorId: "u-otro" });
    expect(datos.responsableGeneracion?.id).toBe("u-tecnico");
  });
});
