// PR 5 de #275 — subir solo los campos cambiados: dos dispositivos del mismo
// técnico (celular + PC) que editan campos DISTINTOS de la misma fila no se
// pisan, y una edición pendiente del técnico no revierte el estado que puso
// el coordinador. Mismo campo editado en los dos: gana el último push (#38).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { createFakeSupabaseClient, type FakeSupabaseClient } from "@/test/fake-supabase";
import { withOffline } from "@/test/net";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fakeClient: any;
vi.mock("./client", () => ({ createClient: () => fakeClient }));

import { prepareForRemote, updateAndSync } from "./sync-engine";

const T0 = "2026-01-01T00:00:00.000Z";

beforeEach(async () => {
  await resetTestDb();
  fakeClient = createFakeSupabaseClient() as FakeSupabaseClient;
});
afterEach(() => vi.restoreAllMocks());

type Fila = Record<string, unknown>;

async function setupSincronizado(extra: Fila = {}) {
  await db.conv_raysafe_setup.add({
    id: "v1",
    visita_id: "v1",
    distancia_foco_detector_cm: 100,
    creado_en: T0,
    sync_status: "synced",
    last_modified: T0,
    ...extra,
  } as never);
}

const setup = async () => (await db.conv_raysafe_setup.get("v1")) as unknown as Fila;

describe("registro local de campos cambiados (campos_pendientes)", () => {
  it("prepareForRemote nunca envía campos_pendientes", () => {
    const data = prepareForRemote(
      { id: "x", visita_id: "v1", campos_pendientes: ["visita_id"] },
      "conv_raysafe_setup"
    );
    expect(data).not.toHaveProperty("campos_pendientes");
  });

  it("editar una fila sincronizada registra solo los campos del patch", async () => {
    await setupSincronizado();
    await withOffline(() =>
      updateAndSync("conv_raysafe_setup", "v1", { distancia_foco_detector_cm: 110 })
    );
    expect(await setup()).toMatchObject({
      sync_status: "pending",
      campos_pendientes: ["distancia_foco_detector_cm"],
    });
  });

  it("la marca interna de escritura explícita nunca queda guardada", async () => {
    await setupSincronizado();
    await withOffline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }));
    expect((await setup())._campos_explicitos).toBeUndefined();
  });

  it("ediciones sucesivas sin subir acumulan la unión de campos", async () => {
    await setupSincronizado();
    await withOffline(async () => {
      await updateAndSync("conv_raysafe_setup", "v1", { distancia_foco_detector_cm: 110 });
      await updateAndSync("conv_raysafe_setup", "v1", {
        modelo: "X2",
        distancia_foco_detector_cm: 120,
      });
    });
    const campos = (await setup()).campos_pendientes as string[];
    expect([...campos].sort()).toEqual(["distancia_foco_detector_cm", "modelo"]);
  });

  it("no registra campos de sincronización ni solo-locales", async () => {
    await setupSincronizado();
    await withOffline(() =>
      updateAndSync("conv_raysafe_setup", "v1", {
        modelo: "X2",
        sync_status: "pending",
        last_modified: "2026-02-01T00:00:00.000Z",
        creado_en: T0,
        semilla_local: undefined,
        archivo_raysafe_blob: new Blob(["x"]),
        campos_pendientes: ["otro"],
      })
    );
    expect((await setup()).campos_pendientes).toEqual(["modelo"]);
  });

  it("una fila creada localmente y aún no subida queda como subida completa ('*')", async () => {
    await setupSincronizado({ sync_status: "pending" });
    await withOffline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }));
    expect((await setup()).campos_pendientes).toBe("*");
  });

  it("una escritura directa que marca pending sin updateAndSync pasa a subida completa", async () => {
    await setupSincronizado();
    await withOffline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }));
    await db.conv_raysafe_setup.update("v1", {
      distancia_foco_detector_cm: 130,
      sync_status: "pending",
      last_modified: new Date().toISOString(),
    } as never);
    expect((await setup()).campos_pendientes).toBe("*");
  });

  it("una escritura directa a una fila sin registro no agrega el campo", async () => {
    await setupSincronizado();
    await db.conv_raysafe_setup.update("v1", { modelo: "X2", sync_status: "pending" } as never);
    expect(await setup()).not.toHaveProperty("campos_pendientes");
  });

  it("al quedar synced se borra el registro de campos", async () => {
    await setupSincronizado();
    await withOffline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }));
    await db.conv_raysafe_setup.update("v1", { sync_status: "synced" } as never);
    expect((await setup()).campos_pendientes).toBeUndefined();
  });

  it("un put que reemplaza la fila pendiente sin campos queda como subida completa", async () => {
    await setupSincronizado();
    await withOffline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }));
    const actual = await setup();
    const { campos_pendientes: _c, ...sinCampos } = actual;
    await db.conv_raysafe_setup.put({ ...sinCampos, modelo: "X3" } as never);
    expect(await setup()).not.toHaveProperty("campos_pendientes");
  });
});
