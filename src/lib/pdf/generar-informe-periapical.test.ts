import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import type { EstadoVisita } from "@/lib/db/types";
import { CATALOGO_SECCIONES_PERI } from "@/lib/equipos/periapical/informe-secciones";
import { cargarAdaptadorPdf } from "./adaptadores-pdf";
import { generarInformePeriapical } from "./generar-informe-periapical";

const S = { sync_status: "synced" as const, last_modified: "2026-01-01T00:00:00Z" };

async function adaptador() {
  const a = await cargarAdaptadorPdf("PERIAPICAL");
  if (a?.formato !== "periapical") throw new Error("adaptador periapical no resuelto");
  return a;
}

/** Siembra una fila por sección del catálogo con el concepto/incluida dados. */
async function sembrarSecciones(
  visitaId: string,
  fila: { incluida: boolean; concepto?: "Conforme" | "No_favorable_no_ejecutada" }
) {
  await db.conv_informe_secciones.bulkAdd(
    CATALOGO_SECCIONES_PERI.map((c, i) => ({
      id: `s-${i}`,
      visita_id: visitaId,
      prueba_codigo: c.codigo,
      orden: i + 1,
      ...fila,
      ...S,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    })) as any
  );
}

beforeEach(async () => {
  await resetTestDb();
  vi.restoreAllMocks();
});

describe("generarInformePeriapical — guarda de pruebas pendientes", () => {
  it.each<EstadoVisita>(["aprobada", "enviada"])(
    "versión final (%s) con pruebas pendientes -> null y logger.warn",
    async (estado) => {
      const g = await seedGraph({ tipoEquipo: "PERIAPICAL", estadoVisita: estado });
      const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
      expect(await generarInformePeriapical(g.visita!.id!, await adaptador())).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][1]).toMatch(/OFICIAL/);
    }
  );

  it.each<EstadoVisita>(["asignada", "en_progreso", "en_revision"])(
    "borrador (%s) con pruebas pendientes no es bloqueado por la guarda",
    async (estado) => {
      const g = await seedGraph({ tipoEquipo: "PERIAPICAL", estadoVisita: estado });
      const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
      await generarInformePeriapical(g.visita!.id!, await adaptador());
      expect(warn).not.toHaveBeenCalled();
    }
  );

  it("final con 'No favorable no ejecutada' cuenta como pendiente -> null", async () => {
    const g = await seedGraph({ tipoEquipo: "PERIAPICAL", estadoVisita: "aprobada" });
    await sembrarSecciones(g.visita!.id!, {
      incluida: true,
      concepto: "No_favorable_no_ejecutada",
    });
    vi.spyOn(logger, "warn").mockImplementation(() => {});
    expect(await generarInformePeriapical(g.visita!.id!, await adaptador())).toBeNull();
  });

  it("final con todas las secciones excluidas (No aplica) no dispara la guarda", async () => {
    const g = await seedGraph({ tipoEquipo: "PERIAPICAL", estadoVisita: "aprobada" });
    await sembrarSecciones(g.visita!.id!, { incluida: false });
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    await generarInformePeriapical(g.visita!.id!, await adaptador());
    expect(warn).not.toHaveBeenCalled();
  });
});
