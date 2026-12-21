import { describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { crearVisitaDesdeSolicitud } from "./visita-service";

// #263: la visita nace con sus contactos por cargo ya enlazados (misma regla
// que el backfill de la 061), así no depende de una búsqueda en vivo que
// cambie cuando el cliente agregue contactos.

beforeEach(async () => {
  await resetTestDb();
});

describe("crearVisitaDesdeSolicitud — contactos de la visita", () => {
  it("enlaza por cargo el contacto vivo de menor id del cliente y deja null donde no hay", async () => {
    const { cliente, equipo, solicitud } = await seedGraph({ conVisita: false });
    const base = { cliente_id: cliente.id!, para_programar: false };
    await db.contactos.bulkAdd([
      { ...base, id: "c-med-2", nombre: "Med 2", cargo: "medico_responsable" },
      { ...base, id: "c-med-1", nombre: "Med 1", cargo: "medico_responsable" },
      { ...base, id: "c-opr-0", nombre: "OPR", cargo: "opr", deleted_at: "2026-01-01" },
      { ...base, id: "c-resp", nombre: "Resp", cargo: "responsable_visita" },
      { id: "c-ajeno", cliente_id: "otro", nombre: "X", cargo: "tecnologo", para_programar: false },
    ]);

    const res = await crearVisitaDesdeSolicitud(solicitud!.id!, equipo.id!);
    expect(res.success).toBe(true);

    const visita = await db.visitas.get(res.visitaId!);
    expect(visita).toMatchObject({
      contacto_medico_responsable_id: "c-med-1",
      contacto_tecnologo_id: null,
      contacto_opr_id: null,
      contacto_responsable_visita_id: "c-resp",
    });
  });

  it("contactos agregados al cliente después no cambian la visita", async () => {
    const { cliente, equipo, solicitud } = await seedGraph({ conVisita: false });
    const res = await crearVisitaDesdeSolicitud(solicitud!.id!, equipo.id!);
    await db.contactos.add({
      id: "c-nuevo",
      cliente_id: cliente.id!,
      nombre: "Nuevo",
      cargo: "opr",
      para_programar: false,
    });

    const visita = await db.visitas.get(res.visitaId!);
    expect(visita?.contacto_opr_id).toBeNull();
  });
});
