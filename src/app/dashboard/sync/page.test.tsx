import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// ============================================================
//  /dashboard/sync — botón "Resetear datos locales" (#36)
//
//  Cualquiera puede borrar el IndexedDB de su dispositivo desde acá, con un
//  modal que advierte el riesgo. NO toca el servidor (usa resetAndReopen).
// ============================================================

const resetAndReopen = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/db/recovery", () => ({ resetAndReopen: () => resetAndReopen() }));

let failingPull: { table: string; tableLabel: string; error: string; since: string }[] = [];
let dupSkips: { table: string; tableLabel: string; count: number; since: string }[] = [];
let errorRecords: Record<string, unknown>[] = [];
const state = { online: true, authenticated: true, pendingCount: 0, errorCount: 0 };
vi.mock("@/lib/supabase/sync-engine", () => ({
  fullSync: vi.fn().mockResolvedValue({ pushed: 0, pulled: 0, errors: [], timestamp: Date.now() }),
  checkSyncStatus: vi.fn(async () => ({ ...state })),
  getErrorRecords: vi.fn(async () => errorRecords),
  getPendingRecords: vi.fn().mockResolvedValue([]),
  retryErrorRecords: vi.fn().mockResolvedValue(undefined),
  retryRecord: vi.fn().mockResolvedValue(undefined),
  getFailingPullTables: vi.fn(async () => failingPull),
  getPullDuplicateSkips: vi.fn(async () => dupSkips),
}));

import SyncPage from "./page";

const reload = vi.fn();

beforeEach(() => {
  resetAndReopen.mockClear();
  reload.mockClear();
  state.online = true;
  state.pendingCount = 0;
  state.errorCount = 0;
  failingPull = [];
  dupSkips = [];
  errorRecords = [];
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...window.location, reload },
  });
});
afterEach(() => cleanup());

describe("SyncPage — resetear datos locales", () => {
  it("el modal exige tildar el aviso antes de borrar, y llama resetAndReopen", async () => {
    render(<SyncPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Resetear$/i }));

    const confirmar = await screen.findByRole("button", { name: /Borrar y recargar/i });
    expect(confirmar).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox"));
    expect(confirmar).toBeEnabled();

    fireEvent.click(confirmar);
    await waitFor(() => expect(resetAndReopen).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it("avisa que se pierden los registros sin subir cuando hay pendientes/errores", async () => {
    state.pendingCount = 3;
    state.errorCount = 1;
    render(<SyncPage />);
    await screen.findByRole("button", { name: /Resetear$/i });
    fireEvent.click(screen.getByRole("button", { name: /Resetear$/i }));

    expect(await screen.findByText(/Se van a perder/i)).toBeInTheDocument();
    expect(screen.getByText(/3 pendientes y 1 con error/i)).toBeInTheDocument();
  });
});

describe("SyncPage — descarga con problemas (#275)", () => {
  it("lista tablas con pull fallido y duplicados omitidos, y los suma a 'Con error'", async () => {
    failingPull = [
      {
        table: "clientes",
        tableLabel: "Clientes",
        error: "boom de red",
        since: "2026-01-01T00:00:00.000Z",
      },
    ];
    dupSkips = [
      {
        table: "conv_cae_mediciones",
        tableLabel: "Mediciones CAE",
        count: 2,
        since: "2026-01-02T00:00:00.000Z",
      },
    ];
    render(<SyncPage />);

    expect(await screen.findByText(/Descarga con problemas/i)).toBeInTheDocument();
    expect(screen.getByText("Clientes")).toBeInTheDocument();
    expect(screen.getByText(/boom de red/)).toBeInTheDocument();
    expect(screen.getByText("Mediciones CAE")).toBeInTheDocument();
    expect(screen.getByText(/2 filas omitidas por duplicado/i)).toBeInTheDocument();
    // 0 de push + 1 tabla fallida + 2 duplicados
    expect(screen.getByTestId("con-error-count")).toHaveTextContent("3");
  });

  it("sin problemas de descarga no muestra la tarjeta", async () => {
    render(<SyncPage />);
    await screen.findByRole("button", { name: /Resetear$/i });
    expect(screen.queryByText(/Descarga con problemas/i)).not.toBeInTheDocument();
  });
});

describe("SyncPage — registro fallido por clave duplicada en el servidor (#275 PR 4)", () => {
  it("muestra el mensaje del último error del registro", async () => {
    state.errorCount = 1;
    errorRecords = [
      {
        table: "conv_cae_mediciones",
        tableLabel: "Mediciones CAE",
        id: "local-aleatoria",
        preview: "local-al",
        status: "failed",
        attempts: 1,
        lastError:
          "Ya existe en el servidor otra fila con la misma clave (toma 10) creada desde otro dispositivo; revisar en Sincronización.",
      },
    ];
    render(<SyncPage />);

    fireEvent.click(await screen.findByText(/no se pudo sincronizar/i));
    expect(
      await screen.findByText(/Ya existe en el servidor otra fila con la misma clave \(toma 10\)/)
    ).toBeInTheDocument();
  });
});
