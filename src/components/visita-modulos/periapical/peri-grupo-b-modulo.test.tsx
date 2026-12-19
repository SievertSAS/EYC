import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import type { RaysafeRow } from "@/lib/equipos/pruebas/raysafe/parser";
import type { PeriRaysafeMedicion, PeriRaysafeSetup } from "@/lib/equipos/periapical/db/types";
import { idPorClave } from "@/lib/supabase/semillas";

vi.mock("@/components/role-provider", () => ({
  useRole: () => ({ role: { usuarioId: "u1", cargo: "tecnico", nombre: "Tec" } }),
}));
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/lib/supabase/sync-engine", async () =>
  (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
);
vi.mock("@/lib/equipos/raysafe-archivo", () => ({ parseRaysafeFile: vi.fn() }));

import { deleteAndSync, pushSingle, updateAndSync } from "@/lib/supabase/sync-engine";
import { parseRaysafeFile } from "@/lib/equipos/raysafe-archivo";
import { PeriGrupoBModulo } from "./peri-grupo-b-modulo";

const AHORA = "2026-01-01T00:00:00.000Z";
// La siembra por defecto crea 9 tomas de a una (índice único). Con la máquina
// cargada (suite completa con cobertura) supera el segundo por defecto.
const ESPERA_SIEMBRA = { timeout: 10_000, interval: 50 };

async function sembrarVisita(): Promise<string> {
  const { visita } = await seedGraph({
    estadoVisita: "en_progreso",
    tecnicoId: "u1",
    tipoEquipo: "PERIAPICAL",
  });
  return visita!.id!;
}

function toma(
  visitaId: string,
  n: number,
  grupo: number,
  extra: Partial<PeriRaysafeMedicion> = {}
): PeriRaysafeMedicion {
  return {
    id: `toma-${visitaId}-${n}`,
    visita_id: visitaId,
    tipo_medicion: "principal",
    grupo_numero: grupo,
    toma_numero: n,
    creado_en: AHORA,
    sync_status: "synced",
    last_modified: AHORA,
    ...extra,
  };
}

async function sembrarTomas(
  visitaId: string,
  filas: [number, number, Partial<PeriRaysafeMedicion>?][]
) {
  for (const [n, g, extra] of filas)
    await db.conv_raysafe_mediciones.add(toma(visitaId, n, g, extra));
}

async function sembrarSetup(visitaId: string, extra: Partial<PeriRaysafeSetup> = {}) {
  await db.conv_raysafe_setup.add({
    id: visitaId,
    visita_id: visitaId,
    distancia_foco_sensor_cm: 100,
    unidad_kerma: "mgy",
    creado_en: AHORA,
    sync_status: "synced",
    last_modified: AHORA,
    ...extra,
  });
}

const todas = (visitaId: string) =>
  db.conv_raysafe_mediciones.where("visita_id").equals(visitaId).sortBy("toma_numero");

async function esperarModulo() {
  await screen.findByText(/Volver al workspace/i);
}

/** Módulo montado y la siembra por defecto (3 bloques × 3 tomas) ya completa. */
async function esperarSiembra() {
  await esperarModulo();
  await waitFor(
    async () => expect(await db.conv_raysafe_mediciones.count()).toBe(9),
    ESPERA_SIEMBRA
  );
  await waitFor(async () => expect(await db.conv_raysafe_setup.count()).toBe(1), ESPERA_SIEMBRA);
  await new Promise((r) => setTimeout(r, 30));
}

const bloque = (n: number) => screen.findByRole("group", { name: `Bloque ${n}` });

function filaRs(numero: number, extra: Partial<RaysafeRow> = {}): RaysafeRow {
  return {
    numero,
    kv: null,
    dosis_mgy: null,
    tiempo_s: null,
    chr_mmal: null,
    rendimiento_mgy_min: null,
    ...extra,
  };
}

function cargarArchivo(nombre = "raysafe.tsv") {
  const input = screen.getByLabelText("Archivo RaySafe") as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(["x"], nombre)] } });
}

describe("PeriGrupoBModulo — RaySafe 3.A.4 a 3.A.8", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.mocked(updateAndSync).mockClear();
    vi.mocked(deleteAndSync).mockClear();
    vi.mocked(pushSingle).mockClear();
    vi.mocked(parseRaysafeFile).mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe("siembra (3a.3)", () => {
    it("crea el setup con id = visitaId, unidad_kerma mgy y distancia 100", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarSiembra();
      const setup = await db.conv_raysafe_setup.get(visitaId);
      expect(setup).toMatchObject({
        id: visitaId,
        visita_id: visitaId,
        unidad_kerma: "mgy",
        distancia_foco_sensor_cm: 100,
        sync_status: "pending",
      });
    });

    it("siembra 3 bloques × 3 tomas (1–9) principales, sin técnica inventada", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarSiembra();
      const filas = await todas(visitaId);
      expect(filas.map((f) => f.toma_numero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(filas.map((f) => f.grupo_numero)).toEqual([1, 1, 1, 2, 2, 2, 3, 3, 3]);
      expect(filas.every((f) => f.tipo_medicion === "principal")).toBe(true);
      expect(filas.every((f) => f.kv_nominal == null && f.sync_status === "pending")).toBe(true);
    });

    it("StrictMode (doble montaje) no duplica el setup ni las tomas", async () => {
      const visitaId = await sembrarVisita();
      render(
        <StrictMode>
          <PeriGrupoBModulo visitaId={visitaId} />
        </StrictMode>
      );
      await esperarSiembra();
      await new Promise((r) => setTimeout(r, 100));
      expect(await db.conv_raysafe_setup.count()).toBe(1);
      expect((await todas(visitaId)).map((f) => f.toma_numero)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9,
      ]);
    });

    it("un setup ya existente no se pisa", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId, { distancia_foco_sensor_cm: 80, unidad_kerma: "ugy" });
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarSiembra();
      expect(await db.conv_raysafe_setup.get(visitaId)).toMatchObject({
        distancia_foco_sensor_cm: 80,
        unidad_kerma: "ugy",
      });
    });

    it("con tomas ya existentes no siembra las 9 por defecto", async () => {
      const visitaId = await sembrarVisita();
      await sembrarTomas(visitaId, [[1, 1]]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await waitFor(
        async () => expect(await db.conv_raysafe_setup.count()).toBe(1),
        ESPERA_SIEMBRA
      );
      await new Promise((r) => setTimeout(r, 100));
      expect(await db.conv_raysafe_mediciones.count()).toBe(1);
    });

    it("una toma soft-deleted también impide la siembra por defecto", async () => {
      const visitaId = await sembrarVisita();
      await sembrarTomas(visitaId, [[1, 1, { deleted_at: AHORA }]]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await waitFor(
        async () => expect(await db.conv_raysafe_setup.count()).toBe(1),
        ESPERA_SIEMBRA
      );
      await new Promise((r) => setTimeout(r, 100));
      expect(await db.conv_raysafe_mediciones.count()).toBe(1);
    });
  });

  describe("tomas, series y técnica del bloque (3a.4)", () => {
    it("agregar una toma en el bloque 2 con el bloque 1 en 1–3 le da toma 4", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [
        [1, 1],
        [2, 1],
        [3, 1],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      fireEvent.click(await screen.findByRole("button", { name: "Agregar toma al bloque 2" }));
      await waitFor(async () => expect(await db.conv_raysafe_mediciones.count()).toBe(4));
      const nueva = (await todas(visitaId)).find((f) => f.toma_numero === 4);
      expect(nueva).toMatchObject({
        grupo_numero: 2,
        tipo_medicion: "principal",
        sync_status: "pending",
      });
      expect(await within(await bloque(2)).findByRole("row", { name: "Toma 4" })).toBeTruthy();
    });

    it("la numeración cuenta las tomas soft-deleted: borrada la 9 la siguiente es la 10", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [
        [1, 1],
        [2, 1],
        [3, 1],
        [4, 2],
        [5, 2],
        [6, 2],
        [7, 3],
        [8, 3],
        [9, 3, { deleted_at: AHORA }],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      fireEvent.click(await screen.findByRole("button", { name: "Agregar toma al bloque 3" }));
      await waitFor(async () => expect(await db.conv_raysafe_mediciones.count()).toBe(10));
      const nueva = (await todas(visitaId)).find((f) => f.toma_numero === 10);
      expect(nueva).toMatchObject({ grupo_numero: 3 });
      expect((await todas(visitaId)).filter((f) => f.toma_numero === 9)).toHaveLength(1);
    });

    it("la toma nueva hereda la técnica nominal de la última toma del bloque", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [
        [1, 1, { kv_nominal: 70, ma_nominal: 8, tiempo_nominal_s: 0.5, mas_nominal: 4 }],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      fireEvent.click(await screen.findByRole("button", { name: "Agregar toma al bloque 1" }));
      await waitFor(async () => expect(await db.conv_raysafe_mediciones.count()).toBe(2));
      const nueva = (await todas(visitaId)).find((f) => f.toma_numero === 2);
      expect(nueva).toMatchObject({
        kv_nominal: 70,
        ma_nominal: 8,
        tiempo_nominal_s: 0.5,
        mas_nominal: 4,
      });
    });

    it("dos clics seguidos agregan una sola toma (lock)", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [[1, 1]]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      const boton = await screen.findByRole("button", { name: "Agregar toma al bloque 1" });
      fireEvent.click(boton);
      fireEvent.click(boton);
      await waitFor(async () => expect(await db.conv_raysafe_mediciones.count()).toBe(2));
      await new Promise((r) => setTimeout(r, 100));
      expect(await db.conv_raysafe_mediciones.count()).toBe(2);
    });

    it("«Agregar serie de kVp» agrega 3 tomas consecutivas por siguienteToma", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [
        [1, 1],
        [2, 1],
        [3, 1],
        [4, 2],
        [5, 2],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      fireEvent.click(
        await screen.findByRole("button", { name: "Agregar serie de kVp al bloque 2" })
      );
      await waitFor(async () => expect(await db.conv_raysafe_mediciones.count()).toBe(8));
      const nuevas = (await todas(visitaId)).filter((f) => f.toma_numero > 5);
      expect(nuevas.map((f) => f.toma_numero)).toEqual([6, 7, 8]);
      expect(nuevas.every((f) => f.grupo_numero === 2 && f.tipo_medicion === "principal")).toBe(
        true
      );
    });

    it("el bloque del kVp clínico (3) no ofrece series extra de kVp", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [[1, 3]]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      await screen.findByRole("button", { name: "Agregar toma al bloque 3" });
      expect(screen.queryByRole("button", { name: "Agregar serie de kVp al bloque 3" })).toBeNull();
      expect(screen.getByRole("button", { name: "Agregar serie de kVp al bloque 1" })).toBeTruthy();
    });

    it("editar la técnica nominal del bloque se propaga a todas sus tomas y no a otro bloque", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [
        [1, 1],
        [2, 1],
        [3, 1],
        [4, 2],
        [5, 2],
        [6, 2],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      const kv = await screen.findByLabelText("kV nominal bloque 2");
      fireEvent.change(kv, { target: { value: "70" } });
      fireEvent.blur(kv);
      await waitFor(async () => {
        const filas = await todas(visitaId);
        expect(filas.filter((f) => f.grupo_numero === 2).map((f) => f.kv_nominal)).toEqual([
          70, 70, 70,
        ]);
      });
      const filas = await todas(visitaId);
      expect(filas.filter((f) => f.grupo_numero === 1).every((f) => f.kv_nominal == null)).toBe(
        true
      );
    });

    it("mA y t del bloque completan el mAs en cada toma (mA × t = mAs)", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [
        [1, 1],
        [2, 1],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      const ma = await screen.findByLabelText("mA nominal bloque 1");
      fireEvent.change(ma, { target: { value: "8" } });
      fireEvent.blur(ma);
      await waitFor(async () =>
        expect((await todas(visitaId)).map((f) => f.ma_nominal)).toEqual([8, 8])
      );
      const t = await screen.findByLabelText("t nominal bloque 1");
      fireEvent.change(t, { target: { value: "0.5" } });
      fireEvent.blur(t);
      await waitFor(async () => {
        const filas = await todas(visitaId);
        expect(filas.map((f) => f.mas_nominal)).toEqual([4, 4]);
      });
    });

    it("editar la técnica de una sola toma no toca las demás del bloque", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [
        [1, 1],
        [2, 1],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      const kv = await screen.findByLabelText("kV nominal toma 2");
      fireEvent.change(kv, { target: { value: "90" } });
      fireEvent.blur(kv);
      await waitFor(async () =>
        expect((await todas(visitaId)).map((f) => f.kv_nominal)).toEqual([undefined, 90])
      );
    });

    it("eliminar una toma la marca soft-deleted vía deleteAndSync y desaparece de la tabla", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [
        [1, 1],
        [2, 1],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      fireEvent.click(await screen.findByRole("button", { name: "Eliminar toma 2" }));
      await waitFor(() => expect(screen.queryByRole("row", { name: "Toma 2" })).toBeNull());
      expect(deleteAndSync).toHaveBeenCalledWith("conv_raysafe_mediciones", `toma-${visitaId}-2`);
      expect((await db.conv_raysafe_mediciones.get(`toma-${visitaId}-2`))?.deleted_at).toBeTruthy();
    });

    it("la unidad de kerma y la distancia del setup se persisten con updateAndSync", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [[1, 1]]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      fireEvent.change(await screen.findByLabelText("Unidad de kerma (RaySafe)"), {
        target: { value: "ugy" },
      });
      await waitFor(async () =>
        expect((await db.conv_raysafe_setup.get(visitaId))?.unidad_kerma).toBe("ugy")
      );
      expect(updateAndSync).toHaveBeenCalledWith("conv_raysafe_setup", visitaId, {
        unidad_kerma: "ugy",
      });
    });
  });

  describe("importación de archivo (3a.5)", () => {
    it("renumera la importación después del máximo: existentes 1–5, importadas 6–8", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [
        [1, 1],
        [2, 1],
        [3, 1],
        [4, 2],
        [5, 2],
      ]);
      vi.mocked(parseRaysafeFile).mockResolvedValue([
        filaRs(1, { kv: 70.2, dosis_mgy: 1.1, tiempo_s: 0.51, chr_mmal: 2.2 }),
        filaRs(2, { kv: 70.4, dosis_mgy: 1.2, tiempo_s: 0.5, chr_mmal: 2.3 }),
        filaRs(3, { kv: 70.1, dosis_mgy: 1.3, tiempo_s: 0.49, chr_mmal: 2.1 }),
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      fireEvent.change(await screen.findByLabelText("Bloque de destino de la importación"), {
        target: { value: "3" },
      });
      cargarArchivo();
      await waitFor(async () => expect(await db.conv_raysafe_mediciones.count()).toBe(8));
      const nuevas = (await todas(visitaId)).filter((f) => f.toma_numero > 5);
      expect(nuevas.map((f) => f.toma_numero)).toEqual([6, 7, 8]);
      expect(nuevas.every((f) => f.tipo_medicion === "principal" && f.grupo_numero === 3)).toBe(
        true
      );
      expect(nuevas[0]).toMatchObject({
        kv_medido: 70.2,
        dosis_medida_mgy: 1.1,
        tiempo_medido_s: 0.51,
        chr_medido_mmal: 2.2,
        sync_status: "pending",
      });
      expect(nuevas[2]).toMatchObject({ kv_medido: 70.1, dosis_medida_mgy: 1.3 });
    });

    it("cuenta las tomas soft-deleted al renumerar (borrada la 5, la importación arranca en 6)", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [
        [1, 1],
        [2, 1],
        [3, 1],
        [4, 2],
        [5, 2, { deleted_at: AHORA }],
      ]);
      vi.mocked(parseRaysafeFile).mockResolvedValue([filaRs(1, { kv: 70 }), filaRs(2, { kv: 71 })]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      cargarArchivo();
      await waitFor(async () => expect(await db.conv_raysafe_mediciones.count()).toBe(7));
      expect((await todas(visitaId)).map((f) => f.toma_numero)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    });

    it("las filas importadas heredan la técnica nominal del bloque destino", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [
        [1, 1, { kv_nominal: 70, ma_nominal: 8, tiempo_nominal_s: 0.5, mas_nominal: 4 }],
      ]);
      vi.mocked(parseRaysafeFile).mockResolvedValue([filaRs(1, { kv: 69.9 })]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      cargarArchivo();
      await waitFor(async () => expect(await db.conv_raysafe_mediciones.count()).toBe(2));
      const importada = (await todas(visitaId)).find((f) => f.toma_numero === 2);
      expect(importada).toMatchObject({
        kv_nominal: 70,
        ma_nominal: 8,
        mas_nominal: 4,
        kv_medido: 69.9,
      });
    });

    it("un segundo cambio de archivo mientras importa no duplica la importación (lock)", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [[1, 1]]);
      let resolver: (r: RaysafeRow[]) => void = () => {};
      vi.mocked(parseRaysafeFile).mockImplementation(
        () => new Promise<RaysafeRow[]>((res) => (resolver = res))
      );
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      cargarArchivo("a.tsv");
      cargarArchivo("b.tsv");
      resolver([filaRs(1, { kv: 70 }), filaRs(2, { kv: 71 })]);
      await waitFor(async () => expect(await db.conv_raysafe_mediciones.count()).toBe(3));
      await new Promise((r) => setTimeout(r, 100));
      expect(parseRaysafeFile).toHaveBeenCalledTimes(1);
      expect(await db.conv_raysafe_mediciones.count()).toBe(3);
    });

    it("un archivo sin filas no escribe nada y avisa", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [[1, 1]]);
      vi.mocked(parseRaysafeFile).mockResolvedValue([]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      cargarArchivo();
      expect(await screen.findByText(/no contiene filas/i)).toBeTruthy();
      expect(await db.conv_raysafe_mediciones.count()).toBe(1);
    });

    it("si el parser falla lo registra con el logger (peri:raysafe), avisa y libera el lock", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [[1, 1]]);
      const spy = vi.spyOn(logger, "error").mockImplementation(() => {});
      const error = new Error("xlsx corrupto");
      vi.mocked(parseRaysafeFile).mockRejectedValueOnce(error);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      cargarArchivo("malo.xlsx");
      expect(await screen.findByText(/No se pudo leer el archivo/i)).toBeTruthy();
      expect(spy).toHaveBeenCalledWith("peri:raysafe", expect.any(String), error);
      expect(await db.conv_raysafe_mediciones.count()).toBe(1);

      // el lock se liberó: un segundo intento válido sí importa
      vi.mocked(parseRaysafeFile).mockResolvedValue([filaRs(1, { kv: 70 })]);
      cargarArchivo("bueno.tsv");
      await waitFor(async () => expect(await db.conv_raysafe_mediciones.count()).toBe(2));
    });
  });

  describe("resultados en vivo 3.A.4–3.A.8 (3a.6)", () => {
    const resultado = (codigo: string) =>
      screen.findByRole("region", { name: `Resultado ${codigo}` });

    it("sin datos medidos todas las pruebas quedan Pendiente", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      await sembrarTomas(visitaId, [[1, 1]]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      for (const codigo of ["3.A.4", "3.A.5", "3.A.6", "3.A.7", "3.A.8"]) {
        expect(await within(await resultado(codigo)).findByText("Pendiente")).toBeTruthy();
      }
    });

    it("3.A.4/3.A.5/3.A.6: el concepto sale de los evaluadores PERIAPICAL y se actualiza al editar una toma", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      const base = { kv_nominal: 70, tiempo_nominal_s: 0.5, ma_nominal: 8, mas_nominal: 4 };
      await sembrarTomas(visitaId, [
        [1, 3, { ...base, kv_medido: 70, tiempo_medido_s: 0.5, chr_medido_mmal: 1.6 }],
        [2, 3, { ...base, kv_medido: 70, tiempo_medido_s: 0.5, chr_medido_mmal: 1.6 }],
        [3, 3, { ...base, kv_medido: 70, tiempo_medido_s: 0.5, chr_medido_mmal: 1.6 }],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      for (const codigo of ["3.A.4", "3.A.5", "3.A.6"]) {
        expect(await within(await resultado(codigo)).findByText("Conforme")).toBeTruthy();
      }

      // t medido 0.9 s contra 0.5 s nominal: fuera de ±10 % -> No conforme (solo 3.A.4)
      const t = await screen.findByLabelText("t medido toma 1");
      fireEvent.change(t, { target: { value: "0.9" } });
      fireEvent.blur(t);
      expect(await within(await resultado("3.A.4")).findByText("No conforme")).toBeTruthy();
      expect(within(await resultado("3.A.5")).getByText("Conforme")).toBeTruthy();

      // kV medido 90 contra 70 nominal -> 3.A.5 No conforme; CHR 1.0 < 1.5 mmAl -> 3.A.6 No conforme
      const kv = await screen.findByLabelText("kV medido toma 2");
      fireEvent.change(kv, { target: { value: "90" } });
      fireEvent.blur(kv);
      const chr = await screen.findByLabelText("CHR medido toma 3");
      fireEvent.change(chr, { target: { value: "1" } });
      fireEvent.blur(chr);
      expect(await within(await resultado("3.A.5")).findByText("No conforme")).toBeTruthy();
      expect(await within(await resultado("3.A.6")).findByText("No conforme")).toBeTruthy();
    });

    it("3.A.7: sin línea base el kerma medio del bloque 3 (convertido a mGy) queda como candidato", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId, { unidad_kerma: "ugy" });
      const base = { kv_nominal: 70, mas_nominal: 4, ma_nominal: 8, tiempo_nominal_s: 0.5 };
      await sembrarTomas(visitaId, [
        [1, 3, { ...base, dosis_medida_mgy: 1000 }],
        [2, 3, { ...base, dosis_medida_mgy: 3000 }],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      const region = await resultado("3.A.7");
      // 1000 y 3000 µGy -> 1 y 3 mGy -> media 2 mGy
      expect(await within(region).findByText(/línea base.*2,00 mGy/i)).toBeTruthy();
      expect(within(region).getByText("Conforme")).toBeTruthy();
    });

    it("3.A.7: con línea base del equipo compara contra ella (±20 %)", async () => {
      const visitaId = await sembrarVisita();
      const visita = await db.visitas.get(visitaId);
      await db.peri_valores_base.add({
        id: visita!.equipo_id!,
        equipo_id: visita!.equipo_id!,
        kerma_base_mgy: 2,
        tecnica_kv: 70,
        creado_en: AHORA,
        sync_status: "synced",
        last_modified: AHORA,
      });
      await sembrarSetup(visitaId, { unidad_kerma: "mgy" });
      const base = { kv_nominal: 70, mas_nominal: 4, ma_nominal: 8, tiempo_nominal_s: 0.5 };
      await sembrarTomas(visitaId, [
        [1, 3, { ...base, dosis_medida_mgy: 3 }],
        [2, 3, { ...base, dosis_medida_mgy: 3 }],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      const region = await resultado("3.A.7");
      // 3 mGy contra 2 mGy: +50 % -> fuera de ±20 %
      expect(await within(region).findByText("No conforme")).toBeTruthy();
      expect(within(region).getByText(/50,0 ?%/)).toBeTruthy();
    });

    it("3.A.8: rendimiento, CV y linealidad entre bloques consecutivos", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId, { distancia_foco_sensor_cm: 100 });
      // Rendimiento = kerma(mGy) · 1000 / mAs a 1 m; carga = t · mA.
      // Bloque 1: 1 mGy a 2 mAs (t 0.25 · 8 mA) = 500 µGy/mAs; bloque 3: 2 mGy a 4 mAs = 500 µGy/mAs.
      const b1 = {
        kv_nominal: 70,
        ma_nominal: 8,
        tiempo_nominal_s: 0.25,
        tiempo_medido_s: 0.25,
        dosis_medida_mgy: 1,
      };
      const b3 = {
        kv_nominal: 70,
        ma_nominal: 8,
        tiempo_nominal_s: 0.5,
        tiempo_medido_s: 0.5,
        dosis_medida_mgy: 2,
      };
      await sembrarTomas(visitaId, [
        [1, 1, b1],
        [2, 1, b1],
        [3, 1, b1],
        [7, 3, b3],
        [8, 3, b3],
        [9, 3, b3],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      const region = await resultado("3.A.8");
      expect(await within(region).findByText("Conforme")).toBeTruthy();
      expect(within(region).getByText(/Linealidad máx\.: 0,00 ?%/)).toBeTruthy();
      expect(within(region).getByText(/CV máx\.: 0,00 ?%/)).toBeTruthy();
      expect(within(region).getAllByText(/Bloque [13]:/)).toHaveLength(2);
    });

    it("3.A.8: un rendimiento por debajo de 25 µGy/mAs es No conforme", async () => {
      const visitaId = await sembrarVisita();
      await sembrarSetup(visitaId);
      // 0.001 mGy a 2 mAs = 0.5 µGy/mAs
      const flojo = {
        kv_nominal: 70,
        ma_nominal: 8,
        tiempo_nominal_s: 0.25,
        tiempo_medido_s: 0.25,
        dosis_medida_mgy: 0.001,
      };
      await sembrarTomas(visitaId, [
        [1, 1, flojo],
        [2, 1, flojo],
        [3, 1, flojo],
        [7, 3, flojo],
        [8, 3, flojo],
        [9, 3, flojo],
      ]);
      render(<PeriGrupoBModulo visitaId={visitaId} />);
      await esperarModulo();
      expect(await within(await resultado("3.A.8")).findByText("No conforme")).toBeTruthy();
    });
  });
});

// #275 PR 4: las tomas que agrega o importa el usuario tienen el id determinista
// de su clave (visita|toma), así dos dispositivos producen la misma fila.
describe("PeriGrupoBModulo — ids por clave lógica en tomas del usuario (#275)", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.mocked(parseRaysafeFile).mockReset();
  });
  afterEach(() => cleanup());

  it("agregar una toma: id = idPorClave(visita|toma) y SIN marca de semilla", async () => {
    const visitaId = await sembrarVisita();
    await sembrarSetup(visitaId);
    await sembrarTomas(visitaId, [[1, 1]]);
    render(<PeriGrupoBModulo visitaId={visitaId} />);
    await esperarModulo();
    fireEvent.click(await screen.findByRole("button", { name: "Agregar toma al bloque 2" }));
    await waitFor(async () => expect(await db.conv_raysafe_mediciones.count()).toBe(2));
    const nueva = (await todas(visitaId)).find((f) => f.toma_numero === 2)!;
    expect(nueva.id).toBe(
      await idPorClave("conv_raysafe_mediciones", { visita_id: visitaId, toma_numero: 2 })
    );
    expect(nueva).not.toHaveProperty("semilla_local");
  });

  it("importar un archivo: cada toma importada lleva el id de su clave", async () => {
    const visitaId = await sembrarVisita();
    await sembrarSetup(visitaId);
    await sembrarTomas(visitaId, [[1, 1]]);
    vi.mocked(parseRaysafeFile).mockResolvedValue([filaRs(1, { kv: 70 }), filaRs(2, { kv: 71 })]);
    render(<PeriGrupoBModulo visitaId={visitaId} />);
    await esperarModulo();
    cargarArchivo();
    await waitFor(async () => expect(await db.conv_raysafe_mediciones.count()).toBe(3));
    const nuevas = (await todas(visitaId)).filter((f) => f.toma_numero > 1);
    for (const f of nuevas) {
      expect(f.id).toBe(
        await idPorClave("conv_raysafe_mediciones", {
          visita_id: visitaId,
          toma_numero: f.toma_numero,
        })
      );
      expect(f).not.toHaveProperty("semilla_local");
      expect(f.sync_status).toBe("pending");
    }
  });
});
