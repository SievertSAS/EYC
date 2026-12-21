import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import type { EstadoVisita } from "@/lib/db/types";
import { CATALOGO_SECCIONES_PERI } from "@/lib/equipos/periapical/informe-secciones";
import { cargarAdaptadorPdf } from "./adaptadores-pdf";
import { pdfTextoCorrido, pdfTextoOperadores } from "@/test/pdf-text";
import { MOTIVOS_NO_EJECUTADA } from "@/lib/equipos/no-ejecutada";
import type { PeriInformeSeccion } from "@/lib/equipos/periapical/db/types";
import { plantillaPeri } from "@/test/plantilla-peri";
import { resetLogoCache, resetMarcaAguaCache } from "./activos-informe";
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
  // Ahora el generador renderiza: logo y sello de prueba (PNG truncado -> fallback de texto).
  resetLogoCache();
  resetMarcaAguaCache();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      blob: async () =>
        new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" }),
    })
  );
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

  it("#267: final con 'No favorable no ejecutada' ya no es pendiente -> se genera (#243)", async () => {
    const g = await seedGraph({ tipoEquipo: "PERIAPICAL", estadoVisita: "aprobada" });
    await sembrarSecciones(g.visita!.id!, {
      incluida: true,
      concepto: "No_favorable_no_ejecutada",
    });
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    expect(await generarInformePeriapical(g.visita!.id!, await adaptador())).toBeInstanceOf(Blob);
    expect(warn).not.toHaveBeenCalled();
  });

  it("final con todas las secciones excluidas (No aplica) no dispara la guarda", async () => {
    const g = await seedGraph({ tipoEquipo: "PERIAPICAL", estadoVisita: "aprobada" });
    await sembrarSecciones(g.visita!.id!, { incluida: false });
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    await generarInformePeriapical(g.visita!.id!, await adaptador());
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("generarInformePeriapical — renderizado según el modo", () => {
  const generar = async (
    id: string,
    opts: Parameters<typeof generarInformePeriapical>[2] = {}
  ): Promise<Blob | null> =>
    generarInformePeriapical(id, await adaptador(), { plantilla: plantillaPeri(), ...opts });

  it("borrador con pruebas pendientes renderiza y las marca PENDIENTE en resumen y concepto", async () => {
    const g = await seedGraph({ tipoEquipo: "PERIAPICAL", estadoVisita: "en_progreso" });
    const blob = await generar(g.visita!.id!);
    expect(blob).toBeInstanceOf(Blob);
    const texto = await pdfTextoOperadores(blob!);
    expect(texto.match(/\(PENDIENTE\) Tj/g)?.length).toBeGreaterThanOrEqual(10); // 9 filas + concepto
    expect(texto).toContain("Quedan");
    expect(texto).toContain("(PRE-INFORME) Tj"); // marca de agua
    expect(texto).toContain("No se requieren acciones correctivas");
  });

  it.each<EstadoVisita>(["aprobada", "enviada"])(
    "final (%s) con pruebas pendientes no renderiza (null)",
    async (estado) => {
      const g = await seedGraph({ tipoEquipo: "PERIAPICAL", estadoVisita: estado });
      vi.spyOn(logger, "warn").mockImplementation(() => {});
      expect(await generar(g.visita!.id!)).toBeNull();
    }
  );

  it("final sin pruebas pendientes renderiza como OFICIAL: FAVORABLE, sin marca PRE-INFORME y con QR", async () => {
    const g = await seedGraph({ tipoEquipo: "PERIAPICAL", estadoVisita: "aprobada" });
    await sembrarSecciones(g.visita!.id!, { incluida: false });
    const blob = await generar(g.visita!.id!, { qrDataUrl: "data:image/png;base64,invalido" });
    expect(blob).toBeInstanceOf(Blob);
    const texto = await pdfTextoOperadores(blob!);
    expect(texto).not.toContain("PRE-INFORME");
    expect(texto).toContain("(FAVORABLE) Tj");
    expect(texto).toContain("(NO APLICA) Tj");
    expect(texto).toContain("| OFICIAL |");
    expect(texto).toContain("(Versión:) Tj");
  });

  it("acciones: la edición del físico reemplaza el texto predeterminado de una prueba no conforme", async () => {
    const g = await seedGraph({ tipoEquipo: "PERIAPICAL", estadoVisita: "en_progreso" });
    const id = g.visita!.id!;
    await db.conv_mediciones.add({
      id: "m-1",
      visita_id: id,
      punto_numero: 1,
      ubicacion_descripcion: "Control",
      concepto: "No_conforme",
      ...S,
    });
    await db.conv_informe_secciones.add({
      id: "s-1",
      visita_id: id,
      prueba_codigo: "3.A.1",
      orden: 1,
      incluida: true,
      acciones_correctivas: "ACCION-EDITADA-SINT reforzar el blindaje.",
      ...S,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    const texto = await pdfTextoOperadores((await generar(id))!);
    expect(texto).toContain("ACCION-EDITADA-SINT reforzar el blindaje.");
    expect(texto).toContain("(NO FAVORABLE) Tj");
  });

  it("PORTATIL rotula la unidad evaluada como portátil", async () => {
    const g = await seedGraph({ tipoEquipo: "PERIAPICAL_PORTATIL" });
    await db.equipos.update(g.equipo.id!, { tipo_instalacion: "portatil" });
    const a = await cargarAdaptadorPdf("PERIAPICAL_PORTATIL");
    if (a?.formato !== "periapical") throw new Error("adaptador periapical no resuelto");
    const blob = await generarInformePeriapical(g.visita!.id!, a, {
      plantilla: plantillaPeri("PERIAPICAL_PORTATIL"),
    });
    expect(await pdfTextoOperadores(blob!)).toContain("Equipo de radiografía intraoral portátil");
  });

  it("sin plantilla explícita usa la vigente del tipo (no falla)", async () => {
    const g = await seedGraph({ tipoEquipo: "PERIAPICAL" });
    const blob = await generarInformePeriapical(g.visita!.id!, await adaptador());
    expect(blob).toBeInstanceOf(Blob);
  });
});

// #267: CONDICIONADO, motivo de la no ejecutada y aviso del concepto general.
describe("generarInformePeriapical — #267 prueba no ejecutada", () => {
  const LEYENDA_LEGADO =
    "La prueba aplica al equipo evaluado, pero no pudo ejecutarse durante la visita debido a la falla de un componente. Se documenta como pendiente de repetición una vez subsanada la falla.";
  const ACCION_LEGADO =
    "Corregir la falla que impidió la ejecución de la prueba y reprogramar su realización en una visita posterior.";

  /** Todas las pruebas en No aplica salvo las indicadas. */
  async function pdfCon(
    secciones: Record<string, Partial<PeriInformeSeccion>>,
    estadoVisita: EstadoVisita = "en_progreso",
    extra?: (visitaId: string) => Promise<unknown>
  ): Promise<Blob | null> {
    const g = await seedGraph({ tipoEquipo: "PERIAPICAL", estadoVisita });
    const id = g.visita!.id!;
    await db.conv_informe_secciones.bulkAdd(
      CATALOGO_SECCIONES_PERI.map((c, i) => ({
        id: `s-${i}`,
        visita_id: id,
        prueba_codigo: c.codigo,
        orden: i + 1,
        incluida: false,
        ...S,
        ...secciones[c.codigo],
      }))
    );
    await extra?.(id);
    return generarInformePeriapical(id, await adaptador(), { plantilla: plantillaPeri() });
  }
  const noEjecutada = (over: Partial<PeriInformeSeccion> = {}): Partial<PeriInformeSeccion> => ({
    incluida: true,
    concepto: "No_favorable_no_ejecutada",
    ...over,
  });

  it("oficial con una no ejecutada: se genera y el concepto es CONDICIONADO con su nota", async () => {
    const blob = await pdfCon({ "3.A.4": noEjecutada() }, "aprobada");
    expect(blob).toBeInstanceOf(Blob);
    const texto = await pdfTextoCorrido(blob!);
    expect(texto).toContain("desempeño del equipo evaluado es: CONDICIONADO");
    expect(texto).toContain(
      "El concepto queda condicionado a la realización de la prueba que no se pudo ejecutar durante la visita, identificada como NO EJECUTADA en el resumen de resultados."
    );
    expect(texto).not.toContain("PENDIENTE");
  });

  it("pendiente real + no ejecutada en borrador: PENDIENTE y el aviso las separa", async () => {
    const texto = await pdfTextoCorrido(
      (await pdfCon({ "3.A.4": noEjecutada(), "3.A.5": { incluida: true } }))!
    );
    expect(texto).toContain("es: PENDIENTE");
    expect(texto).toContain("Queda 1 prueba sin datos suficientes para emitir concepto.");
    expect(texto).toContain("Queda 1 prueba que no se pudo ejecutar.");
  });

  it("un No conforme gana a la no ejecutada: NO FAVORABLE", async () => {
    const blob = await pdfCon(
      { "3.A.1": { incluida: true }, "3.A.4": noEjecutada() },
      "aprobada",
      (id) =>
        db.conv_mediciones.add({
          id: "m-nc",
          visita_id: id,
          punto_numero: 1,
          ubicacion_descripcion: "Control",
          concepto: "No_conforme",
          ...S,
        })
    );
    const texto = await pdfTextoCorrido(blob!);
    expect(texto).toContain("es: NO FAVORABLE");
    expect(texto).not.toContain("CONDICIONADO");
  });

  it.each(MOTIVOS_NO_EJECUTADA.filter((m) => m.id !== "otro").map((m) => [m.id, m] as const))(
    "motivo %s: leyenda en el Concepto y acción predeterminada (prueba y consolidado)",
    async (_, m) => {
      const texto = await pdfTextoCorrido(
        (await pdfCon({ "3.A.4": noEjecutada({ motivo_no_ejecutada: m.id }) }))!
      );
      expect(texto).toContain(m.leyenda);
      expect(texto.split(m.accion).length - 1).toBe(2);
    }
  );

  it("motivo 'otro': la leyenda usa el detalle", async () => {
    const texto = await pdfTextoCorrido(
      (await pdfCon({
        "3.A.4": noEjecutada({
          motivo_no_ejecutada: "otro",
          motivo_no_ejecutada_detalle: "el servicio suspendió la atención",
        }),
      }))!
    );
    expect(texto).toContain(
      "no pudo ejecutarse durante la visita: el servicio suspendió la atención. Se documenta como pendiente de realización."
    );
    expect(texto).toContain("Reprogramar la realización de la prueba una vez resuelta la causa.");
  });

  it("la acción editada gana a la del motivo", async () => {
    const texto = await pdfTextoCorrido(
      (await pdfCon({
        "3.A.4": noEjecutada({
          motivo_no_ejecutada: "falta_accesorios",
          acciones_correctivas: "ACCION-EDITADA-3A4",
        }),
      }))!
    );
    expect(texto).toContain("ACCION-EDITADA-3A4");
    expect(texto).not.toContain(
      "Disponer de los accesorios o insumos requeridos y reprogramar la realización de la prueba."
    );
  });

  it("sin motivo: falla de un componente con el texto de siempre", async () => {
    const texto = await pdfTextoCorrido((await pdfCon({ "3.A.4": noEjecutada() }))!);
    expect(texto).toContain(LEYENDA_LEGADO);
    expect(texto).toContain(ACCION_LEGADO);
  });
});
