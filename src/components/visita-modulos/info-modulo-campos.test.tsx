import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";

// #275 PR 5: los datos de la visita que edita el técnico registran QUÉ campo
// cambió, así el push sube solo ese campo y no revierte el estado que haya
// puesto el coordinador (aprobación, devolución) en el servidor.

const useDb = vi.fn();
vi.mock("@/components/db-provider", () => ({ useDb: () => useDb() }));
vi.mock("@/components/role-provider", () => ({
  useRole: () => ({ role: "tecnico", cargo: "tecnico", usuarioId: "u1", nombre: "Tec" }),
}));
const pushSingle = vi.fn();
vi.mock("@/lib/supabase/sync-engine", () => ({
  pushSingle: (...args: unknown[]) => pushSingle(...args),
  updateAndSync: vi.fn().mockResolvedValue(undefined),
  deleteAndSync: vi.fn().mockResolvedValue(undefined),
}));

import { InfoModulo } from "./info-modulo";

describe("InfoModulo — campos de la visita editados", () => {
  beforeEach(async () => {
    await resetTestDb();
    pushSingle.mockClear();
    useDb.mockReturnValue({ isReady: true });
  });
  afterEach(() => cleanup());

  it("editar Observaciones registra solo ese campo como pendiente y dispara el push", async () => {
    const { visita } = await seedGraph();
    await db.visitas.update(visita!.id!, { sync_status: "synced" });
    render(<InfoModulo visitaId={visita!.id!} />);

    const etiqueta = await screen.findByText("Observaciones");
    const input = etiqueta.closest("div")!.parentElement!.querySelector("input, textarea")!;
    fireEvent.change(input, { target: { value: "sala ok" } });
    fireEvent.blur(input);

    await waitFor(async () => {
      const fresca = (await db.visitas.get(visita!.id!)) as unknown as Record<string, unknown>;
      expect(fresca).toMatchObject({
        observaciones: "sala ok",
        sync_status: "pending",
        campos_pendientes: ["observaciones"],
      });
    });
    expect(pushSingle).toHaveBeenCalledWith("visitas", visita!.id);
  });
});
