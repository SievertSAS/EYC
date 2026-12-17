import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { crearSyncEngineMock } from "@/test/sync-engine-dexie";

describe("crearSyncEngineMock", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it("updateAndSync aplica el patch en Dexie, marca pending y registra la llamada", async () => {
    const { visita } = await seedGraph();
    const mock = crearSyncEngineMock();
    await db.conv_levantamiento_setup.add({
      id: visita!.id!,
      visita_id: visita!.id!,
      w_estandar: 4,
      semanas_laborales: 50,
      creado_en: "2026-01-01T00:00:00.000Z",
      sync_status: "synced",
      last_modified: "2026-01-01T00:00:00.000Z",
    });

    await mock.updateAndSync("conv_levantamiento_setup", visita!.id!, { semanas_laborales: 48 });

    const fila = await db.conv_levantamiento_setup.get(visita!.id!);
    expect(fila?.semanas_laborales).toBe(48);
    expect(fila?.sync_status).toBe("pending");
    expect(mock.updateAndSync).toHaveBeenCalledWith("conv_levantamiento_setup", visita!.id!, {
      semanas_laborales: 48,
    });
  });

  it("updateAndSync sobre una fila inexistente no crea nada", async () => {
    const mock = crearSyncEngineMock();
    await mock.updateAndSync("conv_levantamiento_setup", "no-existe", { semanas_laborales: 1 });
    expect(await db.conv_levantamiento_setup.get("no-existe")).toBeUndefined();
  });

  it("deleteAndSync hace soft-delete (deleted_at) y no borra físicamente", async () => {
    const { visita } = await seedGraph();
    const mock = crearSyncEngineMock();
    await db.conv_levantamiento_setup.add({
      id: visita!.id!,
      visita_id: visita!.id!,
      w_estandar: 4,
      semanas_laborales: 50,
      creado_en: "2026-01-01T00:00:00.000Z",
      sync_status: "synced",
      last_modified: "2026-01-01T00:00:00.000Z",
    });

    await mock.deleteAndSync("conv_levantamiento_setup", visita!.id!);

    const fila = await db.conv_levantamiento_setup.get(visita!.id!);
    expect(fila).toBeDefined();
    expect(fila?.deleted_at).toEqual(expect.any(String));
    expect(fila?.sync_status).toBe("pending");
    expect(mock.deleteAndSync).toHaveBeenCalledTimes(1);
  });

  it("pushSingle solo registra la llamada y devuelve false", async () => {
    const mock = crearSyncEngineMock();
    await expect(mock.pushSingle("conv_evidencias", "x")).resolves.toBe(false);
    expect(mock.pushSingle).toHaveBeenCalledWith("conv_evidencias", "x");
  });

  it("tabla desconocida: updateAndSync no lanza y no escribe", async () => {
    const mock = crearSyncEngineMock();
    await expect(mock.updateAndSync("tabla_x", "id", { a: 1 })).resolves.toBeUndefined();
  });
});
