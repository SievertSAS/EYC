import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";

vi.mock("@/components/role-provider", () => ({
  useRole: () => ({ role: { usuarioId: "u1", cargo: "tecnico", nombre: "Tec" } }),
}));
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/lib/supabase/sync-engine", async () =>
  (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
);

import { pushSingle, updateAndSync } from "@/lib/supabase/sync-engine";
import { PeriGrupoCModulo } from "./peri-grupo-c-modulo";

const AHORA = "2026-01-01T00:00:00.000Z";
const ESPERA_SIEMBRA = { timeout: 10_000, interval: 50 };

async function sembrarVisita(sistema?: string): Promise<string> {
  const { visita, equipo } = await seedGraph({
    estadoVisita: "en_progreso",
    tecnicoId: "u1",
    tipoEquipo: "PERIAPICAL",
  });
  await db.equipos.update(equipo.id!, { sistema_adquisicion: sistema });
  return visita!.id!;
}

async function esperarSiembra() {
  await screen.findByText(/Volver al workspace/i);
  await waitFor(async () => expect(await db.peri_colimacion.count()).toBe(1), ESPERA_SIEMBRA);
  await waitFor(async () => expect(await db.peri_procesamiento.count()).toBe(1), ESPERA_SIEMBRA);
  await new Promise((r) => setTimeout(r, 30));
}

/** Input del SetupField cuyo label empieza por `texto`. */
function campo(texto: string): HTMLInputElement {
  const label = screen.getByText(new RegExp(`^${texto}.*\\(cm\\)$`));
  return label.parentElement!.querySelector("input") as HTMLInputElement;
}

function editar(texto: string, valor: string) {
  const input = campo(texto);
  fireEvent.change(input, { target: { value: valor } });
  fireEvent.blur(input);
}

const seccion = (codigo: string) => screen.getByRole("region", { name: `Resultado ${codigo}` });
const selector = () =>
  screen.getByRole("combobox", { name: /Resultado de la prueba de procesamiento/i });

describe("PeriGrupoCModulo", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.mocked(updateAndSync).mockClear();
    vi.mocked(pushSingle).mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    vi.restoreAllMocks();
  });

  describe("siembra", () => {
    it("crea peri_colimacion y peri_procesamiento con id = visitaId", async () => {
      const visitaId = await sembrarVisita("Análogo: Revelado manual");
      render(<PeriGrupoCModulo visitaId={visitaId} />);
      await esperarSiembra();
      expect(await db.peri_colimacion.get(visitaId)).toMatchObject({
        id: visitaId,
        visita_id: visitaId,
        sync_status: "pending",
      });
      expect(await db.peri_procesamiento.get(visitaId)).toMatchObject({
        id: visitaId,
        visita_id: visitaId,
        sync_status: "pending",
      });
    });

    it("StrictMode: una sola fila por tabla", async () => {
      const visitaId = await sembrarVisita();
      render(
        <StrictMode>
          <PeriGrupoCModulo visitaId={visitaId} />
        </StrictMode>
      );
      await esperarSiembra();
      expect(await db.peri_colimacion.count()).toBe(1);
      expect(await db.peri_procesamiento.count()).toBe(1);
    });

    it("no sobrescribe filas existentes", async () => {
      const visitaId = await sembrarVisita();
      await db.peri_colimacion.add({
        id: visitaId,
        visita_id: visitaId,
        distancia_foco_piel_min_cm: 22,
        creado_en: AHORA,
        sync_status: "synced",
        last_modified: AHORA,
      });
      await db.peri_procesamiento.add({
        id: visitaId,
        visita_id: visitaId,
        resultado: "Visible",
        creado_en: AHORA,
        sync_status: "synced",
        last_modified: AHORA,
      });
      render(<PeriGrupoCModulo visitaId={visitaId} />);
      await screen.findByText(/Volver al workspace/i);
      await new Promise((r) => setTimeout(r, 200));
      expect(await db.peri_colimacion.get(visitaId)).toMatchObject({
        distancia_foco_piel_min_cm: 22,
        sync_status: "synced",
      });
      expect(await db.peri_procesamiento.get(visitaId)).toMatchObject({
        resultado: "Visible",
        sync_status: "synced",
      });
    });
  });

  describe("3.A.3 colimación", () => {
    it("persiste con debounce de 600 ms y no antes", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoCModulo visitaId={visitaId} />);
      await esperarSiembra();
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      editar("Distancia foco", "25");
      await act(async () => {
        vi.advanceTimersByTime(599);
      });
      expect(updateAndSync).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(1);
      });
      vi.useRealTimers();
      expect(updateAndSync).toHaveBeenCalledTimes(1);
      expect(updateAndSync).toHaveBeenCalledWith("peri_colimacion", visitaId, {
        distancia_foco_piel_min_cm: 25,
      });
    });

    it("acumula varios campos en una sola escritura", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoCModulo visitaId={visitaId} />);
      await esperarSiembra();
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      editar("Distancia foco", "25");
      editar("Diámetro del campo", "5.5");
      await act(async () => {
        vi.advanceTimersByTime(600);
      });
      vi.useRealTimers();
      expect(updateAndSync).toHaveBeenCalledTimes(1);
      expect(updateAndSync).toHaveBeenCalledWith("peri_colimacion", visitaId, {
        distancia_foco_piel_min_cm: 25,
        diametro_campo_medido_cm: 5.5,
      });
    });

    it("al desmontar con edición pendiente la escribe", async () => {
      const visitaId = await sembrarVisita();
      const { unmount } = render(<PeriGrupoCModulo visitaId={visitaId} />);
      await esperarSiembra();
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      editar("Distancia foco", "30");
      unmount();
      vi.useRealTimers();
      await waitFor(() =>
        expect(updateAndSync).toHaveBeenCalledWith("peri_colimacion", visitaId, {
          distancia_foco_piel_min_cm: 30,
        })
      );
    });

    it("concepto en vivo: Conforme con 25 cm y campo de 5 cm", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoCModulo visitaId={visitaId} />);
      await esperarSiembra();
      expect(within(seccion("3.A.3")).getByText("Pendiente")).toBeTruthy();
      await db.peri_colimacion.update(visitaId, {
        distancia_foco_piel_min_cm: 25,
        diametro_campo_medido_cm: 5,
      });
      expect(await within(seccion("3.A.3")).findByText("Conforme")).toBeTruthy();
    });

    it("concepto en vivo: No conforme con distancia de 15 cm", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoCModulo visitaId={visitaId} />);
      await esperarSiembra();
      await db.peri_colimacion.update(visitaId, { distancia_foco_piel_min_cm: 15 });
      expect(await within(seccion("3.A.3")).findByText("No conforme")).toBeTruthy();
    });

    it("concepto en vivo: No conforme con campo de 7 cm", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoCModulo visitaId={visitaId} />);
      await esperarSiembra();
      await db.peri_colimacion.update(visitaId, {
        distancia_foco_piel_min_cm: 25,
        diametro_campo_medido_cm: 7,
      });
      expect(await within(seccion("3.A.3")).findByText("No conforme")).toBeTruthy();
    });
  });

  describe("3.A.9 sistema sin película", () => {
    it.each(["Digital", "Digitalizado"])(
      "%s: selector deshabilitado, aviso y No aplica; nunca escribe resultado",
      async (sistema) => {
        const visitaId = await sembrarVisita(sistema);
        render(<PeriGrupoCModulo visitaId={visitaId} />);
        await esperarSiembra();
        await waitFor(() => expect(selector()).toHaveProperty("disabled", true));
        expect(screen.getByText(/no aplica a sistemas sin película/i)).toBeTruthy();
        expect(await within(seccion("3.A.9")).findByText("No aplica")).toBeTruthy();
        fireEvent.change(selector(), { target: { value: "Visible" } });
        await new Promise((r) => setTimeout(r, 100));
        const llamadas = vi
          .mocked(updateAndSync)
          .mock.calls.filter(([tabla]) => tabla === "peri_procesamiento");
        expect(llamadas).toHaveLength(0);
        expect((await db.peri_procesamiento.get(visitaId))?.resultado).toBeUndefined();
      }
    );
  });

  describe("3.A.9 sistema con película", () => {
    it.each([
      ["Análogo: Revelado manual"],
      ["Análogo: Revelado automático"],
      ["No Aplica"],
      ["Monitor análogo"],
      [undefined],
    ])("%s se trata como película: selector habilitado, sin aviso", async (sistema) => {
      const visitaId = await sembrarVisita(sistema);
      render(<PeriGrupoCModulo visitaId={visitaId} />);
      await esperarSiembra();
      await waitFor(() => expect(selector()).toHaveProperty("disabled", false));
      expect(screen.queryByText(/no aplica a sistemas sin película/i)).toBeNull();
      expect(within(seccion("3.A.9")).getByText("Pendiente")).toBeTruthy();
    });

    it('"No visible" persiste No_visible y muestra Conforme', async () => {
      const visitaId = await sembrarVisita("Análogo: Revelado manual");
      render(<PeriGrupoCModulo visitaId={visitaId} />);
      await esperarSiembra();
      fireEvent.change(selector(), { target: { value: "No_visible" } });
      await waitFor(async () =>
        expect((await db.peri_procesamiento.get(visitaId))?.resultado).toBe("No_visible")
      );
      expect(updateAndSync).toHaveBeenCalledWith("peri_procesamiento", visitaId, {
        resultado: "No_visible",
      });
      expect(await within(seccion("3.A.9")).findByText("Conforme")).toBeTruthy();
    });

    it('"Visible" persiste Visible y muestra No conforme', async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoCModulo visitaId={visitaId} />);
      await esperarSiembra();
      fireEvent.change(selector(), { target: { value: "Visible" } });
      await waitFor(async () =>
        expect((await db.peri_procesamiento.get(visitaId))?.resultado).toBe("Visible")
      );
      expect(await within(seccion("3.A.9")).findByText("No conforme")).toBeTruthy();
    });

    it("si falla la escritura registra el error con el logger", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoCModulo visitaId={visitaId} />);
      await esperarSiembra();
      const error = vi.spyOn(logger, "error").mockImplementation(() => {});
      vi.mocked(updateAndSync).mockRejectedValueOnce(new Error("boom"));
      fireEvent.change(selector(), { target: { value: "Visible" } });
      await waitFor(() =>
        expect(error).toHaveBeenCalledWith("peri:grupo-c", expect.any(String), expect.any(Error))
      );
    });
  });
});
