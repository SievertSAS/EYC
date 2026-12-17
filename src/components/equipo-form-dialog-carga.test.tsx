import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { db } from "@/lib/db";
import type { Equipo } from "@/lib/db/types";
import { logger } from "@/lib/logger";
import { randomUUID } from "@/lib/uuid";
import { resetTestDb } from "@/test/db-reset";

vi.mock("@/lib/supabase/sync-engine", () => ({
  pushSingle: vi.fn(),
}));

import { EquipoFormDialog } from "./equipo-form-dialog";

// La carga de tubo/colimador/gantry/identificaciones al abrir es asíncrona.
// Si una lectura falla (o la base se cierra mientras está en vuelo), el error
// debe quedar registrado y no escaparse como promesa rechazada sin manejar.
describe("EquipoFormDialog — errores de la carga al abrir", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("registra con el logger si falla la lectura de las partes del equipo", async () => {
    const equipo: Equipo = {
      id: randomUUID(),
      ubicacion_id: "ubicacion-1",
      planilla_espacial: false,
    };
    await db.equipos.add(equipo);
    const fallo = new Error("lectura fallida");
    vi.spyOn(db.tubos, "where").mockImplementation(() => {
      throw fallo;
    });
    const error = vi.spyOn(logger, "error");

    render(
      <EquipoFormDialog
        open={true}
        onOpenChange={vi.fn()}
        ubicacionId="ubicacion-1"
        equipo={equipo}
        onSaved={vi.fn()}
      />
    );

    await waitFor(() =>
      expect(error).toHaveBeenCalledWith("equipo-form", expect.any(String), fallo)
    );
  });
});
