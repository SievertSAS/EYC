import { beforeEach, describe, expect, it, vi } from "vitest";

// getLogoBase64 hace fetch del logo — PNG mínimo.
vi.stubGlobal(
  "fetch",
  vi.fn().mockResolvedValue({
    ok: true,
    blob: async () =>
      new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" }),
  })
);
vi.mock("@/lib/supabase/storage", () => ({
  descargarEvidencia: vi.fn(async () => null),
}));

import { db } from "@/lib/db";
import type { Contacto, VisitaEjecucion } from "@/lib/db/types";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { pdfTextoOperadores } from "@/test/pdf-text";
import { generarPreInforme, resetLogoCache, resetMarcaAguaCache } from "./generar-pre-informe";
import { recopilarDatos as recopilarPeri } from "./adaptadores/periapical";

// ============================================================
//  #263 — los PDF imprimen los contactos ENLAZADOS a la visita (no el
//  primero del cliente por cargo), excluyen los borrados, y una visita local
//  sin enlaces (anterior a la 061) imprime lo mismo que antes.
// ============================================================

const S = { sync_status: "synced" as const, last_modified: "2026-01-01T00:00:00Z" };

beforeEach(async () => {
  await resetTestDb();
  resetLogoCache();
  resetMarcaAguaCache();
});

async function sembrar(tipo: "CONVENCIONAL" | "PERIAPICAL", enlaces: Partial<VisitaEjecucion>) {
  const g = await seedGraph({ tipoEquipo: tipo });
  const c = (o: Partial<Contacto> & { id: string; nombre: string }): Contacto => ({
    cliente_id: g.cliente.id!,
    para_programar: false,
    ...S,
    ...o,
  });
  await db.contactos.bulkAdd([
    c({
      id: "c-0",
      nombre: "MEDICOBORRADO",
      cargo: "medico_responsable",
      deleted_at: "2026-01-02",
    }),
    c({ id: "c-1", nombre: "MEDICOUNO", cargo: "medico_responsable" }),
    c({ id: "c-2", nombre: "MEDICODOS", cargo: "medico_responsable" }),
    c({ id: "c-3", nombre: "RESPUNO", cargo: "responsable_visita", cedula: "111" }),
    c({ id: "c-4", nombre: "OPRUNO", cargo: "opr" }),
  ]);
  await db.visitas.update(g.visita!.id!, enlaces);
  return g;
}

async function textoConv(visitaId: string) {
  const blob = await generarPreInforme(visitaId);
  return pdfTextoOperadores(blob!);
}

describe("pre-informe CONVENCIONAL — contactos de la visita", () => {
  it("imprime el contacto enlazado aunque no sea el primero del cliente", async () => {
    const g = await sembrar("CONVENCIONAL", {
      contacto_medico_responsable_id: "c-2",
      contacto_responsable_visita_id: "c-3",
    });
    const t = await textoConv(g.visita!.id!);
    expect(t).toContain("MEDICODOS");
    expect(t).not.toContain("MEDICOUNO");
    expect(t).toContain("RESPUNO");
  });

  it("cargo vaciado (null) sale vacío, sin respaldo al contacto del cliente", async () => {
    const g = await sembrar("CONVENCIONAL", {
      contacto_medico_responsable_id: null,
      contacto_responsable_visita_id: null,
      contacto_opr_id: null,
    });
    const t = await textoConv(g.visita!.id!);
    expect(t).not.toContain("MEDICOUNO");
    expect(t).not.toContain("RESPUNO");
    expect(t).not.toContain("OPRUNO");
  });

  it("sin enlaces (visita local previa a la 061): regla de antes, sin borrados", async () => {
    const g = await sembrar("CONVENCIONAL", {});
    const t = await textoConv(g.visita!.id!);
    expect(t).toContain("MEDICOUNO");
    expect(t).not.toContain("MEDICOBORRADO");
    expect(t).toContain("RESPUNO");
  });

  it("contacto enlazado borrado no se imprime", async () => {
    const g = await sembrar("CONVENCIONAL", { contacto_medico_responsable_id: "c-0" });
    const t = await textoConv(g.visita!.id!);
    expect(t).not.toContain("MEDICOBORRADO");
    expect(t).not.toContain("MEDICOUNO");
  });
});

describe("adaptador PERIAPICAL — contactos de la visita", () => {
  it("usa los enlaces de la visita para cargos y responsable", async () => {
    const g = await sembrar("PERIAPICAL", {
      contacto_medico_responsable_id: "c-2",
      contacto_responsable_visita_id: null,
    });
    const d = await recopilarPeri(g.visita!.id!, g.equipo);
    expect(d.contactosVisita.medico_responsable?.nombre).toBe("MEDICODOS");
    expect(d.responsableVisita).toBeUndefined();
    expect(d.contactosVisita.responsable_visita).toBeUndefined();
    // Sin enlace local: regla de antes.
    expect(d.contactosVisita.opr?.nombre).toBe("OPRUNO");
    expect(d.contactos.map((c) => c.nombre)).not.toContain("MEDICOBORRADO");
  });
});
