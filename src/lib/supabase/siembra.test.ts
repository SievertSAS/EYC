// PR 3 de #275 — helper compartido de siembra por defecto: ids fijos,
// marca de semilla, consulta previa al servidor y dos dispositivos.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { resetTestDb } from "@/test/db-reset";
import { createFakeSupabaseClient, type FakeSupabaseClient } from "@/test/fake-supabase";
import { withOffline, withOnline } from "@/test/net";
import { uuidV5 } from "@/lib/uuid";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let fakeClient: any;
vi.mock("./client", () => ({ createClient: () => fakeClient }));

import { pushAllPending } from "./sync-engine";
import { agregarFilas, sembrarPorDefecto } from "./siembra";

const T0 = "2026-01-01T00:00:00.000Z";
const ddi = (visita_id: string) =>
  [1, 2, 3].map((toma_numero) => ({
    visita_id,
    grupo: 1,
    toma_numero,
    kv_nominal: 70,
    creado_en: T0,
  }));

beforeEach(async () => {
  await resetTestDb();
  fakeClient = createFakeSupabaseClient() as FakeSupabaseClient;
});
afterEach(() => vi.restoreAllMocks());

describe("sembrarPorDefecto", () => {
  it("asigna ids deterministas (UUID v5 de tabla|visita|clave) y marca las filas como semilla", async () => {
    const res = await withOffline(() => sembrarPorDefecto("conv_ddi_mediciones", ddi("v1")));
    expect(res).toEqual(["creada", "creada", "creada"]);
    const esperado = await uuidV5("conv_ddi_mediciones|v1|1|2");
    const fila = await db.conv_ddi_mediciones.get(esperado);
    expect(fila).toMatchObject({ toma_numero: 2, sync_status: "pending", semilla_local: true });
  });

  it("tabla de una fila por visita: id = visita_id", async () => {
    await withOffline(() =>
      sembrarPorDefecto("conv_mtf", [{ visita_id: "v1", tecnica_kv: 70, creado_en: T0 }])
    );
    expect(await db.conv_mtf.get("v1")).toMatchObject({ tecnica_kv: 70, semilla_local: true });
  });

  it("dos montajes (o pestañas) no duplican: la segunda siembra devuelve 'existente'", async () => {
    await withOffline(() => sembrarPorDefecto("conv_ddi_mediciones", ddi("v1")));
    const res = await withOffline(() => sembrarPorDefecto("conv_ddi_mediciones", ddi("v1")));
    expect(res).toEqual(["existente", "existente", "existente"]);
    expect(await db.conv_ddi_mediciones.count()).toBe(3);
  });

  it("en línea con filas en el servidor: no siembra esas claves y las trae a Dexie", async () => {
    fakeClient.seedTable("conv_ddi_mediciones", [
      { id: "srv-1", visita_id: "v1", grupo: 1, toma_numero: 1, kv_nominal: 81 },
      { id: "srv-2", visita_id: "v1", grupo: 1, toma_numero: 2, kv_nominal: 82 },
      { id: "srv-3", visita_id: "v1", grupo: 1, toma_numero: 3, kv_nominal: 83 },
    ]);

    const res = await withOnline(() => sembrarPorDefecto("conv_ddi_mediciones", ddi("v1")));

    expect(res).toEqual(["existente", "existente", "existente"]);
    const locales = await db.conv_ddi_mediciones.toArray();
    expect(locales.map((f) => f.id).sort()).toEqual(["srv-1", "srv-2", "srv-3"]);
    expect(locales.every((f) => f.sync_status === "synced")).toBe(true);
    expect(fakeClient.callCount("conv_ddi_mediciones", "upsert")).toBe(0);
  });

  it("sin conexión siembra igual (con ids fijos)", async () => {
    fakeClient.seedTable("conv_ddi_mediciones", [
      { id: "srv-1", visita_id: "v1", grupo: 1, toma_numero: 1 },
    ]);
    const res = await withOffline(() => sembrarPorDefecto("conv_ddi_mediciones", ddi("v1")));
    expect(res).toEqual(["creada", "creada", "creada"]);
    expect(fakeClient.callCount("conv_ddi_mediciones", "select")).toBe(0);
  });

  it("dos dispositivos sin conexión siembran la misma visita: mismos ids y una sola copia en el servidor", async () => {
    // Dispositivo A (celular): siembra sin conexión y luego sincroniza.
    await withOffline(() => sembrarPorDefecto("conv_ddi_mediciones", ddi("v1")));
    const idsA = (await db.conv_ddi_mediciones.toArray()).map((f) => f.id).sort();
    await withOnline(() => pushAllPending());

    // Dispositivo B (PC): base local distinta, también sin conexión.
    await resetTestDb();
    await withOffline(() => sembrarPorDefecto("conv_ddi_mediciones", ddi("v1")));
    const idsB = (await db.conv_ddi_mediciones.toArray()).map((f) => f.id).sort();
    expect(idsB).toEqual(idsA);
    await withOnline(() => pushAllPending());

    const servidor = fakeClient.getServerRows("conv_ddi_mediciones");
    expect(servidor).toHaveLength(3);
    expect(servidor.map((f: { id: string }) => f.id).sort()).toEqual(idsA);
    for (const f of servidor) expect(f).not.toHaveProperty("semilla_local");
  });

  it("A midió y sincronizó; B sembró vacío sin conexión: el push de B no pisa lo medido", async () => {
    await withOffline(() => sembrarPorDefecto("conv_ddi_mediciones", ddi("v1")));
    const [primera] = await db.conv_ddi_mediciones.orderBy("toma_numero").toArray();
    await withOnline(() => pushAllPending());
    fakeClient.patchServerRow("conv_ddi_mediciones", primera.id!, { ei_medido: 1234 });

    await resetTestDb();
    await withOffline(() => sembrarPorDefecto("conv_ddi_mediciones", ddi("v1")));
    await withOnline(() => pushAllPending());

    expect(fakeClient.getServerRow("conv_ddi_mediciones", primera.id!)).toMatchObject({
      ei_medido: 1234,
    });
    expect(await db.conv_ddi_mediciones.get(primera.id!)).toMatchObject({
      ei_medido: 1234,
      sync_status: "synced",
    });
  });
});

describe("agregarFilas", () => {
  it("un error distinto de ConstraintError devuelve 'error' y se registra con la etiqueta dada", async () => {
    const spy = vi.spyOn(logger, "error").mockImplementation(() => {});
    vi.spyOn(db, "table").mockImplementation((() => ({
      add: () => Promise.reject(new Error("disco lleno")),
    })) as unknown as typeof db.table);
    const res = await agregarFilas("conv_mtf", [{ id: "v1", visita_id: "v1" }], {
      etiqueta: "x:y",
    });
    expect(res).toEqual(["error"]);
    expect(spy).toHaveBeenCalledWith("x:y", expect.any(String), expect.any(Error));
  });
});
