import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { cargarInformesDeVisitas } from "./cargar-informes-visitas";

// ============================================================
//  #265 — carga en lote (sin N+1) del informe y la solicitud de N visitas
// ============================================================

const now = "2026-03-01T00:00:00Z";
const sync = { sync_status: "synced" as const, last_modified: now };

async function sembrar() {
  await db.solicitudes.bulkAdd([
    { id: "sol-1", numero_solicitud: "SOL-2026-001", cliente_id: "c", pago_recibido: false },
    { id: "sol-2", numero_solicitud: "SOL-2026-002", cliente_id: "c", pago_recibido: false },
  ]);
  await db.informes.bulkAdd([
    {
      id: "inf-1",
      visita_id: "v-1",
      equipo_id: "e",
      ubicacion_id: "u",
      numero_informe: "EYC-2026-001",
      version_actual: 1,
      qr_token: "q1",
      fecha_emision: "2026-03-01",
      fecha_vencimiento: "2028-03-01",
      estado: "aprobado",
      ...sync,
    },
    {
      id: "inf-2",
      visita_id: "v-2",
      equipo_id: "e",
      ubicacion_id: "u",
      numero_informe: "EYC-2026-002",
      version_actual: 1,
      qr_token: "q2",
      fecha_emision: "2026-03-01",
      fecha_vencimiento: "2028-03-01",
      estado: "aprobado",
      ...sync,
    },
  ]);
  await db.informe_versiones.bulkAdd([
    {
      id: "ver-1",
      informe_id: "inf-1",
      numero_version: 1,
      fecha_generacion: now,
      pdf_url: "inf-1/v1.pdf",
      ...sync,
    },
    { id: "ver-2", informe_id: "inf-2", numero_version: 1, fecha_generacion: now, ...sync },
  ]);
}

const visitas = [
  { id: "v-1", solicitud_id: "sol-1" },
  { id: "v-2", solicitud_id: "sol-2" },
  { id: "v-3", solicitud_id: "sol-2" },
];

beforeEach(async () => {
  await resetTestDb();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("cargarInformesDeVisitas", () => {
  it("resume informe, estado y número de solicitud por visita", async () => {
    await sembrar();
    const mapa = await cargarInformesDeVisitas(visitas);

    expect(mapa.get("v-1")).toMatchObject({
      numeroSolicitud: "SOL-2026-001",
      resumen: { estado: "oficial", numeroInforme: "EYC-2026-001" },
    });
    expect(mapa.get("v-2")).toMatchObject({
      numeroSolicitud: "SOL-2026-002",
      resumen: { estado: "aprobado_sin_pdf", numeroInforme: "EYC-2026-002" },
    });
    expect(mapa.get("v-3")).toMatchObject({
      numeroSolicitud: "SOL-2026-002",
      resumen: { estado: "sin_informe" },
    });
  });

  it("hace UNA consulta anyOf por tabla para N visitas (sin N+1)", async () => {
    await sembrar();
    const whereInformes = vi.spyOn(db.informes, "where");
    const whereVersiones = vi.spyOn(db.informe_versiones, "where");
    const getInformes = vi.spyOn(db.informes, "get");
    const bulkSolicitudes = vi.spyOn(db.solicitudes, "bulkGet");
    const getSolicitudes = vi.spyOn(db.solicitudes, "get");

    await cargarInformesDeVisitas(visitas);

    expect(whereInformes).toHaveBeenCalledTimes(1);
    expect(whereInformes).toHaveBeenCalledWith("visita_id");
    expect(whereVersiones).toHaveBeenCalledTimes(1);
    expect(whereVersiones).toHaveBeenCalledWith("informe_id");
    expect(getInformes).not.toHaveBeenCalled();
    expect(bulkSolicitudes).toHaveBeenCalledTimes(1);
    expect(getSolicitudes).not.toHaveBeenCalled();
  });

  it("sin visitas no consulta nada", async () => {
    const whereInformes = vi.spyOn(db.informes, "where");
    const mapa = await cargarInformesDeVisitas([]);
    expect(mapa.size).toBe(0);
    expect(whereInformes).not.toHaveBeenCalled();
  });
});
