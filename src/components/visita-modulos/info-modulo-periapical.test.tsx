import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";

// ============================================================
//  #295 — Información General del periapical: selector Fijo/Portátil y
//  parámetros nominales de la consola, guardados en el equipo como en el
//  CONVENCIONAL. El legacy PERIAPICAL_PORTATIL se muestra como portátil.
// ============================================================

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

const GRUPO = "Parámetros nominales que muestra la consola";

describe("InfoModulo — periapical con tipo de instalación (#295)", () => {
  beforeEach(async () => {
    await resetTestDb();
    pushSingle.mockClear();
    useDb.mockReturnValue({ isReady: true });
  });
  afterEach(() => cleanup());

  it("PERIAPICAL: marcar portátil lo persiste en el equipo con sync pendiente", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "PERIAPICAL" });
    await db.equipos.update(equipo.id!, { sync_status: "synced" });
    render(<InfoModulo visitaId={visita!.id!} />);

    fireEvent.click(await screen.findByRole("radio", { name: "Portátil" }));

    await waitFor(async () => {
      const fresh = await db.equipos.get(equipo.id!);
      expect(fresh!.tipo_instalacion).toBe("portatil");
      expect(fresh!.sync_status).toBe("pending");
    });
    expect(pushSingle).toHaveBeenCalledWith("equipos", equipo.id);
  });

  it("PERIAPICAL: marcar un parámetro lo persiste en el equipo con sync pendiente", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "PERIAPICAL" });
    await db.equipos.update(equipo.id!, { sync_status: "synced" });
    render(<InfoModulo visitaId={visita!.id!} />);

    const grupo = await screen.findByRole("group", { name: GRUPO });
    fireEvent.click(within(grupo).getByRole("button", { name: "kV" }));

    await waitFor(async () => {
      const fresh = await db.equipos.get(equipo.id!);
      expect(fresh!.parametros_consola).toEqual(["kv"]);
      expect(fresh!.sync_status).toBe("pending");
    });
    expect(pushSingle).toHaveBeenCalledWith("equipos", equipo.id);
  });

  it("legacy PERIAPICAL_PORTATIL: se muestra portátil y, al editarlo, queda PERIAPICAL + portátil", async () => {
    const { visita, equipo } = await seedGraph({ tipoEquipo: "PERIAPICAL_PORTATIL" });
    render(<InfoModulo visitaId={visita!.id!} />);

    const portatil = await screen.findByRole("radio", { name: "Portátil" });
    expect(portatil.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("group", { name: GRUPO })).toBeTruthy();

    fireEvent.click(
      within(screen.getByRole("group", { name: GRUPO })).getByRole("button", { name: "kV" })
    );
    await waitFor(async () => {
      const fresh = await db.equipos.get(equipo.id!);
      expect(fresh!.tipo_equipo).toBe("PERIAPICAL");
      expect(fresh!.tipo_instalacion).toBe("portatil");
      expect(fresh!.parametros_consola).toEqual(["kv"]);
    });
  });

  it("visita cerrada (#271): selector y checklist deshabilitados", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "PERIAPICAL", estadoVisita: "aprobada" });
    render(<InfoModulo visitaId={visita!.id!} />);

    expect(await screen.findByRole("radio", { name: "Portátil" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Fijo" })).toBeDisabled();
    for (const b of within(screen.getByRole("group", { name: GRUPO })).getAllByRole("button")) {
      expect(b).toBeDisabled();
    }
  });
});
