import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { db } from "@/lib/db";
import { randomUUID } from "@/lib/uuid";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import type { ConvInformeSeccion } from "@/lib/equipos/convencional/db/types";

// ============================================================
//  #267 — "Motivo" de una prueba "No se pudo ejecutar" en el editor del
//  pre-informe CONVENCIONAL: solo aparece con la prueba marcada, guarda solo
//  los campos del motivo y la acción predeterminada sigue al motivo.
// ============================================================

const useDb = vi.fn();
vi.mock("@/components/db-provider", () => ({ useDb: () => useDb() }));
vi.mock("@/components/role-provider", () => ({
  useRole: () => ({ role: "tecnico", cargo: "tecnico", usuarioId: "u1", nombre: "Tec" }),
}));
vi.mock("@/lib/supabase/sync-engine", () => ({
  pushSingle: vi.fn(),
  updateAndSync: vi.fn().mockResolvedValue(undefined),
  deleteAndSync: vi.fn().mockResolvedValue(undefined),
}));

import { updateAndSync } from "@/lib/supabase/sync-engine";
import { PreInformeModulo } from "./pre-informe-modulo";

afterEach(cleanup);

beforeEach(async () => {
  await resetTestDb();
  useDb.mockReturnValue({ isReady: true });
  vi.mocked(updateAndSync).mockClear();
});

const ID = "sec-212";

async function montar(campos: Partial<ConvInformeSeccion> = {}) {
  const { visita } = await seedGraph({ tipoEquipo: "CONVENCIONAL" });
  await db.conv_informe_secciones.add({
    id: ID,
    visita_id: visita!.id!,
    prueba_codigo: "2.12",
    orden: 12,
    incluida: true,
    sync_status: "synced",
    last_modified: new Date().toISOString(),
    ...campos,
  });
  // Otra sección cualquiera: evita la siembra del catálogo (no hace falta aquí).
  await db.conv_informe_secciones.add({
    id: randomUUID(),
    visita_id: visita!.id!,
    prueba_codigo: "2.11",
    orden: 11,
    incluida: false,
    sync_status: "synced",
    last_modified: new Date().toISOString(),
  });
  render(<PreInformeModulo visitaId={visita!.id!} />);
  fireEvent.click(await screen.findByRole("button", { name: "Ver detalle de la prueba 2.12" }));
}

const selector = () => screen.queryByRole("combobox", { name: "Motivo de no ejecución 2.12" });

describe("PreInformeModulo — motivo de la prueba no ejecutada (#267)", () => {
  it("no aparece si la prueba no está marcada 'No se pudo ejecutar'", async () => {
    await montar();
    await screen.findByText(/se calcula automáticamente/);
    expect(selector()).toBeNull();
  });

  it("aparece con la prueba marcada; sin motivo guardado muestra 'falla de un componente'", async () => {
    await montar({ concepto: "No_favorable_no_ejecutada" });
    const select = (await screen.findByRole("combobox", {
      name: "Motivo de no ejecución 2.12",
    })) as HTMLSelectElement;
    expect(select.value).toBe("falla_componente");
    expect(screen.queryByRole("textbox", { name: "Detalle del motivo 2.12" })).toBeNull();
  });

  it("cambiar el motivo guarda solo motivo_no_ejecutada", async () => {
    await montar({ concepto: "No_favorable_no_ejecutada" });
    fireEvent.change(await screen.findByRole("combobox", { name: "Motivo de no ejecución 2.12" }), {
      target: { value: "equipo_no_disponible" },
    });
    await waitFor(() =>
      expect(vi.mocked(updateAndSync)).toHaveBeenCalledWith("conv_informe_secciones", ID, {
        motivo_no_ejecutada: "equipo_no_disponible",
      })
    );
    expect(vi.mocked(updateAndSync)).toHaveBeenCalledTimes(1);
  });

  it("'otro' pide el detalle y al salir del campo guarda solo el detalle", async () => {
    await montar({ concepto: "No_favorable_no_ejecutada", motivo_no_ejecutada: "otro" });
    const detalle = await screen.findByRole("textbox", { name: "Detalle del motivo 2.12" });
    fireEvent.change(detalle, { target: { value: "  el servicio suspendió la atención  " } });
    fireEvent.blur(detalle);
    await waitFor(() =>
      expect(vi.mocked(updateAndSync)).toHaveBeenCalledWith("conv_informe_secciones", ID, {
        motivo_no_ejecutada_detalle: "el servicio suspendió la atención",
      })
    );
    expect(vi.mocked(updateAndSync)).toHaveBeenCalledTimes(1);
  });

  it("la acción correctiva sugiere la predeterminada del motivo (editable)", async () => {
    await montar({
      concepto: "No_favorable_no_ejecutada",
      motivo_no_ejecutada: "falta_accesorios",
    });
    await screen.findByRole("combobox", { name: "Motivo de no ejecución 2.12" });
    const acciones = screen.getByPlaceholderText(
      "Disponer de los accesorios o insumos requeridos y reprogramar la realización de la prueba."
    );
    expect((acciones as HTMLTextAreaElement).value).toBe("");
    expect(
      screen.getByText(/no pudo ejecutarse por no contar con los accesorios o insumos requeridos/)
    ).toBeTruthy();
  });
});
