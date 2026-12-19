import { beforeEach, describe, expect, it, vi } from "vitest";

// #275 PR 5: la categoría y las áreas flotantes que edita el técnico
// registran sus campos; el push sube solo esos (no revierte el estado de la
// visita que haya cambiado el coordinador).
const pushSingle = vi.fn().mockResolvedValue(true);
vi.mock("@/lib/supabase/sync-engine", () => ({
  pushSingle: (...args: unknown[]) => pushSingle(...args),
}));

import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { guardarCategoriaUbicacion, guardarUbicacionesFlotantes } from "./catalogo-service";

beforeEach(async () => {
  await resetTestDb();
  pushSingle.mockClear();
});

describe("catalogo-service — campos de la visita editados", () => {
  it("guardarCategoriaUbicacion registra solo los campos de ubicación", async () => {
    const { visita } = await seedGraph();
    await db.visitas.update(visita!.id!, { sync_status: "synced" });

    await guardarCategoriaUbicacion(visita!.id!, "fija");

    const fresca = (await db.visitas.get(visita!.id!)) as unknown as Record<string, unknown>;
    expect(fresca.sync_status).toBe("pending");
    expect([...(fresca.campos_pendientes as string[])].sort()).toEqual([
      "categoria_ubicacion",
      "ubicaciones_flotantes",
    ]);
    expect(pushSingle).toHaveBeenCalledWith("visitas", visita!.id);
  });

  it("guardarUbicacionesFlotantes acumula con lo ya pendiente", async () => {
    const { visita } = await seedGraph();
    await db.visitas.update(visita!.id!, { sync_status: "synced" });

    await guardarCategoriaUbicacion(visita!.id!, "flotante");
    await guardarUbicacionesFlotantes(visita!.id!, [{ nombre: "Sala 1" } as never]);

    const fresca = (await db.visitas.get(visita!.id!)) as unknown as Record<string, unknown>;
    expect([...(fresca.campos_pendientes as string[])].sort()).toEqual([
      "categoria_ubicacion",
      "ubicaciones_flotantes",
    ]);
  });
});
