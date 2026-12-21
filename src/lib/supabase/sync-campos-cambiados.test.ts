// PR 5 de #275 — subir solo los campos cambiados: dos dispositivos del mismo
// técnico (celular + PC) que editan campos DISTINTOS de la misma fila no se
// pisan, y una edición pendiente del técnico no revierte el estado que puso
// el coordinador. Mismo campo editado en los dos: gana el último push (#38).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { createFakeSupabaseClient, type FakeSupabaseClient } from "@/test/fake-supabase";
import { withOffline, withOnline } from "@/test/net";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fakeClient: any;
vi.mock("./client", () => ({ createClient: () => fakeClient }));

import {
  prepareForRemote,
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

  it("marcar el push como fallido conserva la lista aunque la fila tenga campos array", async () => {
    await setupSincronizado({ tomas: [{ kv: 70 }], archivo_raysafe_blob: new Blob(["csv"]) });
    await withOffline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }));
    await db.conv_raysafe_setup.update("v1", { sync_status: "failed" } as never);
    expect((await setup()).campos_pendientes).toEqual(["modelo"]);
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

/** Fila del servidor + copia local sincronizada (el estado de partida típico). */
async function setupEnAmbos(server: Fila = {}) {
  fakeClient.seedTable("conv_raysafe_setup", [
    { id: "v1", visita_id: "v1", distancia_foco_detector_cm: 100, last_modified: T0, ...server },
  ]);
  await setupSincronizado();
}

describe("push de solo los campos cambiados", () => {
  it("una fila editada que ya existía en el servidor sube un update con solo esos campos", async () => {
    await setupEnAmbos();
    // Otro dispositivo cambió `modelo` en el servidor; este no lo sabe todavía.
    fakeClient.patchServerRow("conv_raysafe_setup", "v1", { modelo: "del-otro" });

    await withOnline(() =>
      updateAndSync("conv_raysafe_setup", "v1", { distancia_foco_detector_cm: 110 })
    );

    expect(fakeClient.updateCalls).toEqual([
      { table: "conv_raysafe_setup", patch: { distancia_foco_detector_cm: 110 } },
    ]);
    expect(fakeClient.callCount("conv_raysafe_setup", "upsert")).toBe(0);
    expect(fakeClient.getServerRow("conv_raysafe_setup", "v1")).toMatchObject({
      distancia_foco_detector_cm: 110,
      modelo: "del-otro",
    });
    const local = await setup();
    expect(local.sync_status).toBe("synced");
    expect(local.campos_pendientes).toBeUndefined();
  });

  it("si el update no toca ninguna fila (no está en el servidor) cae al upsert completo", async () => {
    await setupSincronizado();
    await withOnline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }));

    expect(fakeClient.updateCalls).toHaveLength(1);
    expect(fakeClient.upsertCalls).toHaveLength(1);
    expect(fakeClient.upsertCalls[0].rows[0]).toMatchObject({
      id: "v1",
      visita_id: "v1",
      distancia_foco_detector_cm: 100,
      modelo: "X2",
    });
    expect(await setup()).toMatchObject({ sync_status: "synced" });
  });

  it("una fila creada localmente ('*') sigue subiendo con upsert completo", async () => {
    await setupSincronizado({ sync_status: "pending" });
    await withOnline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }));
    expect(fakeClient.callCount("conv_raysafe_setup", "update")).toBe(0);
    expect(fakeClient.upsertCalls).toHaveLength(1);
  });

  it("un campo borrado localmente (undefined) no viaja en el update, igual que en el upsert", async () => {
    await setupEnAmbos({ modelo: "X1" });
    await withOffline(async () => {
      await updateAndSync("conv_raysafe_setup", "v1", { distancia_foco_detector_cm: 110 });
      await updateAndSync("conv_raysafe_setup", "v1", { modelo: undefined });
    });
    await withOnline(() => pushSingle("conv_raysafe_setup", "v1"));
    expect(fakeClient.updateCalls[0].patch).toEqual({ distancia_foco_detector_cm: 110 });
  });

  it("si solo cambiaron campos que no viajan, sube con upsert completo", async () => {
    await setupEnAmbos();
    await withOffline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: undefined }));
    await withOnline(() => pushSingle("conv_raysafe_setup", "v1"));
    expect(fakeClient.callCount("conv_raysafe_setup", "update")).toBe(0);
    expect(fakeClient.upsertCalls).toHaveLength(1);
  });

  it("una edición que llega durante el push no se pierde: queda pendiente con sus campos", async () => {
    await setupEnAmbos();
    await withOffline(() =>
      updateAndSync("conv_raysafe_setup", "v1", { distancia_foco_detector_cm: 110 })
    );
    fakeClient.onNextUpdate("conv_raysafe_setup", () =>
      withOffline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }))
    );

    await withOnline(() => pushSingle("conv_raysafe_setup", "v1"));

    const local = await setup();
    expect(local.sync_status).toBe("pending");
    expect([...(local.campos_pendientes as string[])].sort()).toEqual([
      "distancia_foco_detector_cm",
      "modelo",
    ]);
    await withOnline(() => pushSingle("conv_raysafe_setup", "v1"));
    expect(fakeClient.getServerRow("conv_raysafe_setup", "v1")).toMatchObject({
      distancia_foco_detector_cm: 110,
      modelo: "X2",
    });
    expect((await setup()).sync_status).toBe("synced");
  });

  it("un error del update se propaga como fallo de push (reintento) sin marcar synced", async () => {
    await setupEnAmbos();
    fakeClient.failOnCall("conv_raysafe_setup", "update", 1, { message: "boom", code: "500" });
    await withOnline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }));
    expect(await setup()).toMatchObject({ sync_status: "pending", campos_pendientes: ["modelo"] });
    expect(fakeClient.upsertCalls).toHaveLength(0);
  });

  it("el servidor estampa last_modified en el update: el pull incremental de otro equipo lo ve", async () => {
    fakeClient = createFakeSupabaseClient({ stampServerTimestamps: true });
    await setupEnAmbos();
    await withOnline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }));
    const servidor = fakeClient.getServerRow("conv_raysafe_setup", "v1");
    expect(String(servidor.last_modified) > T0).toBe(true);

    // Otro dispositivo con watermark T0 (vio la fila antes de esta edición).
    await resetTestDb();
    await setupSincronizado();
    await db.sync_meta.put({ table_name: "conv_raysafe_setup", last_pulled_at: T0 } as never);
    await pullSyncTable(fakeClient, "conv_raysafe_setup", "conv_raysafe_setup");
    expect(await setup()).toMatchObject({ modelo: "X2", sync_status: "synced" });
  });

  it("evidencias (blob a Storage) suben siempre con upsert completo", async () => {
    fakeClient.seedTable("conv_evidencias", [{ id: "e1", visita_id: "v1", descripcion: "a" }]);
    await db.conv_evidencias.add({
      id: "e1",
      visita_id: "v1",
      descripcion: "a",
      url_storage: "p/e1.jpg",
      sync_status: "synced",
      last_modified: T0,
    } as never);
    await withOnline(() => updateAndSync("conv_evidencias", "e1", { descripcion: "b" }));
    expect(fakeClient.callCount("conv_evidencias", "update")).toBe(0);
    expect(fakeClient.upsertCalls).toHaveLength(1);
  });

  it("pushAllPending (ciclo automático) también sube solo los campos cambiados", async () => {
    await setupEnAmbos();
    await withOffline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }));
    await withOnline(() => pushAllPending());
    expect(fakeClient.updateCalls).toEqual([
      { table: "conv_raysafe_setup", patch: { modelo: "X2" } },
    ]);
    expect((await setup()).sync_status).toBe("synced");
  });
});

describe("pull con campos pendientes: fusión por campo", () => {
  const remota = (extra: Fila = {}) => ({
    id: "v1",
    visita_id: "v1",
    distancia_foco_detector_cm: 100,
    modelo: "del-otro",
    last_modified: "2026-03-01T00:00:00.000Z",
    ...extra,
  });

  it("toma la fila remota y reaplica solo los campos pendientes locales", async () => {
    await setupSincronizado({ archivo_raysafe_blob: new Blob(["csv"]) });
    await withOffline(() =>
      updateAndSync("conv_raysafe_setup", "v1", { distancia_foco_detector_cm: 110 })
    );
    const antes = await setup();
    fakeClient.seedTable("conv_raysafe_setup", [remota()]);

    await pullSyncTable(fakeClient, "conv_raysafe_setup", "conv_raysafe_setup");

    const local = await setup();
    expect(local).toMatchObject({
      modelo: "del-otro",
      distancia_foco_detector_cm: 110,
      sync_status: "pending",
      campos_pendientes: ["distancia_foco_detector_cm"],
      last_modified: antes.last_modified,
    });
    expect(local.archivo_raysafe_blob).toBeDefined();
    expect(local._campos_explicitos).toBeUndefined();

    await withOnline(() => pushSingle("conv_raysafe_setup", "v1"));
    expect(fakeClient.getServerRow("conv_raysafe_setup", "v1")).toMatchObject({
      modelo: "del-otro",
      distancia_foco_detector_cm: 110,
    });
  });

  it("fila pendiente sin lista ('*'): la versión local gana entera, como siempre", async () => {
    await setupSincronizado({ sync_status: "pending" });
    await withOffline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "local" }));
    fakeClient.seedTable("conv_raysafe_setup", [remota()]);

    await pullSyncTable(fakeClient, "conv_raysafe_setup", "conv_raysafe_setup");

    expect(await setup()).toMatchObject({
      modelo: "local",
      distancia_foco_detector_cm: 100,
      sync_status: "pending",
      campos_pendientes: "*",
    });
  });

  it("una fila remota borrada no se fusiona: la edición local pendiente se conserva como siempre", async () => {
    await setupSincronizado();
    await withOffline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "local" }));
    fakeClient.seedTable("conv_raysafe_setup", [
      remota({ deleted_at: "2026-03-01T00:00:00.000Z" }),
    ]);

    await pullSyncTable(fakeClient, "conv_raysafe_setup", "conv_raysafe_setup");

    const local = await setup();
    expect(local).toMatchObject({ modelo: "local", sync_status: "pending" });
    expect(local.deleted_at).toBeUndefined();
  });
});

/**
 * "Cambia de dispositivo": guarda la base local actual de la tabla y carga la
 * del otro (cada dispositivo tiene su propia IndexedDB; el servidor es común).
 */
async function cambiarDispositivo(tabla: "conv_raysafe_setup", destino: Fila[]): Promise<Fila[]> {
  const origen = (await db.table(tabla).toArray()) as Fila[];
  await resetTestDb();
  if (destino.length > 0) await db.table(tabla).bulkPut(destino);
  return origen;
}

describe("dos dispositivos del mismo técnico (celular + PC)", () => {
  it("A edita un campo y B otro de la misma fila: el servidor queda con los dos", async () => {
    await setupEnAmbos();
    // Celular (A), sin conexión.
    await withOffline(() =>
      updateAndSync("conv_raysafe_setup", "v1", { distancia_foco_detector_cm: 110 })
    );
    // PC (B): su propia base, misma fila sincronizada; edita otro campo y sube.
    const baseA = await cambiarDispositivo("conv_raysafe_setup", []);
    await setupSincronizado();
    await withOnline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "X2" }));
    // Vuelve el celular y sincroniza.
    const baseB = await cambiarDispositivo("conv_raysafe_setup", baseA);
    await withOnline(() => pushAllPending());

    expect(fakeClient.getServerRow("conv_raysafe_setup", "v1")).toMatchObject({
      distancia_foco_detector_cm: 110,
      modelo: "X2",
    });
    expect(fakeClient.callCount("conv_raysafe_setup", "upsert")).toBe(0);

    // Tras el pull, los dos dispositivos ven ambos cambios.
    await pullSyncTable(fakeClient, "conv_raysafe_setup", "conv_raysafe_setup");
    expect(await setup()).toMatchObject({
      distancia_foco_detector_cm: 110,
      modelo: "X2",
      sync_status: "synced",
    });
    await cambiarDispositivo("conv_raysafe_setup", baseB);
    await pullSyncTable(fakeClient, "conv_raysafe_setup", "conv_raysafe_setup");
    expect(await setup()).toMatchObject({ distancia_foco_detector_cm: 110, modelo: "X2" });
  });

  it("mismo campo editado en los dos: gana el último push (fuera de alcance, #38)", async () => {
    await setupEnAmbos();
    await withOffline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "de-A" }));
    const baseA = await cambiarDispositivo("conv_raysafe_setup", []);
    await setupSincronizado();
    await withOnline(() => updateAndSync("conv_raysafe_setup", "v1", { modelo: "de-B" }));
    await cambiarDispositivo("conv_raysafe_setup", baseA);
    await withOnline(() => pushAllPending());

    expect(fakeClient.getServerRow("conv_raysafe_setup", "v1")).toMatchObject({ modelo: "de-A" });
  });
});

describe("visitas: una edición pendiente del técnico no revierte la aprobación", () => {
  const visitaServidor = {
    id: "vis1",
    solicitud_id: "s1",
    equipo_id: "e1",
    tecnico_id: "t1",
    estado_visita: "en_revision",
    observaciones: "",
    last_modified: T0,
  };
  const visitaLocal = async () => (await db.visitas.get("vis1")) as unknown as Fila;

  beforeEach(async () => {
    fakeClient.seedTable("visitas", [visitaServidor]);
    await db.visitas.add({ ...visitaServidor, sync_status: "synced" } as never);
  });

  it("coordinador aprueba; técnico edita observaciones sin conexión y sube: quedan las dos cosas", async () => {
    // Dispositivo del coordinador: aprueba (el servidor estampa la hora).
    fakeClient.patchServerRow("visitas", "vis1", {
      estado_visita: "aprobada",
      last_modified: "2026-02-01T00:00:00.000Z",
    });
    // Técnico sin conexión (su copia todavía dice en_revision).
    await withOffline(() => updateAndSync("visitas", "vis1", { observaciones: "sala ok" }));

    await withOnline(() => pushAllPending());

    expect(fakeClient.getServerRow("visitas", "vis1")).toMatchObject({
      estado_visita: "aprobada",
      observaciones: "sala ok",
    });
    await pullSyncTable(fakeClient, "visitas", "visitas");
    expect(await visitaLocal()).toMatchObject({
      estado_visita: "aprobada",
      observaciones: "sala ok",
      sync_status: "synced",
    });
  });

  it("si el pull llega antes que el push, la copia del técnico muestra ambas y sigue pendiente", async () => {
    fakeClient.patchServerRow("visitas", "vis1", {
      estado_visita: "aprobada",
      last_modified: "2026-02-01T00:00:00.000Z",
    });
    await withOffline(() => updateAndSync("visitas", "vis1", { observaciones: "sala ok" }));

    await pullSyncTable(fakeClient, "visitas", "visitas");
    expect(await visitaLocal()).toMatchObject({
      estado_visita: "aprobada",
      observaciones: "sala ok",
      sync_status: "pending",
    });

    await withOnline(() => pushAllPending());
    expect(fakeClient.getServerRow("visitas", "vis1")).toMatchObject({
      estado_visita: "aprobada",
      observaciones: "sala ok",
    });
  });
});
