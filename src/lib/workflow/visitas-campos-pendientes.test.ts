import { describe, it, expect, beforeEach, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";

const pushSingle = vi.fn().mockResolvedValue(true);
vi.mock("@/lib/supabase/sync-engine", () => ({
  pushSingle: (...a: unknown[]) => pushSingle(...a),
}));
vi.mock("./informe-service", () => ({
  crearInformeDesdeVisita: vi.fn().mockResolvedValue({ id: "inf-1" }),
}));
vi.mock("./publicar-informe", () => ({
  publicarVersionOficial: vi.fn().mockResolvedValue({ success: true }),
}));

import { executeTransition } from "./visit-state-machine";
import { reprogramarVisita } from "./reprogramar-visita";
import { cancelarSolicitud } from "./cancelar-solicitud";

// #275 PR 5: los cambios de estado, la reprogramación y la cancelación suben
// solo los campos que tocan. Con la fila entera, aprobar o devolver desde un
// dispositivo con una copia vieja pisaba lo que el técnico ya había subido
// (observaciones, temperatura...).
async function sincronizada(visitaId: string) {
  await db.visitas.update(visitaId, { sync_status: "synced" });
  expect((await db.visitas.get(visitaId))?.campos_pendientes).toBeUndefined();
}
const pendientes = async (visitaId: string) =>
  [...((await db.visitas.get(visitaId))?.campos_pendientes as string[])].sort();

beforeEach(async () => {
  await resetTestDb();
  pushSingle.mockClear();
});

describe("escrituras de visitas registran solo sus campos (#275)", () => {
  it("devolver: solo estado, observaciones de revisión y fecha de devolución", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL", estadoVisita: "en_revision" });
    await sincronizada(visita!.id!);

    const r = await executeTransition(visita!.id!, "devolver", "coordinador", {
      observaciones_revision: "Revisar 2.4",
    });

    expect(r.success).toBe(true);
    expect(await pendientes(visita!.id!)).toEqual([
      "devuelto_en",
      "estado_visita",
      "observaciones_revision",
    ]);
  });

  it("reprogramar: solo fecha, técnico y traza de la reprogramación", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await sincronizada(visita!.id!);

    const r = await reprogramarVisita(visita!.id!, {
      fechaVisita: "2026-09-15",
      tecnicoId: "tec-nuevo",
      motivo: "El cliente pidió otra fecha",
      usuarioId: "prog-1",
    });

    expect(r.success).toBe(true);
    expect(await pendientes(visita!.id!)).toEqual([
      "fecha_visita",
      "reprogramacion_motivo",
      "reprogramada_en",
      "reprogramada_por_id",
      "tecnico_id",
    ]);
  });

  it("cancelar la solicitud: la visita asignada sube solo deleted_at", async () => {
    const { visita, solicitud } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    await sincronizada(visita!.id!);

    const r = await cancelarSolicitud(solicitud!.id!, {
      motivo: "duplicada",
      usuarioId: "coord-1",
    });

    expect(r.success).toBe(true);
    expect(await pendientes(visita!.id!)).toEqual(["deleted_at"]);
  });
});
