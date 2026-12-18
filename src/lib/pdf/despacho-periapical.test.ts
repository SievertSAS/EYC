// Aislamiento (G6): una visita PERIAPICAL* se despacha al generador PERIAPICAL
// antes de cualquier código CONVENCIONAL/legacy.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { hasPackage } from "@/lib/equipos/registry";
import type { TipoEquipo } from "@/lib/db/types";
import { pdfTextoOperadores } from "@/test/pdf-text";
import { plantillaPeri } from "@/test/plantilla-peri";

const mocks = vi.hoisted(() => ({
  sentinel: new Blob(["periapical-sentinel"], { type: "application/pdf" }),
  generarInformePeriapical: vi.fn(),
  recopilarDatosConv: vi.fn(),
}));

vi.mock("./generar-informe-periapical", () => ({
  generarInformePeriapical: mocks.generarInformePeriapical,
}));
vi.mock("./secciones-convencional", async (importOriginal) => {
  const real = await importOriginal<typeof import("./secciones-convencional")>();
  mocks.recopilarDatosConv.mockImplementation(real.recopilarDatosConv);
  return { ...real, recopilarDatosConv: mocks.recopilarDatosConv };
});

import { generarPreInforme } from "./generar-pre-informe";

beforeEach(async () => {
  await resetTestDb();
  vi.clearAllMocks();
  mocks.generarInformePeriapical.mockResolvedValue(mocks.sentinel);
  // Logo no disponible: el PDF se genera igual (fallback de texto).
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
});

describe("generarPreInforme — despacho temprano PERIAPICAL", () => {
  it.each<TipoEquipo>(["PERIAPICAL", "PERIAPICAL_PORTATIL"])(
    "%s devuelve el resultado del generador periapical sin tocar el flujo legacy",
    async (tipo) => {
      // Sin registro: el despacho no depende de PACKAGES.
      expect(hasPackage(tipo)).toBe(false);
      const { visita } = await seedGraph({ tipoEquipo: tipo });
      const prueba = vi.spyOn(db.prueba_resultados, "where");
      const opts = { usuarioGeneradorId: "u-1", qrDataUrl: "data:image/png;base64,AAAA" };

      const out = await generarPreInforme(visita!.id!, opts);

      expect(out).toBe(mocks.sentinel);
      expect(mocks.generarInformePeriapical).toHaveBeenCalledTimes(1);
      const [vid, adaptador, o] = mocks.generarInformePeriapical.mock.calls[0];
      expect(vid).toBe(visita!.id);
      expect(adaptador.formato).toBe("periapical");
      expect(o).toBe(opts);
      expect(mocks.recopilarDatosConv).not.toHaveBeenCalled();
      expect(prueba).not.toHaveBeenCalled();
    }
  );

  it("si el generador periapical devuelve null, se propaga null (sin caer al legacy)", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "PERIAPICAL" });
    mocks.generarInformePeriapical.mockResolvedValue(null);
    expect(await generarPreInforme(visita!.id!)).toBeNull();
    expect(mocks.recopilarDatosConv).not.toHaveBeenCalled();
  });

  it("CONVENCIONAL sigue entrando al cuerpo CONVENCIONAL", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
    const out = await generarPreInforme(visita!.id!);
    expect(out).toBeInstanceOf(Blob);
    expect(out).not.toBe(mocks.sentinel);
    expect(mocks.generarInformePeriapical).not.toHaveBeenCalled();
    expect(mocks.recopilarDatosConv).toHaveBeenCalled();
  });

  it("un tipo sin adaptador (CT) sigue por la ruta legacy", async () => {
    const { visita } = await seedGraph({ tipoEquipo: "CT" });
    const prueba = vi.spyOn(db.prueba_resultados, "where");
    const out = await generarPreInforme(visita!.id!);
    expect(out).toBeInstanceOf(Blob);
    expect(mocks.generarInformePeriapical).not.toHaveBeenCalled();
    expect(prueba).toHaveBeenCalled();
  });

  it("visita inexistente -> null sin despachar", async () => {
    expect(await generarPreInforme("no-existe")).toBeNull();
    expect(mocks.generarInformePeriapical).not.toHaveBeenCalled();
  });

  it.each<TipoEquipo>(["PERIAPICAL", "PERIAPICAL_PORTATIL"])(
    "%s: el texto real del PDF (renderer sin mock) no trae texto de radiografía general",
    async (tipo) => {
      const real = await vi.importActual<typeof import("./generar-informe-periapical")>(
        "./generar-informe-periapical"
      );
      mocks.generarInformePeriapical.mockImplementation(real.generarInformePeriapical);
      const { visita } = await seedGraph({ tipoEquipo: tipo, estadoVisita: "en_progreso" });

      const blob = await generarPreInforme(visita!.id!, { plantilla: plantillaPeri(tipo) });

      expect(blob).toBeInstanceOf(Blob);
      const texto = await pdfTextoOperadores(blob!);
      expect(texto).not.toMatch(/radiografía general|RADIOLOGÍA GENERAL/i);
      expect(texto).toContain("Equipo de radiografía intraoral");
      expect(mocks.recopilarDatosConv).not.toHaveBeenCalled();
    }
  );
});
