import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { MOTIVO_TECNICA_DISTINTA_3A7 } from "@/lib/equipos/periapical/informe-secciones";

vi.mock("@/components/role-provider", () => ({
  useRole: () => ({ role: { usuarioId: "u1", cargo: "tecnico", nombre: "Tec" } }),
}));
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/lib/supabase/sync-engine", async () =>
  (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
);
vi.mock("@/lib/equipos/raysafe-archivo", () => ({ parseRaysafeFile: vi.fn() }));

import { PeriGrupoBModulo } from "./peri-grupo-b-modulo";

const AHORA = "2026-01-01T00:00:00.000Z";

describe("PeriGrupoBModulo — 3.A.7 técnica distinta", () => {
  beforeEach(async () => {
    await resetTestDb();
  });
  afterEach(() => cleanup());

  it("muestra el motivo compartido MOTIVO_TECNICA_DISTINTA_3A7", async () => {
    const { visita } = await seedGraph({
      estadoVisita: "en_progreso",
      tecnicoId: "u1",
      tipoEquipo: "PERIAPICAL",
    });
    const visitaId = visita!.id!;
    await db.peri_valores_base.add({
      id: visita!.equipo_id!,
      equipo_id: visita!.equipo_id!,
      kerma_base_mgy: 2,
      tecnica_kv: 80,
      creado_en: AHORA,
      sync_status: "synced",
      last_modified: AHORA,
    });
    await db.conv_raysafe_setup.add({
      id: visitaId,
      visita_id: visitaId,
      distancia_foco_sensor_cm: 100,
      unidad_kerma: "mgy",
      creado_en: AHORA,
      sync_status: "synced",
      last_modified: AHORA,
    });
    const base = { kv_nominal: 70, mas_nominal: 4, ma_nominal: 8, tiempo_nominal_s: 0.5 };
    for (const n of [1, 2]) {
      await db.conv_raysafe_mediciones.add({
        id: `toma-${n}`,
        visita_id: visitaId,
        tipo_medicion: "principal",
        grupo_numero: 3,
        toma_numero: n,
        ...base,
        dosis_medida_mgy: 3,
        creado_en: AHORA,
        sync_status: "synced",
        last_modified: AHORA,
      });
    }
    render(<PeriGrupoBModulo visitaId={visitaId} />);
    await screen.findByText(/Volver al workspace/i);
    const region = await screen.findByRole("region", { name: "Resultado 3.A.7" });
    expect(await within(region).findByText(MOTIVO_TECNICA_DISTINTA_3A7)).toBeTruthy();
  });
});
