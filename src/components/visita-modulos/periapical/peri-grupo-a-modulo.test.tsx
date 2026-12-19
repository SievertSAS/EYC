import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import type {
  PeriLevantamientoSetup,
  PeriMedicionRadiometrica,
} from "@/lib/equipos/periapical/db/types";

vi.mock("@/components/role-provider", () => ({
  useRole: () => ({ role: { usuarioId: "u1", cargo: "tecnico", nombre: "Tec" } }),
}));
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/lib/supabase/sync-engine", async () =>
  (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
);

import { deleteAndSync, pushSingle, updateAndSync } from "@/lib/supabase/sync-engine";
import { PeriGrupoAModulo } from "./peri-grupo-a-modulo";

const AHORA = "2026-01-01T00:00:00.000Z";

async function sembrarVisita(extra: Record<string, unknown> = {}): Promise<string> {
  const { visita } = await seedGraph({
    estadoVisita: "en_progreso",
    tecnicoId: "u1",
    tipoEquipo: "PERIAPICAL",
  });
  if (Object.keys(extra).length > 0) await db.visitas.update(visita!.id!, extra);
  return visita!.id!;
}

function setup(visitaId: string, extra: Partial<PeriLevantamientoSetup> = {}) {
  return {
    id: visitaId,
    visita_id: visitaId,
    w_estandar: 4,
    semanas_laborales: 50,
    creado_en: AHORA,
    sync_status: "synced" as const,
    last_modified: AHORA,
    ...extra,
  };
}

function medicion(
  visitaId: string,
  n: number,
  extra: Partial<PeriMedicionRadiometrica> = {}
): PeriMedicionRadiometrica & { id: string } {
  return {
    id: `m${n}-${visitaId}`,
    visita_id: visitaId,
    punto_numero: n,
    ubicacion_descripcion: `Punto ${n}`,
    factor_ocupacion_t: 1,
    factor_uso_u: 1,
    creado_en: AHORA,
    sync_status: "synced",
    last_modified: AHORA,
    ...extra,
  };
}

async function esperarModulo() {
  await screen.findByText(/Volver al workspace/i);
}

async function ponerLectura(n: number, valor: string) {
  const input = await screen.findByLabelText(`Lectura punto ${n} (μSv/h)`);
  fireEvent.change(input, { target: { value: valor } });
  fireEvent.blur(input);
}

/** Fila del punto `n`: el concepto se busca solo ahí (la inspección 3.A.2 también muestra conceptos). */
async function filaPunto(n: number) {
  const input = await screen.findByLabelText(`Lectura punto ${n} (μSv/h)`);
  return within(input.closest("tr") as HTMLElement);
}

async function ponerArea(n: number, valor: string) {
  const sel = await screen.findByLabelText(`Tipo de área punto ${n}`);
  fireEvent.change(sel, { target: { value: valor } });
}

describe("PeriGrupoAModulo — levantamiento 3.A.1", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.mocked(updateAndSync).mockClear();
    vi.mocked(deleteAndSync).mockClear();
    vi.mocked(pushSingle).mockClear();
  });
  afterEach(() => cleanup());

  describe("siembra del setup (2a.1)", () => {
    it("StrictMode (doble montaje) crea una sola fila con id = visitaId, W 4 y 50 semanas", async () => {
      const visitaId = await sembrarVisita();
      render(
        <StrictMode>
          <PeriGrupoAModulo visitaId={visitaId} />
        </StrictMode>
      );
      await waitFor(async () => expect(await db.conv_levantamiento_setup.count()).toBe(1));
      await new Promise((r) => setTimeout(r, 40));
      const filas = await db.conv_levantamiento_setup.toArray();
      expect(filas).toHaveLength(1);
      expect(filas[0]).toMatchObject({
        id: visitaId,
        visita_id: visitaId,
        w_estandar: 4,
        semanas_laborales: 50,
      });
      expect(pushSingle).toHaveBeenCalledWith("conv_levantamiento_setup", visitaId);
    });

    it("un segundo montaje (desmontar y volver a montar) no duplica la fila", async () => {
      const visitaId = await sembrarVisita();
      const primero = render(<PeriGrupoAModulo visitaId={visitaId} />);
      await waitFor(async () => expect(await db.conv_levantamiento_setup.count()).toBe(1));
      primero.unmount();
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      await new Promise((r) => setTimeout(r, 40));
      expect(await db.conv_levantamiento_setup.count()).toBe(1);
    });

    it("un setup preexistente no se sobrescribe ni se vuelve a sembrar", async () => {
      const visitaId = await sembrarVisita();
      await db.conv_levantamiento_setup.add(
        setup(visitaId, { id: "setup-previo", semanas_laborales: 30, tecnica_ma: 12 })
      );
      render(
        <StrictMode>
          <PeriGrupoAModulo visitaId={visitaId} />
        </StrictMode>
      );
      await esperarModulo();
      await new Promise((r) => setTimeout(r, 40));
      const filas = await db.conv_levantamiento_setup.toArray();
      expect(filas).toHaveLength(1);
      expect(filas[0]).toMatchObject({ id: "setup-previo", semanas_laborales: 30, tecnica_ma: 12 });
      expect(pushSingle).not.toHaveBeenCalledWith("conv_levantamiento_setup", expect.anything());
    });
  });

  describe("dosis y concepto por punto (2a.2)", () => {
    async function conPunto(extraSetup: Partial<PeriLevantamientoSetup> = {}) {
      const visitaId = await sembrarVisita();
      await db.conv_levantamiento_setup.add(setup(visitaId, { tecnica_ma: 8, ...extraSetup }));
      const m = medicion(visitaId, 1);
      await db.conv_mediciones.add(m);
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      return { visitaId, id: m.id };
    }

    it("msvH 1.5, T 1, U 1, I 8: guarda 0.625 mSv/año, concepto y W/I/U en la fila", async () => {
      const { id } = await conPunto();
      await ponerArea(1, "controlada");
      await ponerLectura(1, "1500");
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(id))?.dosis_anual_msv).toBeCloseTo(0.625, 10)
      );
      const fila = await db.conv_mediciones.get(id);
      expect(fila).toMatchObject({
        concepto: "Conforme",
        carga_trabajo_w: 4,
        corriente_prueba_i: 8,
        factor_uso_u: 1,
        tipo_area: "controlada",
      });
      expect(updateAndSync).toHaveBeenCalledWith(
        "conv_mediciones",
        id,
        expect.objectContaining({ concepto: "Conforme", dosis_anual_msv: expect.closeTo(0.625) })
      );
      expect(await (await filaPunto(1)).findByText("Conforme")).toBeInTheDocument();
    });

    it("área supervisada: el límite es 0.5, la misma dosis queda No_conforme", async () => {
      const { id } = await conPunto();
      await ponerArea(1, "supervisada");
      await ponerLectura(1, "1500");
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(id))?.concepto).toBe("No_conforme")
      );
      expect((await db.conv_mediciones.get(id))?.dosis_anual_msv).toBeCloseTo(0.625, 10);
      expect(await (await filaPunto(1)).findByText("No conforme")).toBeInTheDocument();
    });

    it("cambiar T recalcula y persiste la dosis (T 0.5 -> 0.3125)", async () => {
      const { id } = await conPunto();
      await ponerArea(1, "controlada");
      await ponerLectura(1, "1500");
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(id))?.dosis_anual_msv).toBeCloseTo(0.625, 10)
      );
      fireEvent.change(await screen.findByLabelText("Factor de ocupación T punto 1"), {
        target: { value: "0.5" },
      });
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(id))?.dosis_anual_msv).toBeCloseTo(0.3125, 10)
      );
    });

    it("al cambiar la corriente del setup se recalculan los puntos ya guardados", async () => {
      const { visitaId, id } = await conPunto();
      await ponerArea(1, "controlada");
      await ponerLectura(1, "1500");
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(id))?.dosis_anual_msv).toBeCloseTo(0.625, 10)
      );
      await act(async () => {
        await db.conv_levantamiento_setup.update(visitaId, { tecnica_ma: 4 });
      });
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(id))?.dosis_anual_msv).toBeCloseTo(1.25, 10)
      );
      expect((await db.conv_mediciones.get(id))?.corriente_prueba_i).toBe(4);
    });

    it("sin corriente en el setup no se persiste dosis ni concepto", async () => {
      const visitaId = await sembrarVisita();
      await db.conv_levantamiento_setup.add(setup(visitaId));
      const m = medicion(visitaId, 1, { tipo_area: "controlada" });
      await db.conv_mediciones.add(m);
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      await ponerLectura(1, "1500");
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(m.id))?.tasa_dosis_usv_h).toBe(1500)
      );
      const fila = await db.conv_mediciones.get(m.id);
      expect(fila?.dosis_anual_msv).toBeUndefined();
      expect(fila?.concepto).toBeUndefined();
    });
  });

  describe("setup editable (debounce 600 ms)", () => {
    it("editar la corriente persiste tecnica_ma por updateAndSync y recalcula los puntos", async () => {
      const visitaId = await sembrarVisita();
      await db.conv_levantamiento_setup.add(setup(visitaId, { tecnica_ma: 8 }));
      const m = medicion(visitaId, 1, { tasa_dosis_usv_h: 1500, tipo_area: "controlada" });
      await db.conv_mediciones.add(m);
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(m.id))?.dosis_anual_msv).toBeCloseTo(0.625, 10)
      );
      const corriente = await screen.findByDisplayValue("8");
      fireEvent.change(corriente, { target: { value: "5" } });
      fireEvent.blur(corriente);
      await waitFor(
        async () => expect((await db.conv_levantamiento_setup.get(visitaId))?.tecnica_ma).toBe(5),
        { timeout: 3000 }
      );
      expect(updateAndSync).toHaveBeenCalledWith(
        "conv_levantamiento_setup",
        visitaId,
        expect.objectContaining({ tecnica_ma: 5 })
      );
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(m.id))?.dosis_anual_msv).toBeCloseTo(1, 10)
      );
    });
  });

  describe("nunca W 160 (2a.3)", () => {
    it("un setup sembrado con w_estandar 160 resuelve W = 4 y recalcula una fila vieja", async () => {
      const visitaId = await sembrarVisita();
      await db.conv_levantamiento_setup.add(setup(visitaId, { w_estandar: 160, tecnica_ma: 8 }));
      const m = medicion(visitaId, 1, { tasa_dosis_usv_h: 1500, tipo_area: "controlada" });
      await db.conv_mediciones.add(m);
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(m.id))?.dosis_anual_msv).toBeCloseTo(0.625, 10)
      );
      expect((await db.conv_mediciones.get(m.id))?.carga_trabajo_w).toBe(4);
      expect(screen.queryByText(/160/)).not.toBeInTheDocument();
    });

    it("sin modo fijado usa max(estimada, 4): con precarga 600 rx/sem x 40 mAs, W = 400", async () => {
      const visitaId = await sembrarVisita({ radiografias_por_semana: 600, mas_maximo_usado: 40 });
      await db.conv_levantamiento_setup.add(setup(visitaId, { w_estandar: 160, tecnica_ma: 8 }));
      const m = medicion(visitaId, 1, { tasa_dosis_usv_h: 1500, tipo_area: "controlada" });
      await db.conv_mediciones.add(m);
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(m.id))?.carga_trabajo_w).toBe(400)
      );
      expect((await db.conv_mediciones.get(m.id))?.dosis_anual_msv).toBeCloseTo(62.5, 8);
    });

    it("modo 'tipica' fuerza W estándar del paquete (4), no el de la fila", async () => {
      const visitaId = await sembrarVisita({ radiografias_por_semana: 600, mas_maximo_usado: 40 });
      await db.conv_levantamiento_setup.add(
        setup(visitaId, { w_estandar: 160, tecnica_ma: 8, carga_trabajo_modo: "tipica" })
      );
      const m = medicion(visitaId, 1, { tasa_dosis_usv_h: 1500, tipo_area: "controlada" });
      await db.conv_mediciones.add(m);
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(m.id))?.carga_trabajo_w).toBe(4)
      );
      expect((await db.conv_mediciones.get(m.id))?.dosis_anual_msv).toBeCloseTo(0.625, 10);
    });
  });

  describe("alta y baja de puntos (2a.4)", () => {
    it("doble click en 'Agregar punto' crea una sola fila (lock) y la empuja", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      const boton = await screen.findByRole("button", { name: /Agregar punto de medición/i });
      fireEvent.click(boton);
      fireEvent.click(boton);
      await waitFor(async () => expect(await db.conv_mediciones.count()).toBe(1));
      await new Promise((r) => setTimeout(r, 40));
      const filas = await db.conv_mediciones.toArray();
      expect(filas).toHaveLength(1);
      expect(filas[0]).toMatchObject({ punto_numero: 1, factor_ocupacion_t: 1, factor_uso_u: 1 });
      expect(pushSingle).toHaveBeenCalledWith("conv_mediciones", filas[0].id);
    });

    it("el número del nuevo punto cuenta los borrados (no reutiliza el 2)", async () => {
      const visitaId = await sembrarVisita();
      await db.conv_mediciones.bulkAdd([
        medicion(visitaId, 1),
        medicion(visitaId, 2, { deleted_at: AHORA }),
      ]);
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      fireEvent.click(await screen.findByRole("button", { name: /Agregar punto de medición/i }));
      await waitFor(async () => expect(await db.conv_mediciones.count()).toBe(3));
      const numeros = (await db.conv_mediciones.toArray()).map((m) => m.punto_numero).sort();
      expect(numeros).toEqual([1, 2, 3]);
    });

    it("eliminar un punto lo borra con deleteAndSync (soft delete) y lo oculta", async () => {
      const visitaId = await sembrarVisita();
      const m = medicion(visitaId, 1, { ubicacion_descripcion: "Puerta principal" });
      await db.conv_mediciones.add(m);
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      expect(await screen.findByDisplayValue("Puerta principal")).toBeInTheDocument();
      fireEvent.click(await screen.findByRole("button", { name: "Eliminar punto 1" }));
      await waitFor(() => expect(deleteAndSync).toHaveBeenCalledWith("conv_mediciones", m.id));
      await waitFor(async () =>
        expect((await db.conv_mediciones.get(m.id))?.deleted_at).toBeTruthy()
      );
      await waitFor(() =>
        expect(screen.queryByDisplayValue("Puerta principal")).not.toBeInTheDocument()
      );
    });
  });
});
