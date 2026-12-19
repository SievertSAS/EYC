import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";

vi.mock("@/lib/supabase/sync-engine", async () =>
  (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
);

import { pushSingle, updateAndSync } from "@/lib/supabase/sync-engine";
import { upsertValoresBaseEquipo } from "./equipo-valores-base-sync";

// #275 PR 3: una fila por equipo con id fijo (= equipo_id), igual que
// `peri_valores_base`: dos dispositivos no crean dos filas para el mismo equipo.

describe("upsertValoresBaseEquipo", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.mocked(pushSingle).mockClear();
    vi.mocked(updateAndSync).mockClear();
  });

  it("crea la fila con id = equipo_id y la empuja", async () => {
    await upsertValoresBaseEquipo("eq-1", { kv_base_mtf: 70 } as never);
    const fila = await db.conv_equipo_valores_base.get("eq-1");
    expect(fila).toMatchObject({ equipo_id: "eq-1", kv_base_mtf: 70, sync_status: "pending" });
    expect(pushSingle).toHaveBeenCalledWith("conv_equipo_valores_base", "eq-1");
  });

  it("si ya existe, actualiza esa fila", async () => {
    await upsertValoresBaseEquipo("eq-1", { kv_base_mtf: 70 } as never);
    await upsertValoresBaseEquipo("eq-1", { kv_base_mtf: 80 } as never);
    expect(await db.conv_equipo_valores_base.count()).toBe(1);
    expect(updateAndSync).toHaveBeenCalledWith("conv_equipo_valores_base", "eq-1", {
      kv_base_mtf: 80,
    });
  });

  it("carrera (otra pestaña la creó entre la lectura y el add): actualiza la existente", async () => {
    await db.conv_equipo_valores_base.add({
      id: "eq-1",
      equipo_id: "eq-1",
      sync_status: "synced",
      last_modified: "2026-01-01T00:00:00.000Z",
    } as never);
    const real = db.conv_equipo_valores_base.where.bind(db.conv_equipo_valores_base);
    vi.spyOn(db.conv_equipo_valores_base, "where").mockImplementationOnce((() => ({
      equals: () => ({ first: async () => undefined }),
    })) as never);
    vi.spyOn(db.conv_equipo_valores_base, "where").mockImplementation(real as never);

    await upsertValoresBaseEquipo("eq-1", { kv_base_mtf: 75 } as never);

    expect(await db.conv_equipo_valores_base.count()).toBe(1);
    expect(updateAndSync).toHaveBeenCalledWith("conv_equipo_valores_base", "eq-1", {
      kv_base_mtf: 75,
    });
  });
});
