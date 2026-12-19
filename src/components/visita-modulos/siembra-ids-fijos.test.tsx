import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import type { TipoEquipo } from "@/lib/db/types";
import { idSemilla, type TablaSemilla } from "@/lib/supabase/semillas";

// ============================================================
//  Filas por defecto con ids fijos y marca de semilla (#275, PR 3).
//  El técnico asignado siembra como antes, pero cada fila sembrada tiene el
//  id determinista de su clave lógica (o id = visita_id si es fila única) y
//  queda marcada como semilla hasta que el usuario la edite.
// ============================================================

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/components/role-provider", () => ({
  useRole: () => ({ role: { usuarioId: "u-tecnico", nombre: "X", cargo: "tecnico" } }),
}));
vi.mock("@/lib/supabase/sync-engine", async () =>
  (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
);
vi.mock("@/lib/pdf/generar-pre-informe", () => ({
  generarPreInforme: vi.fn().mockResolvedValue(new Blob(["pdf"])),
}));

import { prepararSiembra } from "@/lib/supabase/sync-engine";
import { GrupoAModulo } from "./grupo-a-modulo";
import { GrupoBModulo } from "./grupo-b-modulo";
import { GrupoCModulo } from "./grupo-c-modulo";
import { GrupoDModulo } from "./grupo-d-modulo";
import { GrupoEModulo } from "./grupo-e-modulo";
import { PreInformeModulo } from "./pre-informe-modulo";
import { PeriGrupoAModulo } from "./periapical/peri-grupo-a-modulo";
import { PeriGrupoBModulo } from "./periapical/peri-grupo-b-modulo";
import { PeriGrupoCModulo } from "./periapical/peri-grupo-c-modulo";
import { PreInformePeriModulo } from "./periapical/pre-informe-peri-modulo";

type Modulo = ComponentType<{ visitaId: string }>;

const CASOS: Array<[string, Modulo, TipoEquipo, TablaSemilla[]]> = [
  ["GrupoA", GrupoAModulo, "CONVENCIONAL", ["conv_levantamiento_setup", "conv_inspeccion_items"]],
  ["GrupoB", GrupoBModulo, "CONVENCIONAL", ["conv_raysafe_setup", "conv_raysafe_mediciones"]],
  ["GrupoC", GrupoCModulo, "CONVENCIONAL", ["conv_cae_mediciones"]],
  ["GrupoD", GrupoDModulo, "CONVENCIONAL", ["conv_ddi_mediciones"]],
  [
    "GrupoE",
    GrupoEModulo,
    "CONVENCIONAL",
    ["conv_colimacion", "conv_resolucion", "conv_bajo_contraste", "conv_mtf"],
  ],
  ["PreInforme", PreInformeModulo, "CONVENCIONAL", ["conv_informe_secciones"]],
  [
    "PeriGrupoA",
    PeriGrupoAModulo,
    "PERIAPICAL",
    ["conv_levantamiento_setup", "conv_inspeccion_items"],
  ],
  ["PeriGrupoB", PeriGrupoBModulo, "PERIAPICAL", ["conv_raysafe_setup", "conv_raysafe_mediciones"]],
  ["PeriGrupoC", PeriGrupoCModulo, "PERIAPICAL", ["peri_colimacion", "peri_procesamiento"]],
  ["PreInformePeri", PreInformePeriModulo, "PERIAPICAL", ["conv_informe_secciones"]],
];

async function filasDe(tabla: string, visitaId: string): Promise<Record<string, unknown>[]> {
  return db.table(tabla).where("visita_id").equals(visitaId).toArray();
}

describe.each(CASOS)("%s — siembra con ids fijos", (_n, Modulo, tipo, tablas) => {
  beforeEach(async () => {
    await resetTestDb();
    vi.mocked(prepararSiembra).mockClear();
  });
  afterEach(() => cleanup());

  it("cada fila sembrada tiene el id determinista de su clave y queda marcada como semilla", async () => {
    const { visita } = await seedGraph({
      tipoEquipo: tipo,
      estadoVisita: "en_progreso",
      tecnicoId: "u-tecnico",
    });
    const visitaId = visita!.id!;
    render(<Modulo visitaId={visitaId} />);
    for (const t of tablas) {
      await waitFor(async () => expect((await filasDe(t, visitaId)).length).toBeGreaterThan(0));
    }
    await new Promise((r) => setTimeout(r, 100));

    for (const t of tablas) {
      const filas = await filasDe(t, visitaId);
      for (const f of filas) {
        expect(f.id).toBe(await idSemilla(t, f));
        expect(f.semilla_local).toBe(true);
      }
      expect(prepararSiembra).toHaveBeenCalledWith(t, visitaId);
    }
  });
});

describe("consulta previa al servidor desde el módulo", () => {
  beforeEach(async () => {
    await resetTestDb();
  });
  afterEach(() => cleanup());

  it("si el servidor ya tiene las tomas, el módulo no siembra: quedan las del servidor", async () => {
    const { visita } = await seedGraph({
      tipoEquipo: "CONVENCIONAL",
      estadoVisita: "en_progreso",
      tecnicoId: "u-tecnico",
    });
    const visitaId = visita!.id!;
    const remotas = [1, 2, 3].map((toma_numero) => ({
      id: `srv-${toma_numero}`,
      visita_id: visitaId,
      grupo: 1,
      toma_numero,
      kv_nominal: 81,
      sync_status: "synced" as const,
      last_modified: "2026-02-01T00:00:00.000Z",
    }));
    vi.mocked(prepararSiembra).mockImplementationOnce(async (tabla) => {
      await db.table(tabla).bulkPut(remotas);
      return remotas;
    });

    render(<GrupoDModulo visitaId={visitaId} />);
    await waitFor(async () =>
      expect((await filasDe("conv_ddi_mediciones", visitaId)).length).toBe(3)
    );
    await new Promise((r) => setTimeout(r, 100));

    const filas = await filasDe("conv_ddi_mediciones", visitaId);
    expect(filas.map((f) => f.id).sort()).toEqual(["srv-1", "srv-2", "srv-3"]);
    expect(filas.some((f) => f.semilla_local)).toBe(false);
  });
});

describe("precarga automática desde el equipo", () => {
  beforeEach(async () => {
    await resetTestDb();
  });
  afterEach(() => cleanup());

  it("la precarga de MTF no es una edición: la fila sigue marcada como semilla", async () => {
    const { visita } = await seedGraph({
      tipoEquipo: "CONVENCIONAL",
      estadoVisita: "en_progreso",
      tecnicoId: "u-tecnico",
    });
    const visitaId = visita!.id!;
    await db.conv_equipo_valores_base.add({
      id: visita!.equipo_id!,
      equipo_id: visita!.equipo_id!,
      mtf50_base_horizontal: 2.5,
      sync_status: "synced",
      last_modified: "2026-01-01T00:00:00.000Z",
    });

    render(<GrupoEModulo visitaId={visitaId} />);
    await waitFor(async () =>
      expect((await db.conv_mtf.get(visitaId))?.mtf50_base_horizontal).toBe(2.5)
    );
    expect((await db.conv_mtf.get(visitaId))?.semilla_local).toBe(true);
  });
});
