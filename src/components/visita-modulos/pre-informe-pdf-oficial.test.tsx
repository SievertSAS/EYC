import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { makeRole } from "@/test/roles";
import { seedGraph, seedInforme } from "@/test/seed";
import type { EstadoVisita } from "@/lib/db/types";

// ============================================================
//  #271 — pre-informe CONV y PERI: con la visita aprobada o enviada no se
//  genera ningún PDF; se ofrece "Descargar PDF oficial" (archivo guardado).
//  En los demás estados sigue "Generar".
// ============================================================

vi.mock("@/components/role-provider", () => ({ useRole: () => makeRole("coordinador") }));
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/supabase/sync-engine", async () =>
  (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
);
const generarPreInforme = vi.fn();
vi.mock("@/lib/pdf/generar-pre-informe", () => ({
  generarPreInforme: (...a: unknown[]) => generarPreInforme(...a),
}));
vi.mock("@/lib/workflow/publicar-informe", () => ({ publicarVersionOficial: vi.fn() }));

import { PreInformeModulo } from "./pre-informe-modulo";
import { PreInformePeriModulo } from "./periapical/pre-informe-peri-modulo";

afterEach(cleanup);
beforeEach(async () => {
  await resetTestDb();
  generarPreInforme.mockReset();
});

const CASOS = [
  { tipo: "CONVENCIONAL", Modulo: PreInformeModulo, generar: /Generar Pre-Informe/i },
  { tipo: "PERIAPICAL", Modulo: PreInformePeriModulo, generar: /Generar informe/i },
] as const;

async function sembrar(tipo: "CONVENCIONAL" | "PERIAPICAL", estado: EstadoVisita, conPdf = true) {
  const { visita } = await seedGraph({ tipoEquipo: tipo, estadoVisita: estado });
  await seedInforme(visita!, { conPdf });
  return visita!.id!;
}

describe.each(CASOS)("pre-informe $tipo — PDF oficial (#271)", ({ tipo, Modulo, generar }) => {
  for (const estado of ["aprobada", "enviada"] as const) {
    it(`${estado}: muestra 'Descargar PDF oficial' y no 'Generar'`, async () => {
      const visitaId = await sembrar(tipo, estado);
      render(<Modulo visitaId={visitaId} />);

      expect(
        await screen.findByRole("button", { name: /Descargar PDF oficial/i })
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: generar })).toBeNull();
      expect(screen.getByText(/solo lectura/i)).toHaveTextContent(/PDF oficial/i);
      expect(screen.queryByText(/generar y descargar/i)).toBeNull();
      expect(generarPreInforme).not.toHaveBeenCalled();
    });
  }

  it("aprobada sin PDF publicado: 'PDF oficial pendiente', sin 'Generar'", async () => {
    const visitaId = await sembrar(tipo, "aprobada", false);
    render(<Modulo visitaId={visitaId} />);

    expect(await screen.findByText(/PDF oficial pendiente/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: generar })).toBeNull();
  });

  for (const estado of ["en_progreso", "en_revision"] as const) {
    it(`${estado}: sigue mostrando 'Generar' y no la descarga oficial`, async () => {
      const visitaId = await sembrar(tipo, estado, false);
      render(<Modulo visitaId={visitaId} />);

      expect(await screen.findByRole("button", { name: generar })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Descargar PDF oficial/i })).toBeNull();
    });
  }
});

// #214: con la visita aprobada o enviada el servidor rechaza cualquier escritura
// de sus datos; abrir el pre-informe no debe crear secciones por defecto (que
// quedarían "fallidas" en Sincronización). En progreso sigue sembrando.
describe.each(CASOS)(
  "pre-informe $tipo — no siembra con la visita cerrada (#214)",
  ({ tipo, Modulo }) => {
    const secciones = (visitaId: string) =>
      db.conv_informe_secciones.where("visita_id").equals(visitaId).count();

    for (const estado of ["aprobada", "enviada"] as const) {
      it(`${estado}: no crea secciones`, async () => {
        const visitaId = await sembrar(tipo, estado);
        render(<Modulo visitaId={visitaId} />);
        await screen.findByRole("button", { name: /Descargar PDF oficial/i });
        await new Promise((r) => setTimeout(r, 50));
        expect(await secciones(visitaId)).toBe(0);
      });
    }

    it("en progreso: sí crea las secciones", async () => {
      const { visita } = await seedGraph({ tipoEquipo: tipo, estadoVisita: "en_progreso" });
      render(<Modulo visitaId={visita!.id!} />);
      await vi.waitFor(async () => expect(await secciones(visita!.id!)).toBeGreaterThan(0));
    });
  }
);
