import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { CONFIGURACION_INFORME_ID } from "@/lib/db/types";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import type { Contacto } from "@/lib/db/types";
import {
  CATALOGO_SECCIONES_PERI,
  CATALOGO_SECCIONES_PERI_PORTATIL,
} from "@/lib/equipos/periapical/informe-secciones";
import { formato, recopilarDatos } from "./periapical";

vi.mock("@/lib/supabase/storage", () => ({
  descargarEvidencia: vi.fn(async (path: string | null | undefined) =>
    path ? new Blob([`bytes:${path}`], { type: "image/png" }) : null
  ),
}));
vi.mock("@/lib/pdf/imagen-pdf", () => ({
  reducirParaPdf: vi.fn(async (b: Blob) => b),
}));

const S = { sync_status: "synced" as const, last_modified: "2026-01-01T00:00:00Z" };

let seq = 0;
function makeContacto(cliente_id: string, o: Partial<Contacto>): Contacto {
  seq += 1;
  return { id: `ct-${seq}`, cliente_id, nombre: "Contacto", para_programar: false, ...S, ...o };
}

beforeEach(async () => {
  await resetTestDb();
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width: 40, height: 20 }))
  );
});

async function visitaPeri(tipo: "PERIAPICAL" | "PERIAPICAL_PORTATIL" = "PERIAPICAL") {
  return seedGraph({ tipoEquipo: tipo });
}

describe("adaptador PDF periapical — recopilarDatos", () => {
  it("expone el formato periapical", () => {
    expect(formato).toBe("periapical");
  });

  it("carga visita, equipo, cliente, sede y ubicación", async () => {
    const g = await visitaPeri();
    const d = await recopilarDatos(g.visita!.id!, g.equipo);
    expect(d.visita.id).toBe(g.visita!.id);
    expect(d.equipo?.id).toBe(g.equipo.id);
    expect(d.cliente?.id).toBe(g.cliente.id);
    expect(d.sede?.id).toBe(g.sede.id);
    expect(d.ubicacion?.id).toBe(g.ubicacion.id);
  });

  it("visita inexistente lanza un error tipado", async () => {
    await expect(recopilarDatos("no-existe", undefined)).rejects.toThrow(/visita/i);
  });

  it("contactos del cliente y responsable de la visita", async () => {
    const g = await visitaPeri();
    await db.contactos.bulkAdd([
      makeContacto(g.cliente.id!, { nombre: "Resp Sintético", cargo: "responsable_visita" }),
      makeContacto(g.cliente.id!, { nombre: "Otro Sintético", cargo: "otro" }),
      makeContacto(g.cliente.id!, {
        nombre: "Borrado Sintético",
        cargo: "responsable_visita",
        deleted_at: "2026-01-02T00:00:00Z",
      }),
    ]);
    const d = await recopilarDatos(g.visita!.id!, g.equipo);
    expect(d.contactos.map((c) => c.nombre).sort()).toEqual(["Otro Sintético", "Resp Sintético"]);
    expect(d.responsableVisita?.nombre).toBe("Resp Sintético");
  });

  it("excluye filas soft-deleted de las tablas de medición", async () => {
    const g = await visitaPeri();
    const v = g.visita!.id!;
    await db.conv_mediciones.bulkAdd([
      { id: "m1", visita_id: v, punto_numero: 1, ...S },
      { id: "m2", visita_id: v, punto_numero: 2, deleted_at: "2026-01-02T00:00:00Z", ...S },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ] as any);
    const d = await recopilarDatos(v, g.equipo);
    expect(d.tablas.mediciones.map((m) => m.id)).toEqual(["m1"]);
  });

  it("honra incluida=false, no ejecutada y metodologia_no_aplica de las secciones", async () => {
    const g = await visitaPeri();
    const v = g.visita!.id!;
    await db.conv_informe_secciones.bulkAdd([
      { id: "s1", visita_id: v, prueba_codigo: "3.A.1", orden: 1, incluida: false, ...S },
      {
        id: "s2",
        visita_id: v,
        prueba_codigo: "3.A.2",
        orden: 2,
        incluida: true,
        concepto: "No_favorable_no_ejecutada",
        ...S,
      },
      {
        id: "s3",
        visita_id: v,
        prueba_codigo: "3.A.3",
        orden: 3,
        incluida: true,
        metodologia_no_aplica: "Motivo sintético",
        ...S,
      },
      {
        id: "s4",
        visita_id: v,
        prueba_codigo: "3.A.4",
        orden: 4,
        incluida: true,
        deleted_at: "2026-01-02T00:00:00Z",
        ...S,
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ] as any);
    const d = await recopilarDatos(v, g.equipo);
    expect(d.secciones.get("3.A.1")?.incluida).toBe(false);
    expect(d.secciones.get("3.A.2")?.concepto).toBe("No_favorable_no_ejecutada");
    expect(d.secciones.get("3.A.3")?.metodologia_no_aplica).toBe("Motivo sintético");
    expect(d.secciones.has("3.A.4")).toBe(false);
  });

  it("resuelve las evidencias por slot (plano, equipo, elementos) y omite borradas", async () => {
    const g = await visitaPeri();
    const v = g.visita!.id!;
    await db.conv_evidencias.bulkAdd([
      {
        id: "e1",
        visita_id: v,
        prueba_codigo: "3.A.1",
        slot: "plano_radiometrico",
        url_storage: "visitas/e1.png",
        ...S,
      },
      {
        id: "e2",
        visita_id: v,
        prueba_codigo: "3.A.2",
        slot: "equipo_rayos_x",
        url_storage: "visitas/e2.png",
        ...S,
      },
      {
        id: "e3",
        visita_id: v,
        prueba_codigo: "3.A.2",
        slot: "elemento_1",
        url_storage: "visitas/e3.png",
        ...S,
      },
      {
        id: "e4",
        visita_id: v,
        prueba_codigo: "3.A.2",
        slot: "elemento_2",
        url_storage: "visitas/e4.png",
        deleted_at: "2026-01-02T00:00:00Z",
        ...S,
      },
      {
        id: "e5",
        visita_id: v,
        prueba_codigo: "3.A.2",
        slot: "elemento_3",
        url_storage: null,
        ...S,
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ] as any);
    const d = await recopilarDatos(v, g.equipo);
    expect(d.evidencias.map((e) => `${e.prueba_codigo}/${e.slot}`).sort()).toEqual([
      "3.A.1/plano_radiometrico",
      "3.A.2/elemento_1",
      "3.A.2/equipo_rayos_x",
    ]);
    const plano = d.evidencias.find((e) => e.slot === "plano_radiometrico")!;
    expect(plano.dataUrl).toMatch(/^data:/);
    expect(plano.width).toBe(40);
    expect(plano.height).toBe(20);
  });

  it("firmas: configuracion_informe y usuario generador", async () => {
    const g = await visitaPeri();
    await db.configuracion_informe.put({
      id: CONFIGURACION_INFORME_ID,
      director_nombre: "Director Sintético",
      director_cedula: "0000000",
    });
    await db.usuarios.add({
      id: "u-gen",
      nombre: "Generador Sintético",
      cedula: "1111111",
      cargo: "fisico_medico",
      activo: true,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    const d = await recopilarDatos(g.visita!.id!, g.equipo, { usuarioGeneradorId: "u-gen" });
    expect(d.configuracionInforme?.director_nombre).toBe("Director Sintético");
    expect(d.responsableGeneracion?.nombre).toBe("Generador Sintético");
    const sin = await recopilarDatos(g.visita!.id!, g.equipo);
    expect(sin.responsableGeneracion).toBeUndefined();
  });

  it("el catálogo es el fijo para PERIAPICAL y el portátil para PERIAPICAL_PORTATIL", async () => {
    const fijo = await visitaPeri("PERIAPICAL");
    expect((await recopilarDatos(fijo.visita!.id!, fijo.equipo)).catalogo).toBe(
      CATALOGO_SECCIONES_PERI
    );
    await resetTestDb();
    const port = await visitaPeri("PERIAPICAL_PORTATIL");
    expect((await recopilarDatos(port.visita!.id!, port.equipo)).catalogo).toBe(
      CATALOGO_SECCIONES_PERI_PORTATIL
    );
  });
  it("carga tubos vivos, identificaciones del equipo (orden y foto) y sala (bloque del equipo)", async () => {
    const g = await visitaPeri();
    const eq = g.equipo.id!;
    // seedGraph ya agrega un tubo; uno extra soft-deleted no debe aparecer.
    await db.tubos.add({
      id: "t-borrado",
      equipo_id: eq,
      marca: "BORRADO",
      deleted_at: "2026-01-02T00:00:00Z",
      ...S,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    await db.equipo_identificaciones.bulkAdd([
      {
        id: "i2",
        equipo_id: eq,
        subtabla: "otra",
        nombre: "Segunda",
        orden: 2,
        url_storage: "eq/i2.png",
        ...S,
      },
      {
        id: "i1",
        equipo_id: eq,
        subtabla: "generador",
        nombre: "Placa generador",
        orden: 1,
        url_storage: "eq/i1.png",
        ...S,
      },
      {
        id: "i3",
        equipo_id: eq,
        subtabla: "otra",
        nombre: "Borrada",
        orden: 3,
        deleted_at: "2026-01-02T00:00:00Z",
        ...S,
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ] as any);
    await db.sala_dimensiones.add({
      id: "s1",
      ubicacion_id: g.ubicacion.id!,
      ancho_m: 3,
      largo_m: 4,
      alto_m: 2.5,
      area_m2: 12,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    const d = await recopilarDatos(g.visita!.id!, g.equipo);
    expect(d.tubos.map((t) => t.id)).not.toContain("t-borrado");
    expect(d.tubos.length).toBeGreaterThan(0);
    expect(d.identificaciones.map((i) => i.nombre)).toEqual(["Placa generador", "Segunda"]);
    expect(d.identificaciones[0].subtabla).toBe("generador");
    expect(d.identificaciones[1].subtabla).toBe("otra");
    expect(d.identificaciones[0].dataUrl).toMatch(/^data:/);
    expect(d.sala?.area_m2).toBe(12);
  });
});
