import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { createFakeSupabaseClient, type FakeSupabaseClient } from "@/test/fake-supabase";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fakeClient: any;
vi.mock("./client", () => ({ createClient: () => fakeClient }));

import { SYNC_TABLES, deleteAndSync, pullSyncTable, pushAllPending } from "./sync-engine";

const PERI = ["peri_colimacion", "peri_procesamiento", "peri_valores_base"] as const;

describe("sync — registro de tablas PERIAPICAL", () => {
  it("las 3 tablas peri_* están en SYNC_TABLES después de sus padres (equipos, visitas)", () => {
    const orden = SYNC_TABLES.map((t) => t.local);
    for (const t of PERI) {
      expect(orden, t).toContain(t);
      expect(orden.indexOf(t), `${t} después de visitas`).toBeGreaterThan(orden.indexOf("visitas"));
      expect(orden.indexOf(t), `${t} después de equipos`).toBeGreaterThan(orden.indexOf("equipos"));
      expect(orden.indexOf(t), `${t} después de conv_evidencias`).toBeGreaterThan(
        orden.indexOf("conv_evidencias")
      );
    }
  });
});

describe("sync — round trip y borrado suave de peri_*", () => {
  beforeEach(async () => {
    await resetTestDb();
    fakeClient = createFakeSupabaseClient() as FakeSupabaseClient;
  });

  it("push sube la fila sin campos locales y el pull en otro dispositivo la baja igual", async () => {
    await db.peri_colimacion.add({
      id: "pc-1",
      visita_id: "vis-1",
      distancia_foco_piel_min_cm: 20,
      tecnica_kv: 60,
      diametro_campo_medido_cm: 5.5,
      sync_status: "pending",
      last_modified: "2026-01-01T00:00:00.000Z",
    });
    await db.peri_procesamiento.add({
      id: "pp-1",
      visita_id: "vis-1",
      resultado: "No_aplica",
      sync_status: "pending",
      last_modified: "2026-01-01T00:00:00.000Z",
    });
    await db.peri_valores_base.add({
      id: "pv-1",
      equipo_id: "eq-1",
      kerma_base_mgy: 1.2,
      tecnica_kv: 65,
      sync_status: "pending",
      last_modified: "2026-01-01T00:00:00.000Z",
    });

    await pushAllPending();

    const remote = fakeClient.getServerRow("peri_colimacion", "pc-1");
    expect(remote).toMatchObject({ id: "pc-1", visita_id: "vis-1", tecnica_kv: 60 });
    expect(remote).not.toHaveProperty("sync_status");
    expect((await db.peri_colimacion.get("pc-1"))?.sync_status).toBe("synced");
    expect((await db.peri_valores_base.get("pv-1"))?.sync_status).toBe("synced");

    // Otro dispositivo: Dexie vacío, mismo servidor.
    await resetTestDb();
    for (const t of PERI) await pullSyncTable(fakeClient, t, t);

    expect(await db.peri_colimacion.get("pc-1")).toMatchObject({
      visita_id: "vis-1",
      distancia_foco_piel_min_cm: 20,
      tecnica_kv: 60,
      diametro_campo_medido_cm: 5.5,
    });
    expect((await db.peri_procesamiento.get("pp-1"))?.resultado).toBe("No_aplica");
    expect(await db.peri_valores_base.get("pv-1")).toMatchObject({
      equipo_id: "eq-1",
      kerma_base_mgy: 1.2,
    });
  });

  it("el borrado suave viaja en el push y el otro dispositivo lo aplica en el pull", async () => {
    await db.peri_valores_base.put({
      id: "pv-del",
      equipo_id: "eq-1",
      kerma_base_mgy: 2,
      sync_status: "synced",
      last_modified: "2026-01-01T00:00:00.000Z",
    });

    await deleteAndSync("peri_valores_base", "pv-del");

    const remote = fakeClient.getServerRow("peri_valores_base", "pv-del");
    expect(remote?.deleted_at).toBeTruthy();
    expect((await db.peri_valores_base.get("pv-del"))?.deleted_at).toBeTruthy();

    // Otro dispositivo con la fila viva y más vieja que el servidor.
    await resetTestDb();
    await db.peri_valores_base.put({
      id: "pv-del",
      equipo_id: "eq-1",
      kerma_base_mgy: 2,
      sync_status: "synced",
      last_modified: "2025-01-01T00:00:00.000Z",
    });
    await pullSyncTable(fakeClient, "peri_valores_base", "peri_valores_base");
    await expect(db.peri_valores_base.get("pv-del")).resolves.toBeUndefined();
  });
});
