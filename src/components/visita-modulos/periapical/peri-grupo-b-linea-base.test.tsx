import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import type { TipoEquipo } from "@/lib/db/types";
import type { PeriRaysafeMedicion, PeriValoresBase } from "@/lib/equipos/periapical/db/types";

vi.mock("@/components/role-provider", () => ({
  useRole: () => ({ role: { usuarioId: "u1", cargo: "tecnico", nombre: "Tec" } }),
}));
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/lib/supabase/sync-engine", async () =>
  (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
);
vi.mock("@/lib/equipos/raysafe-archivo", () => ({ parseRaysafeFile: vi.fn() }));

import { updateAndSync } from "@/lib/supabase/sync-engine";
import { PeriGrupoBModulo } from "./peri-grupo-b-modulo";

const AHORA = "2026-01-01T00:00:00.000Z";
const ESPERA_SIEMBRA = { timeout: 10_000, interval: 50 };
const BOTON = /Fijar l[ií]nea base/i;

function toma(visitaId: string, n: number, extra: Partial<PeriRaysafeMedicion> = {}) {
  return {
    id: `toma-${visitaId}-${n}`,
    visita_id: visitaId,
    tipo_medicion: "principal" as const,
    grupo_numero: 3,
    toma_numero: n,
    kv_nominal: 70,
    ma_nominal: 10,
    tiempo_nominal_s: 0.2,
    dosis_medida_mgy: 1.5,
    creado_en: AHORA,
    sync_status: "synced" as const,
    last_modified: AHORA,
    ...extra,
  };
}

/** Visita con setup y tomas del bloque 3 ya presentes (la siembra por defecto no corre). */
async function escenario(tipoEquipo: TipoEquipo = "PERIAPICAL", unidad: string = "mgy") {
  const { visita } = await seedGraph({ estadoVisita: "en_progreso", tecnicoId: "u1", tipoEquipo });
  const visitaId = visita!.id!;
  const equipoId = visita!.equipo_id!;
  await db.conv_raysafe_setup.add({
    id: visitaId,
    visita_id: visitaId,
    distancia_foco_sensor_cm: 100,
    unidad_kerma: unidad as "mgy",
    creado_en: AHORA,
    sync_status: "synced",
    last_modified: AHORA,
  });
  for (const n of [7, 8, 9]) await db.conv_raysafe_mediciones.add(toma(visitaId, n));
  return { visitaId, equipoId };
}

function filaBase(equipoId: string, extra: Partial<PeriValoresBase> = {}): PeriValoresBase {
  return {
    id: equipoId,
    equipo_id: equipoId,
    creado_en: AHORA,
    sync_status: "synced",
    last_modified: AHORA,
    ...extra,
  };
}

async function sembrarRetry(id: string, code: string | undefined = "42501") {
  await db.sync_retry.put({
    table_name: "peri_valores_base",
    record_id: id,
    attempts: 1,
    next_attempt_at: AHORA,
    status: "failed",
    last_error: "new row violates row-level security policy",
    last_error_code: code,
    updated_at: AHORA,
  });
}

const panel = () => screen.findByRole("region", { name: /L[ií]nea base de kerma/i });

describe("PeriGrupoBModulo — línea base de kerma (3.A.7)", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.mocked(updateAndSync).mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("3b.1 sin base: «Fijar línea base» siembra la fila con id = equipo_id, mGy, técnica y origen", async () => {
    const { visitaId, equipoId } = await escenario("PERIAPICAL", "ugy");
    // 1500 µGy = 1,5 mGy: la base se guarda en mGy aunque el setup use otra unidad.
    await db.conv_raysafe_mediciones.toCollection().modify({ dosis_medida_mgy: 1500 });
    render(<PeriGrupoBModulo visitaId={visitaId} />);
    const boton = await screen.findByRole("button", { name: BOTON });
    await waitFor(() => expect(boton).toBeEnabled(), ESPERA_SIEMBRA);
    expect(await db.peri_valores_base.count()).toBe(0);
    fireEvent.click(boton);
    await waitFor(async () => expect(await db.peri_valores_base.count()).toBe(1), ESPERA_SIEMBRA);
    const fila = await db.peri_valores_base.get(equipoId);
    expect(fila).toMatchObject({
      id: equipoId,
      equipo_id: equipoId,
      tecnica_kv: 70,
      tecnica_ma: 10,
      tecnica_tiempo_s: 0.2,
      tecnica_mas: 2,
      distancia_foco_sensor_cm: 100,
      visita_origen_id: visitaId,
      sync_status: "pending",
    });
    expect(fila?.kerma_base_mgy).toBeCloseTo(1.5, 9);
  });

  it("3b.1 nunca escribe la base sin la acción explícita", async () => {
    const { visitaId } = await escenario();
    render(<PeriGrupoBModulo visitaId={visitaId} />);
    await screen.findByRole("button", { name: BOTON });
    await new Promise((r) => setTimeout(r, 150));
    expect(await db.peri_valores_base.count()).toBe(0);
  });

  it("3b.1 doble clic o StrictMode no crean una segunda fila", async () => {
    const { visitaId } = await escenario();
    render(
      <StrictMode>
        <PeriGrupoBModulo visitaId={visitaId} />
      </StrictMode>
    );
    const boton = await screen.findByRole("button", { name: BOTON });
    await waitFor(() => expect(boton).toBeEnabled(), ESPERA_SIEMBRA);
    fireEvent.click(boton);
    fireEvent.click(boton);
    await waitFor(async () => expect(await db.peri_valores_base.count()).toBe(1), ESPERA_SIEMBRA);
  });

  describe.each(["PERIAPICAL", "PERIAPICAL_PORTATIL"] as const)("3b.2 base fijada — %s", (tipo) => {
    it("todos los inputs de la base son de solo lectura y se muestra la visita de origen", async () => {
      const { visitaId, equipoId } = await escenario(tipo);
      await db.peri_valores_base.add(
        filaBase(equipoId, {
          kerma_base_mgy: 1.2,
          tecnica_kv: 70,
          tecnica_ma: 10,
          tecnica_tiempo_s: 0.2,
          tecnica_mas: 2,
          distancia_foco_sensor_cm: 100,
          visita_origen_id: "visita-origen-abc123",
        })
      );
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      const region = await panel();
      await waitFor(
        () => expect(region.querySelectorAll("input").length).toBeGreaterThan(0),
        ESPERA_SIEMBRA
      );
      for (const input of Array.from(region.querySelectorAll("input"))) {
        expect(input.readOnly || input.disabled).toBe(true);
      }
      expect(region.textContent).toContain("visita-o");
      expect(screen.queryByRole("button", { name: BOTON })).toBeNull();
      expect(updateAndSync).not.toHaveBeenCalled();
    });
  });

  it("3b.3 fila existente con kerma nulo: updateAndSync sobre esa fila, sin segunda fila", async () => {
    const { visitaId, equipoId } = await escenario();
    await db.peri_valores_base.add(filaBase("fila-previa-sync", { equipo_id: equipoId }));
    render(<PeriGrupoBModulo visitaId={visitaId} />);
    const boton = await screen.findByRole("button", { name: BOTON });
    await waitFor(() => expect(boton).toBeEnabled(), ESPERA_SIEMBRA);
    fireEvent.click(boton);
    await waitFor(
      async () =>
        expect((await db.peri_valores_base.get("fila-previa-sync"))?.kerma_base_mgy).toBeCloseTo(
          1.5,
          9
        ),
      ESPERA_SIEMBRA
    );
    expect(await db.peri_valores_base.count()).toBe(1);
    expect(updateAndSync).toHaveBeenCalledWith(
      "peri_valores_base",
      "fila-previa-sync",
      expect.objectContaining({ visita_origen_id: visitaId, tecnica_kv: 70 })
    );
  });

  it("base reiniciada por coordinador (fila borrada con kerma): fijar no es silencioso", async () => {
    const { visitaId, equipoId } = await escenario();
    await db.peri_valores_base.add(
      filaBase(equipoId, { kerma_base_mgy: 2, deleted_at: AHORA, visita_origen_id: "vieja" })
    );
    const warn = vi.spyOn(logger, "warn");
    render(<PeriGrupoBModulo visitaId={visitaId} />);
    const boton = await screen.findByRole("button", { name: BOTON });
    await waitFor(() => expect(boton).toBeEnabled(), ESPERA_SIEMBRA);
    fireEvent.click(boton);
    expect(
      await screen.findByText(/no se pudo fijar la l[ií]nea base/i, {}, ESPERA_SIEMBRA)
    ).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith(
      "peri:linea-base",
      expect.stringContaining("no se pudo fijar")
    );
    const fila = await db.peri_valores_base.get(equipoId);
    expect(fila?.kerma_base_mgy).toBe(2);
    expect(fila?.deleted_at).toBe(AHORA);
  });

  it("3b.4 visita sin equipo_id: el panel no se muestra", async () => {
    const { visitaId } = await escenario();
    await db.visitas.update(visitaId, { equipo_id: undefined } as never);
    render(<PeriGrupoBModulo visitaId={visitaId} />);
    await screen.findByText(/Volver al workspace/i);
    await new Promise((r) => setTimeout(r, 150));
    expect(screen.queryByRole("region", { name: /L[ií]nea base de kerma/i })).toBeNull();
    expect(screen.queryByRole("button", { name: BOTON })).toBeNull();
  });

  describe("3b.5 rechazo del trigger (42501)", () => {
    it("muestra un aviso no bloqueante, registra una sola vez por montaje y deja el resto usable", async () => {
      const { visitaId, equipoId } = await escenario();
      await sembrarRetry(equipoId);
      const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
      const { rerender } = render(<PeriGrupoBModulo visitaId={visitaId} />);
      expect(await screen.findByRole("status", {}, ESPERA_SIEMBRA)).toHaveTextContent(
        /l[ií]nea base/i
      );
      await waitFor(() => expect(warn).toHaveBeenCalledTimes(1), ESPERA_SIEMBRA);
      rerender(<PeriGrupoBModulo visitaId={visitaId} />);
      // Un cambio vivo de la fila de reintento re-renderiza sin repetir el log.
      await db.sync_retry.update(["peri_valores_base", equipoId], { attempts: 2 });
      await new Promise((r) => setTimeout(r, 150));
      expect(warn).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText("Archivo RaySafe")).toBeEnabled();
      expect(screen.getByRole("button", { name: BOTON })).toBeInTheDocument();
    });

    it("si el rechazo desaparece y reaparece, no se registra otra vez en el mismo montaje", async () => {
      const { visitaId, equipoId } = await escenario();
      await sembrarRetry(equipoId);
      const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await waitFor(() => expect(warn).toHaveBeenCalledTimes(1), ESPERA_SIEMBRA);
      await db.sync_retry.delete(["peri_valores_base", equipoId]);
      await waitFor(() => expect(screen.queryByRole("status")).toBeNull(), ESPERA_SIEMBRA);
      await sembrarRetry(equipoId);
      await screen.findByRole("status", {}, ESPERA_SIEMBRA);
      await new Promise((r) => setTimeout(r, 150));
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it("un montaje nuevo vuelve a registrar (una vez por montaje)", async () => {
      const { visitaId, equipoId } = await escenario();
      await sembrarRetry(equipoId);
      const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
      const primero = render(<PeriGrupoBModulo visitaId={visitaId} />);
      await waitFor(() => expect(warn).toHaveBeenCalledTimes(1), ESPERA_SIEMBRA);
      primero.unmount();
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await waitFor(() => expect(warn).toHaveBeenCalledTimes(2), ESPERA_SIEMBRA);
    });

    it("otro código de error no muestra el aviso ni registra", async () => {
      const { visitaId, equipoId } = await escenario();
      await sembrarRetry(equipoId, "23505");
      const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await screen.findByRole("button", { name: BOTON });
      await new Promise((r) => setTimeout(r, 150));
      expect(screen.queryByRole("status")).toBeNull();
      expect(warn).not.toHaveBeenCalled();
    });
  });
});
