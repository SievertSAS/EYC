import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { TIPO_LABELS, type Equipo, type Tubo, type Colimador, type Gantry } from "@/lib/db/types";
import { randomUUID } from "@/lib/uuid";
import { resetTestDb } from "@/test/db-reset";

// ============================================================
//  EquipoFormDialog
//
//  Dos bugs corregidos:
//  1. Misma regresión que UbicacionFormDialog: el modal no repoblaba
//     sus campos al reabrir la misma instancia (handleOpenChange nunca
//     se disparaba al abrir desde el padre).
//  2. Tubo/colimador/gantry no se cargaban al editar un equipo existente
//     y `handleSave` siempre hacía `.add()` — reeditar un equipo
//     duplicaba su tubo/colimador/gantry en vez de actualizarlos.
// ============================================================

vi.mock("@/lib/supabase/sync-engine", () => ({
  pushSingle: vi.fn(),
}));

import { EquipoFormDialog } from "./equipo-form-dialog";

async function seedEquipo(overrides: Partial<Equipo> = {}): Promise<Equipo> {
  const equipo: Equipo = {
    id: randomUUID(),
    ubicacion_id: "ubicacion-1",
    planilla_espacial: false,
    gen_marca: "Siemens",
    ...overrides,
  };
  await db.equipos.add(equipo);
  return equipo;
}

describe("EquipoFormDialog", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  afterEach(() => {
    cleanup();
  });

  it("repuebla la marca del equipo al reabrir la misma instancia con datos actualizados", async () => {
    const equipoV1 = await seedEquipo({ gen_marca: "Siemens" });

    const { rerender } = render(
      <EquipoFormDialog
        open={false}
        onOpenChange={vi.fn()}
        ubicacionId="ubicacion-1"
        equipo={equipoV1}
      />
    );

    rerender(
      <EquipoFormDialog
        open={true}
        onOpenChange={vi.fn()}
        ubicacionId="ubicacion-1"
        equipo={equipoV1}
      />
    );
    await waitFor(() => expect(screen.getByDisplayValue("Siemens")).toBeTruthy());

    const equipoV2: Equipo = { ...equipoV1, gen_marca: "GE Healthcare" };
    rerender(
      <EquipoFormDialog
        open={false}
        onOpenChange={vi.fn()}
        ubicacionId="ubicacion-1"
        equipo={equipoV2}
      />
    );
    rerender(
      <EquipoFormDialog
        open={true}
        onOpenChange={vi.fn()}
        ubicacionId="ubicacion-1"
        equipo={equipoV2}
      />
    );

    await waitFor(() => expect(screen.getByDisplayValue("GE Healthcare")).toBeTruthy());
    expect(screen.queryByDisplayValue("Siemens")).toBeNull();
  });

  it("actualiza el tubo/colimador/gantry existentes al reeditar el equipo, sin duplicarlos", async () => {
    const equipo = await seedEquipo({ gen_marca: "Siemens" });
    const tubo: Tubo = {
      id: randomUUID(),
      equipo_id: equipo.id!,
      marca: "Varian",
      modelo: "A-100",
    };
    const colimador: Colimador = {
      id: randomUUID(),
      equipo_id: equipo.id!,
      marca: "Collimator Co",
    };
    const gantry: Gantry = {
      id: randomUUID(),
      equipo_id: equipo.id!,
      marca: "GantryCo",
    };
    await db.tubos.add(tubo);
    await db.colimadores.add(colimador);
    await db.gantry.add(gantry);

    const onSaved = vi.fn();
    render(
      <EquipoFormDialog
        open={true}
        onOpenChange={vi.fn()}
        ubicacionId="ubicacion-1"
        equipo={equipo}
        onSaved={onSaved}
      />
    );

    // Expandir la sección "Tubo de Rayos X" (colapsada por defecto) y
    // esperar a que la carga async del tubo existente popule el campo.
    fireEvent.click(screen.getByText("Tubo de Rayos X"));
    const tuboModeloInput = await waitFor(() => screen.getByDisplayValue("A-100"));
    fireEvent.change(tuboModeloInput, { target: { value: "A-200" } });

    fireEvent.click(screen.getByRole("button", { name: /^guardar$/i }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());

    const tubos = await db.tubos.toArray();
    expect(tubos).toHaveLength(1);
    expect(tubos[0].id).toBe(tubo.id);
    expect(tubos[0].modelo).toBe("A-200");

    const colimadores = await db.colimadores.toArray();
    expect(colimadores).toHaveLength(1);
    expect(colimadores[0].id).toBe(colimador.id);

    const gantries = await db.gantry.toArray();
    expect(gantries).toHaveLength(1);
    expect(gantries[0].id).toBe(gantry.id);
  });

  it("#10: soft-borra el tubo cuando el usuario limpia todos sus campos", async () => {
    const equipo = await seedEquipo({ gen_marca: "Siemens" });
    const tubo: Tubo = {
      id: randomUUID(),
      equipo_id: equipo.id!,
      marca: "Varian",
      modelo: "A-100",
      numero_serie: "SN-1",
    };
    await db.tubos.add(tubo);

    const onSaved = vi.fn();
    render(
      <EquipoFormDialog
        open={true}
        onOpenChange={vi.fn()}
        ubicacionId="ubicacion-1"
        equipo={equipo}
        onSaved={onSaved}
      />
    );

    fireEvent.click(screen.getByText("Tubo de Rayos X"));
    const marcaInput = await waitFor(() => screen.getByDisplayValue("Varian"));
    fireEvent.change(marcaInput, { target: { value: "" } });
    fireEvent.change(screen.getByDisplayValue("A-100"), { target: { value: "" } });
    fireEvent.change(screen.getByDisplayValue("SN-1"), { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: /^guardar$/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());

    const row = await db.tubos.get(tubo.id);
    expect(row).toBeTruthy();
    expect(row!.deleted_at).toBeTruthy();
    expect(row!.sync_status).toBe("pending");
  });

  it("#10: si falla un write hijo, el update del equipo también se revierte", async () => {
    const equipo = await seedEquipo({ gen_marca: "Siemens", gen_modelo: "OLD" });
    const addSpy = vi.spyOn(db.gantry, "add").mockRejectedValueOnce(new Error("boom"));

    render(
      <EquipoFormDialog
        open={true}
        onOpenChange={vi.fn()}
        ubicacionId="ubicacion-1"
        equipo={equipo}
        onSaved={vi.fn()}
      />
    );

    const modeloInput = await waitFor(() => screen.getByDisplayValue("OLD"));
    fireEvent.change(modeloInput, { target: { value: "NEW" } });

    fireEvent.click(screen.getByText("Gantry (CT)"));
    const gantrySection = screen.getByText("Gantry (CT)").closest("div")!;
    fireEvent.change(within(gantrySection).getAllByRole("textbox")[0], {
      target: { value: "GantryX" },
    });

    fireEvent.click(screen.getByRole("button", { name: /^guardar$/i }));

    await waitFor(() => expect(addSpy).toHaveBeenCalled());
    await waitFor(async () => {
      const fresh = await db.equipos.get(equipo.id!);
      expect(fresh!.gen_modelo).toBe("OLD");
    });
    expect(await db.gantry.where("equipo_id").equals(equipo.id!).count()).toBe(0);
    addSpy.mockRestore();
  });

  it("crea el tubo cuando el equipo todavía no tiene uno", async () => {
    const equipo = await seedEquipo({ gen_marca: "Siemens" });
    const onSaved = vi.fn();

    render(
      <EquipoFormDialog
        open={true}
        onOpenChange={vi.fn()}
        ubicacionId="ubicacion-1"
        equipo={equipo}
        onSaved={onSaved}
      />
    );

    fireEvent.click(screen.getByText("Tubo de Rayos X"));
    const tuboSection = screen.getByText("Tubo de Rayos X").closest("div")!;
    const tuboMarcaInput = await waitFor(() => within(tuboSection).getAllByRole("textbox")[0]);
    fireEvent.change(tuboMarcaInput, { target: { value: "Toshiba" } });

    fireEvent.click(screen.getByRole("button", { name: /^guardar$/i }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const tubos = await db.tubos.toArray();
    expect(tubos).toHaveLength(1);
    expect(tubos[0].marca).toBe("Toshiba");
  });

  describe("#187 — tipo de instalación (fijo / portátil)", () => {
    function abrir(equipo: Equipo, onSaved = vi.fn()) {
      render(
        <EquipoFormDialog
          open={true}
          onOpenChange={vi.fn()}
          ubicacionId="ubicacion-1"
          equipo={equipo}
          onSaved={onSaved}
        />
      );
      return onSaved;
    }

    it("CONVENCIONAL: marcar portátil se guarda en el equipo y deja el Bucky en 'No'", async () => {
      const equipo = await seedEquipo({ tipo_equipo: "CONVENCIONAL" });
      const onSaved = abrir(equipo);

      const portatil = await waitFor(() => screen.getByRole("radio", { name: "Portátil" }));
      expect(screen.getByRole("radio", { name: "Fijo" }).getAttribute("aria-checked")).toBe("true");
      fireEvent.click(portatil);
      fireEvent.click(screen.getByRole("button", { name: /^guardar$/i }));
      await waitFor(() => expect(onSaved).toHaveBeenCalled());

      const fresh = await db.equipos.get(equipo.id!);
      expect(fresh!.tipo_instalacion).toBe("portatil");
      expect(fresh!.bucky).toBe("No");
    });

    it("reabre un portátil marcado y lo puede volver a fijo sin tocar el Bucky ya elegido", async () => {
      const equipo = await seedEquipo({
        tipo_equipo: "CONVENCIONAL",
        tipo_instalacion: "portatil",
        bucky: "Si",
      });
      const onSaved = abrir(equipo);

      const portatil = await waitFor(() => screen.getByRole("radio", { name: "Portátil" }));
      await waitFor(() => expect(portatil.getAttribute("aria-checked")).toBe("true"));
      fireEvent.click(screen.getByRole("radio", { name: "Fijo" }));
      fireEvent.click(screen.getByRole("button", { name: /^guardar$/i }));
      await waitFor(() => expect(onSaved).toHaveBeenCalled());

      const fresh = await db.equipos.get(equipo.id!);
      expect(fresh!.tipo_instalacion).toBe("fijo");
      expect(fresh!.bucky).toBe("Si");
    });

    it("otros tipos de equipo no muestran el selector", async () => {
      const equipo = await seedEquipo({ tipo_equipo: "PANORAMICO" });
      abrir(equipo);
      await waitFor(() => screen.getByDisplayValue("Siemens"));
      expect(screen.queryByRole("radio", { name: "Portátil" })).toBeNull();
    });
  });

  describe("#189 — parámetros nominales que muestra la consola", () => {
    const GRUPO = "Parámetros nominales que muestra la consola";

    function abrir(equipo: Equipo, onSaved = vi.fn()) {
      render(
        <EquipoFormDialog
          open={true}
          onOpenChange={vi.fn()}
          ubicacionId="ubicacion-1"
          equipo={equipo}
          onSaved={onSaved}
        />
      );
      return onSaved;
    }

    async function guardar(onSaved: ReturnType<typeof vi.fn>) {
      fireEvent.click(screen.getByRole("button", { name: /^guardar$/i }));
      await waitFor(() => expect(onSaved).toHaveBeenCalled());
    }

    it("CONVENCIONAL: muestra el checklist y guarda la selección en orden canónico", async () => {
      const equipo = await seedEquipo({ tipo_equipo: "CONVENCIONAL" });
      const onSaved = abrir(equipo);

      const grupo = await waitFor(() => screen.getByRole("group", { name: GRUPO }));
      const mas = within(grupo).getByRole("button", { name: "mAs" });
      const kv = within(grupo).getByRole("button", { name: "kV" });
      expect(mas.getAttribute("aria-pressed")).toBe("false");
      fireEvent.click(mas);
      fireEvent.click(kv);
      expect(mas.getAttribute("aria-pressed")).toBe("true");
      await guardar(onSaved);

      const fresh = await db.equipos.get(equipo.id!);
      expect(fresh!.parametros_consola).toEqual(["kv", "mas"]);
    });

    it("sin selección se guarda null (sin definir)", async () => {
      const equipo = await seedEquipo({ tipo_equipo: "CONVENCIONAL" });
      const onSaved = abrir(equipo);
      await waitFor(() => screen.getByRole("group", { name: GRUPO }));
      await guardar(onSaved);

      const fresh = await db.equipos.get(equipo.id!);
      expect(fresh!.parametros_consola).toBeNull();
    });

    it("en edición precarga lo guardado; desmarcar todo vuelve a null", async () => {
      const equipo = await seedEquipo({
        tipo_equipo: "CONVENCIONAL",
        parametros_consola: ["ma", "tiempo"],
      });
      const onSaved = abrir(equipo);

      const grupo = await waitFor(() => screen.getByRole("group", { name: GRUPO }));
      const ma = within(grupo).getByRole("button", { name: "mA" });
      const tiempo = within(grupo).getByRole("button", { name: "Tiempo" });
      await waitFor(() => expect(ma.getAttribute("aria-pressed")).toBe("true"));
      expect(tiempo.getAttribute("aria-pressed")).toBe("true");
      expect(within(grupo).getByRole("button", { name: "kV" }).getAttribute("aria-pressed")).toBe(
        "false"
      );

      fireEvent.click(ma);
      fireEvent.click(tiempo);
      await guardar(onSaved);

      const fresh = await db.equipos.get(equipo.id!);
      expect(fresh!.parametros_consola).toBeNull();
    });

    it("otros tipos de equipo no lo muestran y conservan el valor existente", async () => {
      const equipo = await seedEquipo({ tipo_equipo: "PANORAMICO", parametros_consola: ["kv"] });
      const onSaved = abrir(equipo);
      await waitFor(() => screen.getByDisplayValue("Siemens"));
      expect(screen.queryByRole("group", { name: GRUPO })).toBeNull();
      await guardar(onSaved);

      const fresh = await db.equipos.get(equipo.id!);
      expect(fresh!.parametros_consola).toEqual(["kv"]);
    });
  });

  async function opcionesDelTipo(equipo?: Equipo): Promise<string[]> {
    render(
      <EquipoFormDialog
        open={true}
        onOpenChange={vi.fn()}
        ubicacionId="ubicacion-1"
        equipo={equipo}
      />
    );
    // La etiqueta "Tipo de Equipo" no está asociada al control: se llega al
    // trigger por el contenedor del campo.
    const campo = (await screen.findByText("Tipo de Equipo")).parentElement!;
    fireEvent.click(within(campo).getByRole("combobox"));
    const opciones = await screen.findAllByRole("option");
    // Otros selects del formulario (mes, etc.) también montan sus opciones.
    const etiquetasDeTipo = Object.values(TIPO_LABELS);
    return opciones
      .map((o) => o.textContent ?? "")
      .filter((texto) => etiquetasDeTipo.includes(texto));
  }

  it("al crear un equipo solo ofrece los tipos con paquete", async () => {
    expect(await opcionesDelTipo()).toEqual(["Convencional", "Periapical", "Periapical Portátil"]);
  });

  it("al editar un equipo de un tipo sin paquete conserva su tipo y ningún otro no empaquetado", async () => {
    const equipo = await seedEquipo({ tipo_equipo: "VARIOS_RX" });
    expect(await opcionesDelTipo(equipo)).toEqual([
      "Convencional",
      "Periapical",
      "Periapical Portátil",
      "Varios RX",
    ]);
  });
});
