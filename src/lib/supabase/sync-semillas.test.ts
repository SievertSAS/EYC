// PR 3 de #275 — filas sembradas por defecto: "crear si no existe", nunca
// pisar datos del servidor, adoptar filas heredadas y reemplazar semillas
// locales que chocan con filas remotas en el pull.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { createFakeSupabaseClient, type FakeSupabaseClient } from "@/test/fake-supabase";
import { withOffline, withOnline } from "@/test/net";
import { logger } from "@/lib/logger";
import { CAMPO_SEMILLA, idSemilla } from "./semillas";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fakeClient: any;
vi.mock("./client", () => ({ createClient: () => fakeClient }));

import {
  getErrorRecords,
  getFailingPullTables,
  getPullDuplicateSkips,
  prepareForRemote,
  prepararSiembra,
  pullSyncTable,
  pushAllPending,
  pushSingle,
  updateAndSync,
} from "./sync-engine";

const T0 = "2026-01-01T00:00:00.000Z";

beforeEach(async () => {
  await resetTestDb();
  fakeClient = createFakeSupabaseClient() as FakeSupabaseClient;
});
afterEach(() => vi.restoreAllMocks());

async function tomaSemilla(visita_id: string, toma_numero: number, extra = {}) {
  const fila = { visita_id, toma_numero, prueba_codigo: "2.6", ...extra };
  return {
    ...fila,
    id: await idSemilla("conv_cae_mediciones", fila),
    creado_en: T0,
    sync_status: "pending" as const,
    last_modified: T0,
    [CAMPO_SEMILLA]: true,
  };
}

describe("marca de semilla: solo local", () => {
  it("prepareForRemote nunca envía semilla_local", () => {
    const data = prepareForRemote({ id: "x", visita_id: "v1", semilla_local: true }, "conv_mtf");
    expect(data).not.toHaveProperty("semilla_local");
    expect(data).toMatchObject({ id: "x", visita_id: "v1" });
  });

  it("updateAndSync (edición del usuario) borra la marca", async () => {
    await db.conv_mtf.add({
      id: "v1",
      visita_id: "v1",
      sync_status: "pending",
      last_modified: T0,
      semilla_local: true,
    } as never);
    await withOffline(() => updateAndSync("conv_mtf", "v1", { tecnica_kv: 80 }));
    const fila = await db.conv_mtf.get("v1");
    expect(fila?.tecnica_kv).toBe(80);
    expect(fila).not.toHaveProperty("semilla_local");
  });

  it("updateAndSync con conservarSemilla (precarga automática) mantiene la marca", async () => {
    await db.conv_mtf.add({
      id: "v1",
      visita_id: "v1",
      sync_status: "pending",
      last_modified: T0,
      semilla_local: true,
    } as never);
    await withOffline(() =>
      updateAndSync("conv_mtf", "v1", { tecnica_kv: 80 }, { conservarSemilla: true })
    );
    expect((await db.conv_mtf.get("v1")) as unknown as Record<string, unknown>).toMatchObject({
      tecnica_kv: 80,
      semilla_local: true,
    });
  });

  it("la marca no llega al payload del servidor (push de semilla)", async () => {
    const fila = await tomaSemilla("v1", 1);
    await db.conv_cae_mediciones.add(fila as never);
    await withOnline(() => pushSingle("conv_cae_mediciones", fila.id));
    const enviados = fakeClient.upsertCalls.flatMap((c: { rows: unknown[] }) => c.rows);
    expect(enviados.length).toBeGreaterThan(0);
    for (const r of enviados) expect(r).not.toHaveProperty("semilla_local");
  });
});

describe("push de semilla = crear si no existe", () => {
  it("servidor vacío: inserta con ignoreDuplicates y la copia local queda sincronizada sin marca", async () => {
    const fila = await tomaSemilla("v1", 1);
    await db.conv_cae_mediciones.add(fila as never);

    await withOnline(() => pushSingle("conv_cae_mediciones", fila.id));

    expect(fakeClient.getServerRow("conv_cae_mediciones", fila.id)).toMatchObject({
      toma_numero: 1,
    });
    expect(fakeClient.upsertCalls[0].opts).toMatchObject({
      onConflict: "id",
      ignoreDuplicates: true,
    });
    const local = (await db.conv_cae_mediciones.get(fila.id)) as unknown as Record<string, unknown>;
    expect(local.sync_status).toBe("synced");
    expect(local).not.toHaveProperty("semilla_local");
  });

  it("semilla vacía sin conexión vs servidor con datos medidos (mismo id): no pisa y adopta", async () => {
    const fila = await tomaSemilla("v1", 1);
    fakeClient.seedTable("conv_cae_mediciones", [
      {
        id: fila.id,
        visita_id: "v1",
        toma_numero: 1,
        prueba_codigo: "2.6",
        kerma_medido: 4.2,
        last_modified: "2026-02-01T00:00:00.000Z",
      },
    ]);
    await withOffline(() => db.conv_cae_mediciones.add(fila as never));

    await withOnline(() => pushAllPending());

    expect(fakeClient.getServerRow("conv_cae_mediciones", fila.id)).toMatchObject({
      kerma_medido: 4.2,
    });
    expect(fakeClient.getServerRows("conv_cae_mediciones")).toHaveLength(1);
    const local = (await db.conv_cae_mediciones.get(fila.id)) as unknown as Record<string, unknown>;
    expect(local).toMatchObject({ kerma_medido: 4.2, sync_status: "synced" });
    expect(local).not.toHaveProperty("semilla_local");
  });

  it("filas heredadas con id aleatorio en el servidor: no inserta y adopta la del servidor", async () => {
    const fila = await tomaSemilla("v1", 2);
    fakeClient.seedTable("conv_cae_mediciones", [
      {
        id: "legacy-2",
        visita_id: "v1",
        toma_numero: 2,
        prueba_codigo: "2.6",
        kerma_medido: 9,
        last_modified: "2026-02-01T00:00:00.000Z",
      },
      {
        id: "legacy-borrada",
        visita_id: "v1",
        toma_numero: 3,
        prueba_codigo: "2.6",
        deleted_at: "2026-02-02T00:00:00.000Z",
      },
    ]);
    await db.conv_cae_mediciones.add(fila as never);

    await withOnline(() => pushSingle("conv_cae_mediciones", fila.id));

    expect(fakeClient.getServerRows("conv_cae_mediciones")).toHaveLength(2);
    expect(fakeClient.callCount("conv_cae_mediciones", "upsert")).toBe(0);
    expect(await db.conv_cae_mediciones.get(fila.id)).toBeUndefined();
    expect(await db.conv_cae_mediciones.get("legacy-2")).toMatchObject({
      kerma_medido: 9,
      sync_status: "synced",
    });
  });

  it("fila única con 23505 (UNIQUE(visita_id) con id heredado): adopta, no queda failed", async () => {
    fakeClient.setUniqueKey("conv_mtf", ["visita_id"]);
    fakeClient.seedTable("conv_mtf", [
      {
        id: "legacy-mtf",
        visita_id: "v1",
        tecnica_kv: 70,
        last_modified: "2026-02-01T00:00:00.000Z",
      },
    ]);
    await db.conv_mtf.add({
      id: "v1",
      visita_id: "v1",
      sync_status: "pending",
      last_modified: T0,
      semilla_local: true,
    } as never);

    await withOnline(() => pushAllPending());

    expect(fakeClient.getServerRows("conv_mtf")).toHaveLength(1);
    expect(await db.conv_mtf.get("v1")).toBeUndefined();
    expect(await db.conv_mtf.get("legacy-mtf")).toMatchObject({
      tecnica_kv: 70,
      sync_status: "synced",
    });
    expect(await db.sync_retry.get(["conv_mtf", "v1"])).toBeUndefined();
  });

  it("una fila EDITADA (sin marca) sigue con el upsert normal", async () => {
    fakeClient.seedTable("conv_mtf", [{ id: "v1", visita_id: "v1", tecnica_kv: 70 }]);
    await db.conv_mtf.add({
      id: "v1",
      visita_id: "v1",
      tecnica_kv: 90,
      sync_status: "pending",
      last_modified: T0,
    } as never);

    await withOnline(() => pushSingle("conv_mtf", "v1"));

    expect(fakeClient.getServerRow("conv_mtf", "v1")).toMatchObject({ tecnica_kv: 90 });
    expect(fakeClient.upsertCalls[0].opts).toEqual({ onConflict: "id" });
  });

  it("un error que no es 23505 deja la semilla pendiente para reintento", async () => {
    const fila = await tomaSemilla("v1", 1);
    await db.conv_cae_mediciones.add(fila as never);
    fakeClient.failOnCall("conv_cae_mediciones", "upsert", 1, { message: "boom", code: "500" });
    vi.spyOn(logger, "warn").mockImplementation(() => {});

    await withOnline(() => pushSingle("conv_cae_mediciones", fila.id));

    const local = (await db.conv_cae_mediciones.get(fila.id)) as unknown as Record<string, unknown>;
    expect(local).toMatchObject({ sync_status: "pending", semilla_local: true });
  });
});

describe("push de semilla: cambios locales mientras el push está en vuelo", () => {
  const semillaMtf = {
    id: "v1",
    visita_id: "v1",
    tecnica_kv: 70,
    sync_status: "pending",
    last_modified: T0,
    semilla_local: true,
  };

  it("la creó este dispositivo y llegó una precarga durante el push: no se pierde y luego sube normal", async () => {
    await db.conv_mtf.add(semillaMtf as never);
    fakeClient.onNextUpsert("conv_mtf", () =>
      db.conv_mtf.update("v1", {
        mtf50_base_horizontal: 2.5,
        last_modified: "2026-01-02T00:00:00.000Z",
      })
    );

    await withOnline(() => pushSingle("conv_mtf", "v1"));

    const local = (await db.conv_mtf.get("v1")) as unknown as Record<string, unknown>;
    expect(local).toMatchObject({ mtf50_base_horizontal: 2.5, sync_status: "pending" });
    expect(local).not.toHaveProperty("semilla_local");

    await withOnline(() => pushSingle("conv_mtf", "v1"));
    expect(fakeClient.getServerRow("conv_mtf", "v1")).toMatchObject({ mtf50_base_horizontal: 2.5 });
  });

  it("precarga con su propio push mientras el primero está en vuelo: no se pierde", async () => {
    await db.conv_mtf.add(semillaMtf as never);
    let segundo: Promise<boolean> | undefined;
    fakeClient.onNextUpsert("conv_mtf", async () => {
      // updateAndSync(..., { conservarSemilla: true }) dispara su propio pushSingle.
      await db.conv_mtf.update("v1", {
        mtf50_base_horizontal: 2.5,
        last_modified: "2026-01-02T00:00:00.000Z",
      });
      segundo = pushSingle("conv_mtf", "v1");
    });

    await withOnline(async () => {
      await pushSingle("conv_mtf", "v1");
      await segundo;
      await vi.waitFor(async () =>
        expect(await db.conv_mtf.get("v1")).toMatchObject({ sync_status: "synced" })
      );
    });

    expect(fakeClient.getServerRow("conv_mtf", "v1")).toMatchObject({ mtf50_base_horizontal: 2.5 });
    expect(await db.conv_mtf.get("v1")).toMatchObject({ mtf50_base_horizontal: 2.5 });
  });

  it("el servidor ya la tenía y el usuario editó durante el push: la edición no se pisa", async () => {
    fakeClient.seedTable("conv_mtf", [{ id: "v1", visita_id: "v1", tecnica_kv: 80 }]);
    await db.conv_mtf.add(semillaMtf as never);
    fakeClient.onNextUpsert("conv_mtf", async () => {
      await db.conv_mtf.update("v1", {
        tecnica_kv: 99,
        semilla_local: undefined,
        last_modified: "2026-01-02T00:00:00.000Z",
      } as never);
    });

    await withOnline(() => pushSingle("conv_mtf", "v1"));

    expect(await db.conv_mtf.get("v1")).toMatchObject({ tecnica_kv: 99, sync_status: "pending" });
    expect(fakeClient.getServerRow("conv_mtf", "v1")).toMatchObject({ tecnica_kv: 80 });
  });
});

describe("pull: colisión por clave lógica con una semilla local", () => {
  it("semilla sin editar → se reemplaza por la fila remota", async () => {
    const fila = await tomaSemilla("v1", 1);
    await db.conv_cae_mediciones.add(fila as never);
    fakeClient.seedTable("conv_cae_mediciones", [
      {
        id: "remota-1",
        visita_id: "v1",
        toma_numero: 1,
        prueba_codigo: "2.6",
        kerma_medido: 3,
        last_modified: "2026-02-01T00:00:00.000Z",
      },
    ]);

    const pulled = await pullSyncTable(fakeClient, "conv_cae_mediciones", "conv_cae_mediciones");

    expect(pulled).toBe(1);
    expect(await db.conv_cae_mediciones.get(fila.id)).toBeUndefined();
    expect(await db.conv_cae_mediciones.get("remota-1")).toMatchObject({
      kerma_medido: 3,
      sync_status: "synced",
    });
    expect(await getPullDuplicateSkips()).toHaveLength(0);
  });

  it("fila editada (sin marca) → se omite como en PR 1", async () => {
    const fila = { ...(await tomaSemilla("v1", 1)), kerma_medido: 5 } as Record<string, unknown>;
    delete fila.semilla_local;
    await db.conv_cae_mediciones.add(fila as never);
    fakeClient.seedTable("conv_cae_mediciones", [
      {
        id: "remota-1",
        visita_id: "v1",
        toma_numero: 1,
        prueba_codigo: "2.6",
        last_modified: "2026-02-01T00:00:00.000Z",
      },
    ]);
    vi.spyOn(logger, "error").mockImplementation(() => {});

    const pulled = await pullSyncTable(fakeClient, "conv_cae_mediciones", "conv_cae_mediciones");

    expect(pulled).toBe(0);
    expect(await db.conv_cae_mediciones.get(fila.id as string)).toMatchObject({ kerma_medido: 5 });
    expect(await db.conv_cae_mediciones.get("remota-1")).toBeUndefined();
    expect((await getPullDuplicateSkips())[0]).toMatchObject({
      table: "conv_cae_mediciones",
      count: 1,
    });
  });

  it("mismo id: una semilla pendiente se reemplaza por la fila remota (no es conflicto)", async () => {
    const fila = await tomaSemilla("v1", 1);
    await db.conv_cae_mediciones.add(fila as never);
    fakeClient.seedTable("conv_cae_mediciones", [
      {
        id: fila.id,
        visita_id: "v1",
        toma_numero: 1,
        prueba_codigo: "2.6",
        kerma_medido: 7,
        last_modified: "2026-02-01T00:00:00.000Z",
      },
    ]);

    await pullSyncTable(fakeClient, "conv_cae_mediciones", "conv_cae_mediciones");

    const local = (await db.conv_cae_mediciones.get(fila.id)) as unknown as Record<string, unknown>;
    expect(local).toMatchObject({ kerma_medido: 7, sync_status: "synced" });
    expect(local).not.toHaveProperty("semilla_local");
  });
});

describe("prepararSiembra: consulta previa al servidor", () => {
  it("en línea con filas en el servidor: las guarda en Dexie y las devuelve", async () => {
    fakeClient.seedTable("conv_cae_mediciones", [
      {
        id: "r1",
        visita_id: "v1",
        toma_numero: 1,
        prueba_codigo: "2.6",
        last_modified: "2026-02-01T00:00:00.000Z",
      },
      {
        id: "r-borrada",
        visita_id: "v1",
        toma_numero: 2,
        prueba_codigo: "2.6",
        deleted_at: "2026-02-02T00:00:00.000Z",
      },
      { id: "otra", visita_id: "v2", toma_numero: 1, prueba_codigo: "2.6" },
    ]);

    const remotas = await withOnline(() => prepararSiembra("conv_cae_mediciones", "v1"));

    expect(remotas.map((r) => r.id)).toEqual(["r1"]);
    expect(await db.conv_cae_mediciones.get("r1")).toMatchObject({ sync_status: "synced" });
    expect(await db.conv_cae_mediciones.get("otra")).toBeUndefined();
  });

  it("sin conexión: no consulta y devuelve []", async () => {
    fakeClient.seedTable("conv_cae_mediciones", [{ id: "r1", visita_id: "v1", toma_numero: 1 }]);
    const remotas = await withOffline(() => prepararSiembra("conv_cae_mediciones", "v1"));
    expect(remotas).toEqual([]);
    expect(fakeClient.callCount("conv_cae_mediciones", "select")).toBe(0);
  });

  it("si la consulta falla: registra el fallo y devuelve [] (se siembra igual)", async () => {
    fakeClient.failOnCall("conv_cae_mediciones", "select", 1, { message: "red caída" });
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const remotas = await withOnline(() => prepararSiembra("conv_cae_mediciones", "v1"));
    expect(remotas).toEqual([]);
    expect(warn).toHaveBeenCalledWith("sync:siembra", expect.any(String), expect.anything());
  });
});

describe("getFailingPullTables", () => {
  it("si sync_meta no se puede leer, devuelve [] y lo registra (sin catch vacío)", async () => {
    vi.spyOn(db.sync_meta, "toArray").mockRejectedValue(new Error("idb cerrada"));
    const spy = vi.spyOn(logger, "error").mockImplementation(() => {});
    await expect(getFailingPullTables()).resolves.toEqual([]);
    expect(spy).toHaveBeenCalledWith("sync:pull-error", expect.any(String), expect.any(Error));
  });
});

// PR 4 de #275 — el servidor tiene únicos parciales por clave lógica (060).
describe("servidor con único por clave lógica (060)", () => {
  const CLAVE_CAE = ["visita_id", "toma_numero"];
  const MENSAJE =
    "Ya existe en el servidor otra fila con la misma clave (toma 10) creada desde otro dispositivo; revisar en Sincronización.";

  async function filaUsuarioHeredada() {
    // Fila del usuario creada antes de PR 4 (id aleatorio), sin marca de semilla.
    await db.conv_cae_mediciones.add({
      id: "local-aleatoria",
      visita_id: "v1",
      toma_numero: 10,
      prueba_codigo: "2.6",
      kerma_medido: 4.2,
      creado_en: T0,
      sync_status: "pending",
      last_modified: T0,
    } as never);
  }
  function servidorConToma10() {
    fakeClient.setUniqueKey("conv_cae_mediciones", CLAVE_CAE, { soloActivas: true });
    fakeClient.seedTable("conv_cae_mediciones", [
      {
        id: "otro-dispositivo",
        visita_id: "v1",
        toma_numero: 10,
        prueba_codigo: "2.6",
        kerma_medido: 9,
      },
    ]);
  }

  it("fila del usuario con 23505: queda local, 'failed' y con mensaje claro (no se pierde)", async () => {
    servidorConToma10();
    await filaUsuarioHeredada();
    vi.spyOn(logger, "error").mockImplementation(() => {});
    vi.spyOn(logger, "warn").mockImplementation(() => {});

    const res = await withOnline(() => pushAllPending());

    expect(res.errors).toBe(1);
    expect(await db.conv_cae_mediciones.get("local-aleatoria")).toMatchObject({
      kerma_medido: 4.2,
      sync_status: "failed",
    });
    const retry = await db.sync_retry.get(["conv_cae_mediciones", "local-aleatoria"]);
    expect(retry).toMatchObject({
      status: "failed",
      last_error_code: "23505",
      last_error: MENSAJE,
    });
    expect(fakeClient.getServerRows("conv_cae_mediciones")).toHaveLength(1);
    expect(fakeClient.getServerRow("conv_cae_mediciones", "otro-dispositivo")).toMatchObject({
      kerma_medido: 9,
    });
  });

  it("pushSingle (guardado inmediato) también la deja 'failed' con el mismo mensaje", async () => {
    servidorConToma10();
    await filaUsuarioHeredada();
    vi.spyOn(logger, "warn").mockImplementation(() => {});

    expect(await withOnline(() => pushSingle("conv_cae_mediciones", "local-aleatoria"))).toBe(
      false
    );

    expect(await db.conv_cae_mediciones.get("local-aleatoria")).toMatchObject({
      sync_status: "failed",
    });
    expect((await db.sync_retry.get(["conv_cae_mediciones", "local-aleatoria"]))?.last_error).toBe(
      MENSAJE
    );
  });

  it("la lista de Sincronización muestra el mensaje del último error", async () => {
    servidorConToma10();
    await filaUsuarioHeredada();
    vi.spyOn(logger, "warn").mockImplementation(() => {});
    await withOnline(() => pushSingle("conv_cae_mediciones", "local-aleatoria"));

    const registros = await getErrorRecords();
    expect(registros).toEqual([
      expect.objectContaining({ id: "local-aleatoria", status: "failed", lastError: MENSAJE }),
    ]);
  });

  it("la clave de una fila borrada (deleted_at) en el servidor no bloquea la nueva", async () => {
    fakeClient.setUniqueKey("conv_cae_mediciones", CLAVE_CAE, { soloActivas: true });
    fakeClient.seedTable("conv_cae_mediciones", [
      { id: "borrada", visita_id: "v1", toma_numero: 10, deleted_at: "2026-02-01T00:00:00.000Z" },
    ]);
    await filaUsuarioHeredada();

    await withOnline(() => pushSingle("conv_cae_mediciones", "local-aleatoria"));

    expect(await db.conv_cae_mediciones.get("local-aleatoria")).toMatchObject({
      sync_status: "synced",
    });
    expect(fakeClient.getServerRows("conv_cae_mediciones")).toHaveLength(2);
  });

  it("semilla: si otra fila con la clave aparece entre la consulta y el upsert (23505), se adopta", async () => {
    fakeClient.setUniqueKey("conv_cae_mediciones", CLAVE_CAE, { soloActivas: true });
    fakeClient.seedTable("conv_cae_mediciones", []);
    const fila = await tomaSemilla("v1", 10);
    await db.conv_cae_mediciones.add(fila as never);
    // Otro dispositivo sube su toma 10 (id aleatorio heredado) justo antes del upsert.
    fakeClient.onNextUpsert("conv_cae_mediciones", () => {
      fakeClient.seedTable("conv_cae_mediciones", [
        {
          id: "legacy-10",
          visita_id: "v1",
          toma_numero: 10,
          prueba_codigo: "2.6",
          kerma_medido: 7,
        },
      ]);
    });

    await withOnline(() => pushAllPending());

    expect(await db.conv_cae_mediciones.get(fila.id)).toBeUndefined();
    expect(await db.conv_cae_mediciones.get("legacy-10")).toMatchObject({
      kerma_medido: 7,
      sync_status: "synced",
    });
    expect(await db.sync_retry.get(["conv_cae_mediciones", fila.id])).toBeUndefined();
    expect(fakeClient.getServerRows("conv_cae_mediciones")).toHaveLength(1);
  });
});
