import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { Equipo, TipoEquipo, TipoInstalacion } from "@/lib/db/types";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";

// #295: el portátil se resuelve por `tipo_instalacion`. Aquí el catálogo
// portátil es un subconjunto para distinguirlo del fijo (hoy son el mismo).
vi.mock("@/lib/equipos/periapical/informe-secciones", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/equipos/periapical/informe-secciones")>();
  return { ...real, CATALOGO_SECCIONES_PERI_PORTATIL: real.CATALOGO_SECCIONES_PERI.slice(0, 3) };
});
vi.mock("@/lib/supabase/storage", () => ({ descargarEvidencia: vi.fn(async () => null) }));
vi.mock("@/lib/pdf/imagen-pdf", () => ({ reducirParaPdf: vi.fn(async (b: Blob) => b) }));

import {
  CATALOGO_SECCIONES_PERI,
  CATALOGO_SECCIONES_PERI_PORTATIL,
} from "@/lib/equipos/periapical/informe-secciones";
import { recopilarDatos } from "./periapical";

async function catalogoDe(tipo: TipoEquipo, tipo_instalacion?: TipoInstalacion) {
  const g = await seedGraph({ tipoEquipo: tipo });
  if (tipo_instalacion) await db.equipos.update(g.equipo.id!, { tipo_instalacion });
  const equipo = (await db.equipos.get(g.equipo.id!)) as Equipo;
  return (await recopilarDatos(g.visita!.id!, equipo)).catalogo;
}

describe("adaptador periapical — catálogo por tipo de instalación (#295)", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it("PERIAPICAL + portátil usa el mismo catálogo que el legacy PERIAPICAL_PORTATIL", async () => {
    expect(CATALOGO_SECCIONES_PERI_PORTATIL).not.toBe(CATALOGO_SECCIONES_PERI);
    expect(await catalogoDe("PERIAPICAL", "portatil")).toBe(CATALOGO_SECCIONES_PERI_PORTATIL);
    await resetTestDb();
    expect(await catalogoDe("PERIAPICAL_PORTATIL", "fijo")).toBe(CATALOGO_SECCIONES_PERI_PORTATIL);
  });

  it("PERIAPICAL fijo o sin marca usa el catálogo fijo", async () => {
    expect(await catalogoDe("PERIAPICAL", "fijo")).toBe(CATALOGO_SECCIONES_PERI);
    await resetTestDb();
    expect(await catalogoDe("PERIAPICAL")).toBe(CATALOGO_SECCIONES_PERI);
  });
});
