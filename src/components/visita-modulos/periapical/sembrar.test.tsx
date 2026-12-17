import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { resetTestDb } from "@/test/db-reset";
import type { PeriColimacion } from "@/lib/equipos/periapical/db/types";

vi.mock("@/lib/supabase/sync-engine", async () =>
  (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
);

import { pushSingle } from "@/lib/supabase/sync-engine";
import { agregarIgnorandoDuplicado, sembrarFilaUnica, useSembrarUnaVez } from "./sembrar";

function fila(
  visitaId: string,
  extra: Partial<PeriColimacion> = {}
): PeriColimacion & { id: string } {
  return {
    id: visitaId,
    visita_id: visitaId,
    creado_en: "2026-01-01T00:00:00.000Z",
    sync_status: "pending",
    last_modified: "2026-01-01T00:00:00.000Z",
    ...extra,
  };
}

function Sembrador({ visitaId, debe = true }: { visitaId: string; debe?: boolean }) {
  useSembrarUnaVez(visitaId, debe, () => {
    void sembrarFilaUnica("peri_colimacion", fila(visitaId));
  });
  return null;
}

describe("sembrar — siembra idempotente de filas únicas", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.mocked(pushSingle).mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("StrictMode (doble montaje) deja exactamente 1 fila", async () => {
    render(
      <StrictMode>
        <Sembrador visitaId="v1" />
      </StrictMode>
    );
    await waitFor(async () => expect(await db.peri_colimacion.count()).toBe(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(await db.peri_colimacion.count()).toBe(1);
  });

  it("useSembrarUnaVez no corre si debe=false y corre otra vez al cambiar la clave", async () => {
    const { rerender } = render(<Sembrador visitaId="v1" debe={false} />);
    await new Promise((r) => setTimeout(r, 10));
    expect(await db.peri_colimacion.count()).toBe(0);
    rerender(<Sembrador visitaId="v1" />);
    await waitFor(async () => expect(await db.peri_colimacion.count()).toBe(1));
    rerender(<Sembrador visitaId="v2" />);
    await waitFor(async () => expect(await db.peri_colimacion.count()).toBe(2));
  });

  it("crea la fila y la empuja con pushSingle", async () => {
    await expect(sembrarFilaUnica("peri_colimacion", fila("v1"))).resolves.toBe("creada");
    expect(pushSingle).toHaveBeenCalledWith("peri_colimacion", "v1");
  });

  it("fila preexistente: devuelve 'existente', no la sobrescribe ni la re-empuja", async () => {
    await db.peri_colimacion.add(fila("v1", { diametro_campo_medido_cm: 7 }));
    await expect(
      sembrarFilaUnica("peri_colimacion", fila("v1", { diametro_campo_medido_cm: 99 }))
    ).resolves.toBe("existente");
    expect((await db.peri_colimacion.get("v1"))?.diametro_campo_medido_cm).toBe(7);
    expect(pushSingle).not.toHaveBeenCalled();
  });

  it("error distinto de ConstraintError: devuelve 'error' y registra peri:sembrar una vez", async () => {
    const spy = vi.spyOn(logger, "error").mockImplementation(() => {});
    vi.spyOn(db, "table").mockImplementation((() => ({
      add: () => Promise.reject(new Error("boom")),
    })) as unknown as typeof db.table);
    await expect(sembrarFilaUnica("peri_colimacion", fila("v1"))).resolves.toBe("error");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith("peri:sembrar", expect.any(String), expect.any(Error));
  });

  it("agregarIgnorandoDuplicado: crea nuevas, ignora duplicadas y reporta cada resultado", async () => {
    await db.peri_colimacion.add(fila("a"));
    const res = await agregarIgnorandoDuplicado("peri_colimacion", [fila("a"), fila("b")]);
    expect(res).toEqual(["existente", "creada"]);
    expect(await db.peri_colimacion.count()).toBe(2);
    expect(pushSingle).toHaveBeenCalledTimes(1);
    expect(pushSingle).toHaveBeenCalledWith("peri_colimacion", "b");
  });
});
