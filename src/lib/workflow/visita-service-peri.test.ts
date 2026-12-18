import { describe, it, expect, beforeEach, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { logger } from "@/lib/logger";
import { PERIAPICAL_PACKAGE } from "@/lib/equipos/periapical";
import { CONVENCIONAL_PACKAGE } from "@/lib/equipos/convencional";

// Simula el registro de PERIAPICAL (PR4) sin tocar `PACKAGES`.
vi.mock("@/lib/equipos", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/equipos")>();
  const { PERIAPICAL_PACKAGE: peri } = await import("@/lib/equipos/periapical");
  return {
    ...real,
    hasPackage: (t: string) => t === "PERIAPICAL" || real.hasPackage(t as never),
    getPackage: (t: string) => (t === "PERIAPICAL" ? peri : real.getPackage(t as never)),
    assertCanCreateVisitFor: () => undefined,
  };
});

import { crearVisitaDesdeSolicitud } from "./visita-service";

beforeEach(async () => {
  await resetTestDb();
  vi.restoreAllMocks();
});

describe("crearVisitaDesdeSolicitud — aviso de grupo_pruebas vacío (pruebasEnTablasPropias)", () => {
  it("paquetes de prueba tal como se definen", () => {
    expect(PERIAPICAL_PACKAGE.pruebasEnTablasPropias).toBe(true);
    expect(CONVENCIONAL_PACKAGE.pruebasEnTablasPropias).toBeUndefined();
  });

  it("PERIAPICAL sin grupo_pruebas no emite el aviso", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const { equipo, solicitud } = await seedGraph({ conVisita: false });
    await db.equipos.update(equipo.id!, { tipo_equipo: "PERIAPICAL" });

    const res = await crearVisitaDesdeSolicitud(solicitud!.id!, equipo.id!);
    expect(res.success).toBe(true);
    expect(warn.mock.calls.some((c) => String(c[1]).includes("SIN pruebas"))).toBe(false);
  });

  it("CONVENCIONAL sin grupo_pruebas conserva el aviso", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const { equipo, solicitud } = await seedGraph({ conVisita: false });

    const res = await crearVisitaDesdeSolicitud(solicitud!.id!, equipo.id!);
    expect(res.success).toBe(true);
    expect(warn.mock.calls.some((c) => String(c[1]).includes("SIN pruebas"))).toBe(true);
  });
});
