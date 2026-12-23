import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import type { EstadoVisita } from "@/lib/db/types";

// ============================================================
//  #271 — Información General es de solo lectura con la visita aprobada o
//  enviada (como las pruebas y el pre-informe). En revisión no cambia.
// ============================================================

const useDb = vi.fn();
vi.mock("@/components/db-provider", () => ({ useDb: () => useDb() }));
vi.mock("@/components/role-provider", () => ({
  useRole: () => ({ role: { cargo: "coordinador", usuarioId: "u1" } }),
}));
vi.mock("@/lib/supabase/sync-engine", () => ({
  pushSingle: vi.fn().mockResolvedValue(true),
  updateAndSync: vi.fn().mockResolvedValue(undefined),
  deleteAndSync: vi.fn().mockResolvedValue(undefined),
}));
const irAModulo = vi.fn();
vi.mock("@/lib/modulo-nav", () => ({ irAModulo: (...a: unknown[]) => irAModulo(...a) }));

import { InfoModulo } from "./info-modulo";

/** Input del campo con esa etiqueta (EditableField: <p>label</p> + <input>). */
function campo(label: string) {
  const etiqueta = screen.getByText(label, { selector: "p" });
  return etiqueta.parentElement!.querySelector("input, select") as HTMLElement;
}

async function abrir(estado: EstadoVisita) {
  const g = await seedGraph({ estadoVisita: estado }); // cliente sin teléfono (completable)
  render(<InfoModulo visitaId={g.visita!.id!} />);
  await screen.findByText(/Volver al workspace/i);
  return g.visita!.id!;
}

describe("InfoModulo — solo lectura en visita cerrada (#271)", () => {
  beforeEach(async () => {
    await resetTestDb();
    irAModulo.mockClear();
    useDb.mockReturnValue({ isReady: true });
  });
  afterEach(() => cleanup());

  for (const estado of ["aprobada", "enviada"] as const) {
    it(`${estado}: aviso y todos los controles deshabilitados (incluido completar cliente/sede)`, async () => {
      await abrir(estado);

      expect(screen.getByTestId("aviso-info-solo-lectura")).toHaveTextContent(
        "Visita aprobada/enviada: solo lectura. Para corregir, reabre la visita (coordinador) o solicita ajustes."
      );
      const zona = screen.getByTestId("info-solo-lectura");
      const controles = zona.querySelectorAll("input, select, textarea, button");
      expect(controles.length).toBeGreaterThan(10);
      for (const c of controles) expect(c).toBeDisabled();
      // Campo de cliente vacío al cargar (#263: completable) → también bloqueado.
      expect(campo("Teléfono")).toBeDisabled();
      expect(campo("Fecha de Informe")).toBeDisabled();
    });

    it(`${estado}: 'Volver al workspace' sigue navegando`, async () => {
      const visitaId = await abrir(estado);
      const volver = screen.getByText(/Volver al workspace/i).closest("button, a")!;
      expect(volver).not.toBeDisabled();
      fireEvent.click(volver);
      expect(irAModulo).toHaveBeenCalledWith(visitaId);
    });
  }

  for (const estado of ["en_progreso", "en_revision"] as const) {
    it(`${estado}: sin aviso y los campos siguen editables`, async () => {
      await abrir(estado);

      expect(screen.queryByTestId("aviso-info-solo-lectura")).toBeNull();
      expect(campo("Teléfono")).not.toBeDisabled();
      expect(campo("Fecha de Informe")).not.toBeDisabled();
    });
  }
});
