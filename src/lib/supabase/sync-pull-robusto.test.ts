// PR 1 de #275 — pull tolerante a duplicados por clave lógica y watermark
// con hora del servidor.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { createFakeSupabaseClient, type FakeSupabaseClient } from "@/test/fake-supabase";
import { withClockSkew } from "@/test/net";
import { logger } from "@/lib/logger";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fakeClient: any;
vi.mock("./client", () => ({ createClient: () => fakeClient }));

import { getPullDuplicateSkips, pullSyncTable } from "./sync-engine";

beforeEach(async () => {
  await resetTestDb();
  fakeClient = createFakeSupabaseClient() as FakeSupabaseClient;
});
afterEach(() => vi.restoreAllMocks());

const cae = (id: string, visita_id: string, last_modified: string) => ({
  id,
  visita_id,
  toma_numero: 1,
  prueba_codigo: "X",
  last_modified,
});

describe("pull tolerante a duplicados por clave lógica", () => {
  it("omite la fila duplicada, aplica las demás y avanza el watermark", async () => {
    await db.conv_cae_mediciones.add({
      ...cae("local-A", "v1", "2026-01-01T00:00:00.000Z"),
      sync_status: "synced",
    } as never);
    fakeClient.seedTable("conv_cae_mediciones", [
      cae("remote-B", "v1", "2026-02-01T00:00:00.000Z"), // misma (visita, toma) que local-A
      cae("remote-C", "v2", "2026-03-01T00:00:00.000Z"),
    ]);
    const errSpy = vi.spyOn(logger, "error");

    const pulled = await pullSyncTable(fakeClient, "conv_cae_mediciones", "conv_cae_mediciones");

    expect(pulled).toBe(1);
    expect(await db.conv_cae_mediciones.get("remote-C")).toBeDefined();
    expect(await db.conv_cae_mediciones.get("remote-B")).toBeUndefined();
    const meta = await db.sync_meta.get("conv_cae_mediciones");
    expect(meta?.last_pulled_at).toBe("2026-03-01T00:00:00.000Z");
    expect(meta?.last_pull_error).toBeNull();
    expect(errSpy.mock.calls.some((c) => String(c[1]).includes("remote-B"))).toBe(true);

    const skips = await getPullDuplicateSkips();
    expect(skips).toHaveLength(1);
    expect(skips[0]).toMatchObject({ table: "conv_cae_mediciones", count: 1 });
  });

  it("no cuenta dos veces la misma fila duplicada en pulls sucesivos", async () => {
    await db.conv_cae_mediciones.add({
      ...cae("local-A", "v1", "2026-01-01T00:00:00.000Z"),
      sync_status: "synced",
    } as never);
    fakeClient.seedTable("conv_cae_mediciones", [
      cae("remote-B", "v1", "2026-02-01T00:00:00.000Z"),
    ]);
    await pullSyncTable(fakeClient, "conv_cae_mediciones", "conv_cae_mediciones");
    await pullSyncTable(fakeClient, "conv_cae_mediciones", "conv_cae_mediciones");
    expect((await getPullDuplicateSkips())[0].count).toBe(1);
  });

  it("un error que NO es ConstraintError sigue abortando sin avanzar el watermark", async () => {
    fakeClient.seedTable("clientes", [
      { id: "c1", nombre_cliente: "X", nit: "1", last_modified: "2026-02-01T00:00:00.000Z" },
    ]);
    vi.spyOn(db.clientes, "put").mockRejectedValue(new Error("disco lleno"));

    await expect(pullSyncTable(fakeClient, "clientes", "clientes")).rejects.toThrow("disco lleno");
    expect((await db.sync_meta.get("clientes"))?.last_pulled_at).toBeUndefined();
  });
});

describe("watermark con hora del servidor", () => {
  it("usa el máximo last_modified recibido, no el reloj del cliente", async () => {
    fakeClient.seedTable("clientes", [
      { id: "c1", nombre_cliente: "A", nit: "1", last_modified: "2026-02-01T00:00:00.000Z" },
      { id: "c2", nombre_cliente: "B", nit: "2", last_modified: "2026-02-03T00:00:00.000Z" },
    ]);
    await withClockSkew(5 * 60 * 60 * 1000, () =>
      pullSyncTable(fakeClient, "clientes", "clientes")
    );
    expect((await db.sync_meta.get("clientes"))?.last_pulled_at).toBe("2026-02-03T00:00:00.000Z");
  });

  it("sin filas nuevas conserva el watermark anterior", async () => {
    await db.sync_meta.put({ table_name: "clientes", last_pulled_at: "2026-02-03T00:00:00.000Z" });
    await pullSyncTable(fakeClient, "clientes", "clientes");
    expect((await db.sync_meta.get("clientes"))?.last_pulled_at).toBe("2026-02-03T00:00:00.000Z");
  });

  it("trae filas con last_modified igual al watermark (gte) sin perderlas", async () => {
    await db.sync_meta.put({ table_name: "clientes", last_pulled_at: "2026-02-03T00:00:00.000Z" });
    fakeClient.seedTable("clientes", [
      { id: "c9", nombre_cliente: "mismo ts", nit: "9", last_modified: "2026-02-03T00:00:00.000Z" },
    ]);
    expect(await pullSyncTable(fakeClient, "clientes", "clientes")).toBe(1);
    expect(await db.clientes.get("c9")).toBeDefined();
  });
});
