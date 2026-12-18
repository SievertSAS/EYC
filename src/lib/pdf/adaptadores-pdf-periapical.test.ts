import { beforeEach, describe, expect, it } from "vitest";
import { resetTestDb } from "@/test/db-reset";
import { hasPackage } from "@/lib/equipos/registry";
import { cargarAdaptadorPdf, TIPO_INFORME_SIN_EQUIPO } from "./adaptadores-pdf";

beforeEach(async () => {
  await resetTestDb();
});

describe("cargarAdaptadorPdf — PERIAPICAL (sin registro en PACKAGES)", () => {
  it("PERIAPICAL y PERIAPICAL_PORTATIL resuelven el adaptador de formato periapical", async () => {
    expect((await cargarAdaptadorPdf("PERIAPICAL"))?.formato).toBe("periapical");
    expect((await cargarAdaptadorPdf("PERIAPICAL_PORTATIL"))?.formato).toBe("periapical");
  });

  it("la resolución no depende del registro: ninguno está en PACKAGES", () => {
    expect(hasPackage("PERIAPICAL")).toBe(false);
    expect(hasPackage("PERIAPICAL_PORTATIL")).toBe(false);
  });

  it("CONVENCIONAL sigue resolviendo el adaptador convencional", async () => {
    expect((await cargarAdaptadorPdf("CONVENCIONAL"))?.formato).toBe("convencional");
  });

  it("TIPO_INFORME_SIN_EQUIPO conserva el valor legacy CONVENCIONAL", () => {
    expect(TIPO_INFORME_SIN_EQUIPO).toBe("CONVENCIONAL");
  });
});
