// #214 — con la visita aprobada o enviada el servidor rechaza los cambios de
// sus datos (migración 063). Aquí: (1) un rechazo así deja la fila en el
// dispositivo, "failed", con un mensaje claro; (2) al subir el cambio de
// estado que cierra la visita, sus datos pendientes suben ANTES, para que no
// los rechace el propio cierre.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { resetTestDb } from "@/test/db-reset";
import { createFakeSupabaseClient, type FakeSupabaseClient } from "@/test/fake-supabase";
import { withOnline } from "@/test/net";
import { MENSAJE_VISITA_CERRADA, TABLAS_DATOS_VISITA } from "./visita-cerrada";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fakeClient: any;
vi.mock("./client", () => ({ createClient: () => fakeClient }));

import { getErrorRecords, pushAllPending, pushSingle, retryRecord } from "./sync-engine";

const T0 = "2026-01-01T00:00:00.000Z";
const RLS = 'new row violates row-level security policy for table "conv_mediciones"';

beforeEach(async () => {
  await resetTestDb();
  fakeClient = createFakeSupabaseClient() as FakeSupabaseClient;
  fakeClient.simularVisitaCerrada(TABLAS_DATOS_VISITA);
  vi.spyOn(logger, "warn").mockImplementation(() => {});
  vi.spyOn(logger, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const visitaBase = { id: "v1", solicitud_id: "s1", tecnico_id: "u1", temperatura_c: 20 };

function servidorVisita(estado: string) {
  fakeClient.seedTable("visitas", [{ ...visitaBase, estado_visita: estado }]);
}

async function localVisita(estado: string, pendiente?: string[]) {
  await db.visitas.add({
    ...visitaBase,
    estado_visita: estado,
    sync_status: pendiente ? "pending" : "synced",
    last_modified: T0,
    ...(pendiente ? { campos_pendientes: pendiente } : {}),
  } as never);
}

async function medicionNueva(id = "m1") {
  await db.conv_mediciones.add({
    id,
    visita_id: "v1",
    punto_numero: 1,
    valor_medido: 3,
    sync_status: "pending",
    last_modified: T0,
  } as never);
}

const retry = (tabla: string, id: string) => db.sync_retry.get([tabla, id]);

describe("rechazo por visita cerrada (#214)", () => {
  it("edición por campos en una visita aprobada en el servidor: queda 'failed' con mensaje claro", async () => {
    servidorVisita("aprobada");
    fakeClient.seedTable("conv_raysafe_setup", [
      { id: "r1", visita_id: "v1", distancia_foco_detector_cm: 100 },
    ]);
    await db.conv_raysafe_setup.add({
      id: "r1",
      visita_id: "v1",
      distancia_foco_detector_cm: 110,
      sync_status: "pending",
      last_modified: T0,
      campos_pendientes: ["distancia_foco_detector_cm"],
    } as never);

    const res = await withOnline(() => pushAllPending());

    expect(res.errors).toBe(1);
    expect(await db.conv_raysafe_setup.get("r1")).toMatchObject({
      distancia_foco_detector_cm: 110,
      sync_status: "failed",
    });
    expect(await retry("conv_raysafe_setup", "r1")).toMatchObject({
      status: "failed",
      last_error_code: "42501",
      last_error: MENSAJE_VISITA_CERRADA,
    });
    expect(fakeClient.getServerRow("conv_raysafe_setup", "r1")).toMatchObject({
      distancia_foco_detector_cm: 100,
    });
  });

  it("fila nueva en una visita enviada: pushSingle no la sube y queda 'failed' con el mensaje", async () => {
    servidorVisita("enviada");
    await medicionNueva();

    expect(await withOnline(() => pushSingle("conv_mediciones", "m1"))).toBe(false);

    expect(await db.conv_mediciones.get("m1")).toMatchObject({ sync_status: "failed" });
    expect((await retry("conv_mediciones", "m1"))?.last_error).toBe(MENSAJE_VISITA_CERRADA);
    expect(fakeClient.getServerRows("conv_mediciones")).toHaveLength(0);
  });

  it("visitas: cambiar un campo de una visita cerrada (trigger) también da el mensaje claro", async () => {
    servidorVisita("aprobada");
    await db.visitas.add({
      ...visitaBase,
      temperatura_c: 25,
      estado_visita: "aprobada",
      sync_status: "pending",
      last_modified: T0,
      campos_pendientes: ["temperatura_c"],
    } as never);

    expect(await withOnline(() => pushSingle("visitas", "v1"))).toBe(false);

    expect(await db.visitas.get("v1")).toMatchObject({ temperatura_c: 25, sync_status: "failed" });
    expect(await retry("visitas", "v1")).toMatchObject({
      last_error_code: "42501",
      last_error: MENSAJE_VISITA_CERRADA,
    });
  });

  it("un 42501 con la visita abierta (otra causa) conserva el mensaje del servidor", async () => {
    servidorVisita("en_progreso");
    fakeClient.failOnCall("conv_mediciones", "upsert", 1, { code: "42501", message: RLS });
    await medicionNueva();

    await withOnline(() => pushSingle("conv_mediciones", "m1"));

    expect(await retry("conv_mediciones", "m1")).toMatchObject({
      status: "failed",
      last_error: RLS,
    });
  });

  it("si no se puede leer el estado de la visita, conserva el error original", async () => {
    servidorVisita("aprobada");
    fakeClient.failOnCall("visitas", "select", 1, { code: "500", message: "timeout" });
    await medicionNueva();

    await withOnline(() => pushSingle("conv_mediciones", "m1"));

    expect((await retry("conv_mediciones", "m1"))?.last_error).toBe(RLS);
  });

  it("la lista de Sincronización muestra el mensaje", async () => {
    servidorVisita("aprobada");
    await medicionNueva();
    await withOnline(() => pushSingle("conv_mediciones", "m1"));

    expect(await getErrorRecords()).toEqual([
      expect.objectContaining({ id: "m1", status: "failed", lastError: MENSAJE_VISITA_CERRADA }),
    ]);
  });

  it("tras reabrir la visita, el reintento manual sube la fila (no se pierde)", async () => {
    servidorVisita("aprobada");
    await medicionNueva();
    await withOnline(() => pushSingle("conv_mediciones", "m1"));
    fakeClient.patchServerRow("visitas", "v1", { estado_visita: "en_progreso" });

    await withOnline(() => retryRecord("conv_mediciones", "m1"));

    expect(await db.conv_mediciones.get("m1")).toMatchObject({ sync_status: "synced" });
    expect(fakeClient.getServerRow("conv_mediciones", "m1")).toMatchObject({ valor_medido: 3 });
  });
});

describe("orden: los datos pendientes suben antes del cierre de la visita (#214)", () => {
  it("pushSingle('visitas') de una visita aprobada sube primero sus datos pendientes", async () => {
    servidorVisita("en_revision");
    await localVisita("aprobada", ["estado_visita"]);
    await medicionNueva();

    expect(await withOnline(() => pushSingle("visitas", "v1"))).toBe(true);

    expect(fakeClient.getServerRow("conv_mediciones", "m1")).toMatchObject({ valor_medido: 3 });
    expect(fakeClient.getServerRow("visitas", "v1")).toMatchObject({ estado_visita: "aprobada" });
    expect(await db.conv_mediciones.get("m1")).toMatchObject({ sync_status: "synced" });
    expect(await db.visitas.get("v1")).toMatchObject({ sync_status: "synced" });
  });

  it("sync completo: aunque `visitas` va antes que los datos, la visita cerrada sube sus datos primero", async () => {
    servidorVisita("en_revision");
    await localVisita("aprobada", ["estado_visita"]);
    await medicionNueva();

    const res = await withOnline(() => pushAllPending());

    expect(res.errors).toBe(0);
    expect(fakeClient.getServerRow("conv_mediciones", "m1")).toBeDefined();
    expect(fakeClient.getServerRow("visitas", "v1")).toMatchObject({ estado_visita: "aprobada" });
  });

  it("marcar enviada (aprobada → enviada) también arrastra los datos pendientes", async () => {
    servidorVisita("en_revision");
    await localVisita("enviada", ["estado_visita"]);
    await medicionNueva();

    expect(await withOnline(() => pushSingle("visitas", "v1"))).toBe(true);

    expect(fakeClient.getServerRow("conv_mediciones", "m1")).toBeDefined();
  });

  it("un dato que falla de forma transitoria deja la visita sin cerrar en el servidor (reintenta)", async () => {
    servidorVisita("en_revision");
    fakeClient.failOnCall("conv_mediciones", "upsert", 1, { code: "500", message: "timeout" });
    await localVisita("aprobada", ["estado_visita"]);
    await medicionNueva();

    expect(await withOnline(() => pushSingle("visitas", "v1"))).toBe(false);

    expect(fakeClient.getServerRow("visitas", "v1")).toMatchObject({
      estado_visita: "en_revision",
    });
    expect(await db.visitas.get("v1")).toMatchObject({ sync_status: "pending" });
    expect(await retry("visitas", "v1")).toMatchObject({ status: "retrying" });
    expect(await db.conv_mediciones.get("m1")).toMatchObject({ sync_status: "pending" });
  });

  it("un dato con error permanente no bloquea el cierre (queda 'failed' a la vista)", async () => {
    servidorVisita("en_revision");
    fakeClient.failOnCall("conv_mediciones", "upsert", 1, { code: "23502", message: "null value" });
    await localVisita("aprobada", ["estado_visita"]);
    await medicionNueva();

    expect(await withOnline(() => pushSingle("visitas", "v1"))).toBe(true);

    expect(fakeClient.getServerRow("visitas", "v1")).toMatchObject({ estado_visita: "aprobada" });
    expect(await db.conv_mediciones.get("m1")).toMatchObject({ sync_status: "failed" });
  });

  it("una visita abierta no arrastra sus datos (cada uno sube por su cuenta)", async () => {
    servidorVisita("asignada");
    await localVisita("en_progreso", ["estado_visita"]);
    await medicionNueva();

    expect(await withOnline(() => pushSingle("visitas", "v1"))).toBe(true);

    expect(fakeClient.getServerRows("conv_mediciones")).toHaveLength(0);
    expect(await db.conv_mediciones.get("m1")).toMatchObject({ sync_status: "pending" });
  });

  it("solo arrastra los datos de ESA visita", async () => {
    servidorVisita("en_revision");
    await localVisita("aprobada", ["estado_visita"]);
    await db.conv_mediciones.add({
      id: "otra",
      visita_id: "v2",
      punto_numero: 1,
      sync_status: "pending",
      last_modified: T0,
    } as never);

    await withOnline(() => pushSingle("visitas", "v1"));

    expect(await db.conv_mediciones.get("otra")).toMatchObject({ sync_status: "pending" });
  });
});

describe("TABLAS_DATOS_VISITA", () => {
  it("coincide con las tablas que protege la migración 063 (y excluye maestras e informes)", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/063_visita_cerrada_solo_lectura.sql"),
      "utf8"
    );
    const bloque = sql.slice(sql.indexOf("obligatorias CONSTANT"), sql.indexOf("t TEXT;\nBEGIN"));
    const enMigracion = [...bloque.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    const sincronizadas = (await import("./sync-engine")).SYNC_TABLES.map(
      (t) => t.local
    ) as string[];

    expect([...TABLAS_DATOS_VISITA].sort()).toEqual(
      enMigracion.filter((t) => sincronizadas.includes(t)).sort()
    );
    for (const libre of [
      "visitas",
      "informes",
      "informe_versiones",
      "equipos",
      "conv_equipo_valores_base",
      "peri_valores_base",
    ]) {
      expect(TABLAS_DATOS_VISITA).not.toContain(libre);
    }
  });
});
