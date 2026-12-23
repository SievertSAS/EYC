import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { makeRole, type RoleContextValue } from "@/test/roles";
import { seedGraph, seedInforme } from "@/test/seed";

// ============================================================
//  #271 — acciones del PDF oficial de una visita aprobada/enviada:
//  descargar el archivo guardado, o "PDF oficial pendiente" + Publicar.
// ============================================================

let role: RoleContextValue = makeRole("coordinador");
vi.mock("@/components/role-provider", () => ({ useRole: () => role }));
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

const obtenerUrlPdfOficial = vi.fn();
vi.mock("@/lib/informes/pdf-oficial", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/informes/pdf-oficial")>()),
  obtenerUrlPdfOficial: (...a: unknown[]) => obtenerUrlPdfOficial(...a),
}));
const publicarVersionOficial = vi.fn();
vi.mock("@/lib/workflow/publicar-informe", () => ({
  publicarVersionOficial: (...a: unknown[]) => publicarVersionOficial(...a),
}));

import { PdfOficialVisita } from "./pdf-oficial";

const open = vi.fn();
const pestañaFalsa = () => ({
  opener: {} as unknown,
  location: { href: "" },
  close: vi.fn(),
});

beforeEach(async () => {
  await resetTestDb();
  role = makeRole("coordinador");
  obtenerUrlPdfOficial.mockReset().mockResolvedValue({ ok: true, url: "https://firmada" });
  publicarVersionOficial.mockReset().mockResolvedValue({ success: true });
  open.mockReset();
  vi.spyOn(window, "open").mockImplementation(open);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function visitaAprobada(conPdf: boolean) {
  const { visita } = await seedGraph({ estadoVisita: "aprobada" });
  const informeId = await seedInforme(visita!, { conPdf });
  return { visitaId: visita!.id!, informeId };
}

describe("PdfOficialVisita", () => {
  it("con PDF publicado: abre la pestaña en el mismo clic y luego carga la URL firmada", async () => {
    const { visitaId, informeId } = await visitaAprobada(true);
    const pestaña = pestañaFalsa();
    open.mockReturnValue(pestaña);
    render(<PdfOficialVisita visitaId={visitaId} />);

    fireEvent.click(await screen.findByRole("button", { name: /Descargar PDF oficial/i }));
    // Síncrono, dentro del gesto del usuario (sin await): no lo bloquea el navegador.
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(pestaña.opener).toBeNull();

    await waitFor(() => expect(pestaña.location.href).toBe("https://firmada"));
    expect(obtenerUrlPdfOficial).toHaveBeenCalledWith(`${informeId}/v1.pdf`);
    expect(open).toHaveBeenCalledTimes(1);
    expect(pestaña.close).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Publicar/i })).toBeNull();
  });

  it("error al descargar (offline) → cierra la pestaña y muestra el mensaje", async () => {
    const { visitaId } = await visitaAprobada(true);
    const pestaña = pestañaFalsa();
    open.mockReturnValue(pestaña);
    obtenerUrlPdfOficial.mockResolvedValue({
      ok: false,
      motivo: "offline",
      error: "Necesitas conexión para descargar el PDF oficial",
    });
    render(<PdfOficialVisita visitaId={visitaId} />);

    fireEvent.click(await screen.findByRole("button", { name: /Descargar PDF oficial/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Necesitas conexión para descargar el PDF oficial"
    );
    expect(pestaña.close).toHaveBeenCalled();
    expect(pestaña.location.href).toBe("");
  });

  it("si el navegador bloquea la pestaña (open → null), navega en la misma pestaña", async () => {
    const { visitaId } = await visitaAprobada(true);
    open.mockReturnValue(null);
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", {
      value: { ...original, assign },
      writable: true,
      configurable: true,
    });
    try {
      render(<PdfOficialVisita visitaId={visitaId} />);
      fireEvent.click(await screen.findByRole("button", { name: /Descargar PDF oficial/i }));
      await waitFor(() => expect(assign).toHaveBeenCalledWith("https://firmada"));
    } finally {
      Object.defineProperty(window, "location", {
        value: original,
        writable: true,
        configurable: true,
      });
    }
  });

  it("sin PDF y con permiso de publicar: 'PDF oficial pendiente' + Publicar", async () => {
    const { visitaId, informeId } = await visitaAprobada(false);
    render(<PdfOficialVisita visitaId={visitaId} />);

    expect(await screen.findByText(/PDF oficial pendiente/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Descargar PDF oficial/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Publicar versión oficial/i }));
    await waitFor(() =>
      expect(publicarVersionOficial).toHaveBeenCalledWith(informeId, visitaId, "user-test")
    );
  });

  it("sin PDF y sin permiso de publicar: solo el aviso, sin botón", async () => {
    role = makeRole("tecnico");
    const { visitaId } = await visitaAprobada(false);
    render(<PdfOficialVisita visitaId={visitaId} />);

    expect(await screen.findByText(/PDF oficial pendiente/i)).toBeInTheDocument();
    expect(screen.getByText(/coordinador/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Publicar/i })).toBeNull();
  });

  it("si publicar falla, muestra el error", async () => {
    const { visitaId } = await visitaAprobada(false);
    publicarVersionOficial.mockResolvedValue({ success: false, error: "bucket lleno" });
    render(<PdfOficialVisita visitaId={visitaId} />);

    fireEvent.click(await screen.findByRole("button", { name: /Publicar versión oficial/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("bucket lleno");
  });

  it("la versión vigente es la actual: v2 sin PDF no ofrece el PDF de la v1", async () => {
    const { visitaId, informeId } = await visitaAprobada(true);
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
    render(<PdfOficialVisita visitaId={visitaId} />);

    expect(await screen.findByText(/PDF oficial pendiente/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Descargar PDF oficial/i })).toBeNull();
  });
});
