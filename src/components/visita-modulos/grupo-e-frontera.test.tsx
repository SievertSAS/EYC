import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { evaluarConceptoPrueba, type DatosEvalConv } from "@/lib/equipos/convencional/evaluacion";

// #268: en la frontera de coma flotante, el concepto que muestra la captura
// (grupo E) coincide con el del evaluador (evaluacion.ts).

const useDb = vi.fn();
vi.mock("@/components/db-provider", () => ({ useDb: () => useDb() }));
vi.mock("@/components/role-provider", () => ({
  useRole: () => ({
    role: { usuarioId: "u1", cargo: "tecnico", nombre: "Tec" },
    cargo: "tecnico",
    usuarioId: "u1",
    nombre: "Tec",
  }),
}));
vi.mock("@/lib/supabase/sync-engine", () => ({
  pushSingle: vi.fn(),
  prepararSiembra: vi.fn().mockResolvedValue([]),
  updateAndSync: vi.fn().mockResolvedValue(undefined),
  deleteAndSync: vi.fn().mockResolvedValue(undefined),
}));

import { GrupoEModulo } from "./grupo-e-modulo";

describe("GrupoEModulo — #268 frontera de coma flotante", () => {
  beforeEach(async () => {
    await resetTestDb();
    useDb.mockReturnValue({ isReady: true });
  });
  afterEach(() => cleanup());

  it("2.3: borde exactamente en 2 % (1.999999999999999, límite estricto) → No conforme, igual que el evaluador", async () => {
    const { visita } = await seedGraph({ estadoVisita: "en_progreso", tecnicoId: "u1" });
    const colimacion = {
      id: "col-1",
      visita_id: visita!.id!,
      sid_cm: 120,
      anodo_nominal: 20,
      anodo_medido: 22.4,
      catodo_nominal: 20,
      catodo_medido: 20,
      izquierda_nominal: 20,
      izquierda_medido: 20,
      derecha_nominal: 20,
      derecha_medido: 20,
      posicion_esfera: "Centro",
      sync_status: "synced" as const,
      last_modified: new Date().toISOString(),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await db.conv_colimacion.add(colimacion as any);

    const concepto = evaluarConceptoPrueba("2.3", {
      mediciones: [],
      inspeccion: [],
      elementos: [],
      raysafeMediciones: [],
      ddiMediciones: [],
      uniformidadDetector: [],
      cassettes: [],
      uniformidadCr: [],
      caeMediciones: [],
      colimacion,
    } as unknown as DatosEvalConv);
    expect(concepto).toBe("No_conforme");

    render(<GrupoEModulo visitaId={visita!.id!} />);
    // Fila del ánodo + total: ambas No conforme; las otras tres direcciones (0 %) y la esfera, Conforme.
    expect(await screen.findByText("Var %")).toBeInTheDocument();
    expect(screen.queryAllByText(/No conforme/)).toHaveLength(2);
  });
});
