import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { TIPO_LABELS, type Equipo } from "@/lib/db/types";
import { randomUUID } from "@/lib/uuid";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";

// ============================================================
//  #295 — el periapical es un solo tipo con selector Fijo/Portátil y la
//  lista de parámetros nominales de la consola, igual que el CONVENCIONAL.
//  `PERIAPICAL_PORTATIL` queda como alias legacy: no se ofrece y, al editar
//  un equipo con ese tipo, se guarda como PERIAPICAL + portátil.
// ============================================================

vi.mock("@/lib/supabase/sync-engine", () => ({
  pushSingle: vi.fn(),
}));

import { EquipoFormDialog } from "./equipo-form-dialog";
import {
  calcularTiempoPeri,
  cargarTablasPeri,
  evaluarConceptoPruebaPeri,
} from "@/lib/equipos/periapical/evaluacion";

const GRUPO = "Parámetros nominales que muestra la consola";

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

function abrir(equipo: Equipo | undefined, onSaved = vi.fn(), ubicacionId = "ubicacion-1") {
  render(
    <EquipoFormDialog
      open={true}
      onOpenChange={vi.fn()}
      ubicacionId={ubicacionId}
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

async function opcionesDelTipo(): Promise<string[]> {
  const campo = (await screen.findByText("Tipo de Equipo")).parentElement!;
  fireEvent.click(within(campo).getByRole("combobox"));
  const opciones = await screen.findAllByRole("option");
  const etiquetasDeTipo = Object.values(TIPO_LABELS);
  return opciones
    .map((o) => o.textContent ?? "")
    .filter((texto) => etiquetasDeTipo.includes(texto));
}

describe("EquipoFormDialog — periapical con tipo de instalación (#295)", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  afterEach(() => {
    cleanup();
  });

  it("PERIAPICAL muestra el selector y guarda portátil", async () => {
    const equipo = await seedEquipo({ tipo_equipo: "PERIAPICAL" });
    const onSaved = abrir(equipo);

    const portatil = await waitFor(() => screen.getByRole("radio", { name: "Portátil" }));
    expect(screen.getByRole("radio", { name: "Fijo" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(portatil);
    await guardar(onSaved);

    const fresh = await db.equipos.get(equipo.id!);
    expect(fresh!.tipo_equipo).toBe("PERIAPICAL");
    expect(fresh!.tipo_instalacion).toBe("portatil");
  });

  it("PERIAPICAL portátil reabre marcado y puede volver a fijo", async () => {
    const equipo = await seedEquipo({ tipo_equipo: "PERIAPICAL", tipo_instalacion: "portatil" });
    const onSaved = abrir(equipo);

    const portatil = await waitFor(() => screen.getByRole("radio", { name: "Portátil" }));
    await waitFor(() => expect(portatil.getAttribute("aria-checked")).toBe("true"));
    fireEvent.click(screen.getByRole("radio", { name: "Fijo" }));
    await guardar(onSaved);

    expect((await db.equipos.get(equipo.id!))!.tipo_instalacion).toBe("fijo");
  });

  it("PERIAPICAL muestra el checklist y guarda la selección normalizada", async () => {
    const equipo = await seedEquipo({ tipo_equipo: "PERIAPICAL" });
    const onSaved = abrir(equipo);

    const grupo = await waitFor(() => screen.getByRole("group", { name: GRUPO }));
    fireEvent.click(within(grupo).getByRole("button", { name: "mAs" }));
    fireEvent.click(within(grupo).getByRole("button", { name: "kV" }));
    await guardar(onSaved);

    expect((await db.equipos.get(equipo.id!))!.parametros_consola).toEqual(["kv", "mas"]);
  });

  it("PERIAPICAL sin selección guarda null (sin definir)", async () => {
    const equipo = await seedEquipo({ tipo_equipo: "PERIAPICAL" });
    const onSaved = abrir(equipo);
    await waitFor(() => screen.getByRole("group", { name: GRUPO }));
    await guardar(onSaved);

    expect((await db.equipos.get(equipo.id!))!.parametros_consola).toBeNull();
  });

  it("al crear no ofrece PERIAPICAL_PORTATIL", async () => {
    abrir(undefined);
    expect(await opcionesDelTipo()).toEqual(["Convencional", "Periapical"]);
  });

  it("un legacy PERIAPICAL_PORTATIL abre como Periapical + Portátil y se guarda así", async () => {
    const equipo = await seedEquipo({
      tipo_equipo: "PERIAPICAL_PORTATIL",
      tipo_instalacion: "fijo",
    });
    const onSaved = abrir(equipo);

    const portatil = await waitFor(() => screen.getByRole("radio", { name: "Portátil" }));
    await waitFor(() => expect(portatil.getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByRole("group", { name: GRUPO })).toBeTruthy();
    await guardar(onSaved);

    const fresh = await db.equipos.get(equipo.id!);
    expect(fresh!.tipo_equipo).toBe("PERIAPICAL");
    expect(fresh!.tipo_instalacion).toBe("portatil");
  });

  it("al editar un legacy PERIAPICAL_PORTATIL tampoco ofrece ese tipo", async () => {
    const equipo = await seedEquipo({ tipo_equipo: "PERIAPICAL_PORTATIL" });
    abrir(equipo);
    expect(await opcionesDelTipo()).toEqual(["Convencional", "Periapical"]);
  });

  it("integración: consola sin tiempo cargada en el formulario -> la exactitud de la 3.A.4 no aplica", async () => {
    const { visita, equipo, ubicacion } = await seedGraph({ tipoEquipo: "PERIAPICAL" });
    const visitaId = visita!.id!;
    await db.conv_raysafe_mediciones.bulkAdd(
      [0.3, 0.3, 0.3].map((tiempo_medido_s, i) => ({
        id: randomUUID(),
        visita_id: visitaId,
        tipo_medicion: "principal" as const,
        grupo_numero: 1,
        toma_numero: i + 1,
        kv_nominal: 70,
        tiempo_nominal_s: 0.2,
        tiempo_medido_s,
        sync_status: "synced" as const,
        last_modified: new Date().toISOString(),
      }))
    );
    // Sin parámetros definidos (null = los cuatro) la exactitud se evalúa: 50 % -> No conforme.
    expect(evaluarConceptoPruebaPeri("3.A.4", await cargarTablasPeri(visitaId))).toBe(
      "No_conforme"
    );

    const onSaved = abrir((await db.equipos.get(equipo.id!))!, vi.fn(), ubicacion.id!);
    const grupo = await waitFor(() => screen.getByRole("group", { name: GRUPO }));
    fireEvent.click(within(grupo).getByRole("button", { name: "kV" }));
    fireEvent.click(within(grupo).getByRole("button", { name: "mA" }));
    await guardar(onSaved);

    const datos = await cargarTablasPeri(visitaId);
    expect(datos.parametros_consola).toEqual(["kv", "ma"]);
    expect(calcularTiempoPeri(datos)[0].conformeExactitud).toBeNull();
    expect(evaluarConceptoPruebaPeri("3.A.4", datos)).toBe("Conforme");
  });
});
