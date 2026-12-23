import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph, seedInforme } from "@/test/seed";
import { withOffline } from "@/test/net";

// #271 — el PDF oficial se descarga del archivo guardado en Storage (bucket
// privado `informes`, URL firmada), nunca se regenera.
const createSignedUrl = vi.fn();
const from = vi.fn(() => ({ createSignedUrl }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ storage: { from } }) }));

import {
  ERROR_PDF_OFFLINE,
  ERROR_PDF_PENDIENTE,
  obtenerUrlPdfOficial,
  obtenerPdfOficialDeVisita,
} from "./pdf-oficial";

beforeEach(async () => {
  await resetTestDb();
  from.mockClear();
  createSignedUrl.mockReset().mockResolvedValue({
    data: { signedUrl: "https://storage/firmada" },
    error: null,
  });
});

describe("obtenerUrlPdfOficial", () => {
  it("éxito: firma la ruta guardada en el bucket informes", async () => {
    const r = await obtenerUrlPdfOficial("inf-1/v1.pdf");
    expect(r).toEqual({ ok: true, url: "https://storage/firmada" });
    expect(from).toHaveBeenCalledWith("informes");
    expect(createSignedUrl).toHaveBeenCalledWith("inf-1/v1.pdf", expect.any(Number));
  });

  it("sin PDF publicado → sin_pdf, sin llamar a Storage", async () => {
    for (const ruta of [undefined, null, ""]) {
      expect(await obtenerUrlPdfOficial(ruta)).toEqual({
        ok: false,
        motivo: "sin_pdf",
        error: ERROR_PDF_PENDIENTE,
      });
    }
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("offline → mensaje de conexión, sin llamar a Storage", async () => {
    const r = await withOffline(() => obtenerUrlPdfOficial("inf-1/v1.pdf"));
    expect(r).toEqual({ ok: false, motivo: "offline", error: ERROR_PDF_OFFLINE });
    expect(ERROR_PDF_OFFLINE).toBe("Necesitas conexión para descargar el PDF oficial");
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("Storage falla → error con el mensaje de Supabase", async () => {
    createSignedUrl.mockResolvedValue({ data: null, error: { message: "Object not found" } });
    expect(await obtenerUrlPdfOficial("inf-1/v1.pdf")).toEqual({
      ok: false,
      motivo: "error",
      error: "Object not found",
    });
  });

  it("Storage lanza → error controlado", async () => {
    createSignedUrl.mockRejectedValue(new Error("red caída"));
    expect(await obtenerUrlPdfOficial("inf-1/v1.pdf")).toEqual({
      ok: false,
      motivo: "error",
      error: "red caída",
    });
  });
});

describe("obtenerPdfOficialDeVisita", () => {
  it("usa la ruta de la versión ACTUAL del informe de la visita", async () => {
    const { visita } = await seedGraph({ estadoVisita: "aprobada" });
    const informeId = await seedInforme(visita!, { conPdf: true });

    const r = await obtenerPdfOficialDeVisita(visita!.id!);

    expect(r).toEqual({ ok: true, url: "https://storage/firmada" });
    expect(createSignedUrl).toHaveBeenCalledWith(`${informeId}/v1.pdf`, expect.any(Number));
  });

  it("no usa el PDF de una versión anterior: v2 sin PDF → sin_pdf", async () => {
    const { visita } = await seedGraph({ estadoVisita: "aprobada" });
    const informeId = await seedInforme(visita!, { conPdf: true });
    await db.informes.update(informeId, { version_actual: 2 });
    await db.informe_versiones.add({
      id: `${informeId}-v2`,
      informe_id: informeId,
      numero_version: 2,
      fecha_generacion: "2026-04-01",
      estado: "aprobado",
      sync_status: "synced",
      last_modified: "2026-04-01",
    });

    const r = await obtenerPdfOficialDeVisita(visita!.id!);
    expect(r).toMatchObject({ ok: false, motivo: "sin_pdf" });
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("visita sin informe → sin_pdf", async () => {
    const { visita } = await seedGraph({ estadoVisita: "aprobada" });
    expect(await obtenerPdfOficialDeVisita(visita!.id!)).toMatchObject({
      ok: false,
      motivo: "sin_pdf",
    });
  });
});
