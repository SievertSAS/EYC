import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { resetTestDb } from "@/test/db-reset";
import { resolverFirmanteGeneracion } from "./firmante-generacion";

// #266: el "Responsable de generación del documento" es el técnico asignado a
// la visita, no quien esté conectado al generar o aprobar.
describe("resolverFirmanteGeneracion", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.restoreAllMocks();
    await db.usuarios.bulkAdd([
      { id: "u-tecnico", nombre: "Técnico Sintético", activo: true } as never,
      { id: "u-conectado", nombre: "Aprobador Sintético", activo: true } as never,
    ]);
  });

  it("usa el técnico asignado aunque genere otro usuario", async () => {
    const firmante = await resolverFirmanteGeneracion({ tecnico_id: "u-tecnico" }, "u-conectado");
    expect(firmante?.id).toBe("u-tecnico");
  });

  it("sin técnico asignado usa el usuario que genera", async () => {
    const firmante = await resolverFirmanteGeneracion({ tecnico_id: undefined }, "u-conectado");
    expect(firmante?.id).toBe("u-conectado");
  });

  it("sin técnico ni usuario que genera no hay firmante", async () => {
    expect(await resolverFirmanteGeneracion({}, undefined)).toBeUndefined();
  });

  it("técnico asignado que no está en la base local: no firma otro usuario y lo registra", async () => {
    const warn = vi.spyOn(logger, "warn");
    const firmante = await resolverFirmanteGeneracion({ tecnico_id: "u-ausente" }, "u-conectado");
    expect(firmante).toBeUndefined();
    expect(warn).toHaveBeenCalledWith("pdf", expect.stringContaining("u-ausen"));
  });
});
