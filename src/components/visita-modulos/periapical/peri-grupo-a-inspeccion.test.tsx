import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import {
  CATALOGO_ELEMENTOS_PROTECCION_PERI,
  ITEMS_CONDICIONES_OPERACION_PERI,
  ITEMS_INSPECCION_EQUIPO_PERI,
} from "@/lib/equipos/periapical/inspeccion-items";

vi.mock("@/components/role-provider", () => ({
  useRole: () => ({ role: { usuarioId: "u1", cargo: "tecnico", nombre: "Tec" } }),
}));
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/lib/supabase/sync-engine", async () =>
  (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
);
// La vista previa sale del blob local; sin red ni signed URLs.
vi.mock("@/hooks/use-imagen-src", () => ({
  useImagenSrc: (e: { blob_local?: Blob | null }) => (e?.blob_local ? "blob:preview" : null),
}));

import { deleteAndSync, pushSingle, updateAndSync } from "@/lib/supabase/sync-engine";
import { PeriGrupoAModulo } from "./peri-grupo-a-modulo";

const AHORA = "2026-01-01T00:00:00.000Z";
const TOTAL_ITEMS = ITEMS_INSPECCION_EQUIPO_PERI.length + ITEMS_CONDICIONES_OPERACION_PERI.length;

async function sembrarVisita(): Promise<string> {
  const { visita } = await seedGraph({
    estadoVisita: "en_progreso",
    tecnicoId: "u1",
    tipoEquipo: "PERIAPICAL",
  });
  return visita!.id!;
}

/** Módulo montado y los 18 ítems ya sembrados (también evita escrituras tras el teardown). */
// La siembra crea los 18 ítems de a uno (índice único). Con la máquina cargada
// (suite completa con cobertura, CI) supera el segundo por defecto de waitFor.
const ESPERA_SIEMBRA = { timeout: 10_000, interval: 50 };

async function esperarModulo() {
  await screen.findByText(/Volver al workspace/i);
  await waitFor(
    async () => expect(await db.conv_inspeccion_items.count()).toBe(TOTAL_ITEMS),
    ESPERA_SIEMBRA
  );
  await new Promise((r) => setTimeout(r, 30));
}

/** Las listas de inspección arrancan abiertas, como la 2.2 del CONVENCIONAL: no se hace clic. */
async function abrirSeccion(titulo: string) {
  await screen.findByRole("button", { name: new RegExp(titulo) });
}

async function filaElemento(n: number): Promise<HTMLElement> {
  return screen.findByRole("row", { name: `Elemento de protección ${n}` });
}

function filaItem(visitaId: string, seccion: "equipo" | "condiciones_operacion", n: number) {
  return db.conv_inspeccion_items
    .where("[visita_id+seccion+item_numero]")
    .equals([visitaId, seccion, n])
    .first();
}

describe("PeriGrupoAModulo — inspección 3.A.2, elementos de protección y fotos", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.mocked(updateAndSync).mockClear();
    vi.mocked(deleteAndSync).mockClear();
    vi.mocked(pushSingle).mockClear();
  });
  afterEach(() => cleanup());

  describe("siembra de ítems (2b.1)", () => {
    it("crea 6 ítems equipo + 12 condiciones_operacion, item_numero = índice + 1, Conforme", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await waitFor(
        async () => expect(await db.conv_inspeccion_items.count()).toBe(TOTAL_ITEMS),
        ESPERA_SIEMBRA
      );
      const filas = await db.conv_inspeccion_items.where("visita_id").equals(visitaId).toArray();
      const equipo = filas.filter((f) => f.seccion === "equipo");
      const cond = filas.filter((f) => f.seccion === "condiciones_operacion");
      expect(equipo.map((f) => f.item_numero).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(cond.map((f) => f.item_numero).sort((a, b) => a - b)).toEqual(
        Array.from({ length: 12 }, (_, i) => i + 1)
      );
      expect(filas.every((f) => f.concepto === "Conforme")).toBe(true);
      expect(filas.every((f) => f.sync_status === "pending")).toBe(true);
      expect(pushSingle).toHaveBeenCalledWith("conv_inspeccion_items", filas[0].id);
    });

    it("StrictMode (doble montaje) deja exactamente 18 filas", async () => {
      const visitaId = await sembrarVisita();
      render(
        <StrictMode>
          <PeriGrupoAModulo visitaId={visitaId} />
        </StrictMode>
      );
      await waitFor(
        async () => expect(await db.conv_inspeccion_items.count()).toBe(TOTAL_ITEMS),
        ESPERA_SIEMBRA
      );
      await new Promise((r) => setTimeout(r, 60));
      expect(await db.conv_inspeccion_items.count()).toBe(TOTAL_ITEMS);
    });

    it("dos montajes simultáneos y un segundo montaje no duplican filas", async () => {
      const visitaId = await sembrarVisita();
      render(
        <>
          <PeriGrupoAModulo visitaId={visitaId} />
          <PeriGrupoAModulo visitaId={visitaId} />
        </>
      );
      await waitFor(
        async () => expect(await db.conv_inspeccion_items.count()).toBe(TOTAL_ITEMS),
        ESPERA_SIEMBRA
      );
      cleanup();
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      await new Promise((r) => setTimeout(r, 60));
      expect(await db.conv_inspeccion_items.count()).toBe(TOTAL_ITEMS);
    });

    it("un ítem preexistente no se sobrescribe y solo se siembran los faltantes", async () => {
      const visitaId = await sembrarVisita();
      await db.conv_inspeccion_items.add({
        id: "previo",
        visita_id: visitaId,
        seccion: "equipo",
        item_numero: 1,
        concepto: "No_conforme",
        observacion: "tubo flojo",
        creado_en: AHORA,
        sync_status: "synced",
        last_modified: AHORA,
      });
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await waitFor(
        async () => expect(await db.conv_inspeccion_items.count()).toBe(TOTAL_ITEMS),
        ESPERA_SIEMBRA
      );
      const previo = await filaItem(visitaId, "equipo", 1);
      expect(previo).toMatchObject({
        id: "previo",
        concepto: "No_conforme",
        observacion: "tubo flojo",
      });
      expect(pushSingle).not.toHaveBeenCalledWith("conv_inspeccion_items", "previo");
    });
  });

  describe("render y edición de ítems (2b.2)", () => {
    it("muestra los textos en el orden exacto de los arreglos de plantilla", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      await abrirSeccion("Ítems de inspección del equipo");
      await abrirSeccion("Ítems de condiciones de operación");
      const equipo = within(await screen.findByTestId("peri-inspeccion-equipo"));
      const cond = within(await screen.findByTestId("peri-inspeccion-condiciones_operacion"));
      expect(equipo.getAllByTestId("peri-item-texto").map((p) => p.textContent)).toEqual([
        ...ITEMS_INSPECCION_EQUIPO_PERI,
      ]);
      expect(cond.getAllByTestId("peri-item-texto").map((p) => p.textContent)).toEqual([
        ...ITEMS_CONDICIONES_OPERACION_PERI,
      ]);
    });

    it("cambiar el concepto persiste por updateAndSync('conv_inspeccion_items')", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      await abrirSeccion("Ítems de inspección del equipo");
      const lista = within(await screen.findByTestId("peri-inspeccion-equipo"));
      await waitFor(() => expect(lista.getAllByRole("combobox")).toHaveLength(6));
      fireEvent.change(lista.getAllByRole("combobox")[2], { target: { value: "No_conforme" } });
      const fila = await filaItem(visitaId, "equipo", 3);
      await waitFor(async () =>
        expect((await filaItem(visitaId, "equipo", 3))?.concepto).toBe("No_conforme")
      );
      expect(updateAndSync).toHaveBeenCalledWith(
        "conv_inspeccion_items",
        fila!.id,
        expect.objectContaining({ concepto: "No_conforme" })
      );
    });

    it("la observación solo se habilita con No conforme, persiste al salir y se limpia al volver a Conforme", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      await abrirSeccion("Ítems de condiciones de operación");
      const lista = within(await screen.findByTestId("peri-inspeccion-condiciones_operacion"));
      await waitFor(() => expect(lista.getAllByRole("combobox")).toHaveLength(12));
      const obs = () => lista.getAllByRole("textbox")[0] as HTMLInputElement;
      expect(obs()).toBeDisabled();
      fireEvent.change(lista.getAllByRole("combobox")[0], { target: { value: "No_conforme" } });
      await waitFor(() => expect(obs()).toBeEnabled());
      fireEvent.change(obs(), { target: { value: "sin señal sonora" } });
      fireEvent.blur(obs());
      await waitFor(async () =>
        expect((await filaItem(visitaId, "condiciones_operacion", 1))?.observacion).toBe(
          "sin señal sonora"
        )
      );
      fireEvent.change(lista.getAllByRole("combobox")[0], { target: { value: "Conforme" } });
      await waitFor(async () =>
        expect((await filaItem(visitaId, "condiciones_operacion", 1))?.observacion).toBeUndefined()
      );
      await waitFor(() => expect(obs()).toBeDisabled());
    });
  });

  describe("elementos de protección (2b.3)", () => {
    async function conElemento(extra: Record<string, unknown> = {}) {
      const visitaId = await sembrarVisita();
      await db.conv_elementos_proteccion.add({
        id: "el1",
        visita_id: visitaId,
        descripcion: "",
        creado_en: AHORA,
        sync_status: "synced",
        last_modified: AHORA,
        ...extra,
      });
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      return visitaId;
    }

    it("agregar crea una fila con descripción vacía y la empuja", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      fireEvent.click(
        await screen.findByRole("button", { name: /Agregar elemento de protección/ })
      );
      await waitFor(async () => expect(await db.conv_elementos_proteccion.count()).toBe(1));
      const [fila] = await db.conv_elementos_proteccion.toArray();
      expect(fila).toMatchObject({ visita_id: visitaId, descripcion: "", sync_status: "pending" });
      expect(pushSingle).toHaveBeenCalledWith("conv_elementos_proteccion", fila.id);
    });

    it("doble click rápido en agregar crea una sola fila", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      const boton = await screen.findByRole("button", { name: /Agregar elemento de protección/ });
      fireEvent.click(boton);
      fireEvent.click(boton);
      await waitFor(async () => expect(await db.conv_elementos_proteccion.count()).toBe(1));
      await new Promise((r) => setTimeout(r, 40));
      expect(await db.conv_elementos_proteccion.count()).toBe(1);
    });

    it("el combo ofrece el catálogo y elegir un elemento persiste la descripción", async () => {
      await conElemento();
      const fila = await filaElemento(1);
      fireEvent.click(within(fila).getAllByRole("combobox")[0]);
      const opciones = await screen.findAllByRole("option");
      // Otros selects de la fila también montan sus <option>: se filtra al catálogo.
      const delCatalogo = opciones.filter((o) =>
        CATALOGO_ELEMENTOS_PROTECCION_PERI.includes(o.textContent ?? "")
      );
      expect(delCatalogo.map((o) => o.textContent)).toEqual([
        ...CATALOGO_ELEMENTOS_PROTECCION_PERI,
      ]);
      fireEvent.click(opciones.find((o) => o.textContent === "Delantal plomado")!);
      await waitFor(async () =>
        expect((await db.conv_elementos_proteccion.get("el1"))?.descripcion).toBe(
          "Delantal plomado"
        )
      );
      expect(updateAndSync).toHaveBeenCalledWith(
        "conv_elementos_proteccion",
        "el1",
        expect.objectContaining({ descripcion: "Delantal plomado" })
      );
    });

    it("edita cantidad, tipo, concepto y observación", async () => {
      await conElemento({ descripcion: "Guantes plomados" });
      const fila = await filaElemento(1);
      const cantidad = within(fila).getByLabelText("Cantidad elemento 1");
      fireEvent.change(cantidad, { target: { value: "3" } });
      fireEvent.blur(cantidad);
      fireEvent.change(within(fila).getByLabelText("Tipo de paciente elemento 1"), {
        target: { value: "pediatrico" },
      });
      fireEvent.change(within(fila).getAllByRole("combobox")[2], {
        target: { value: "No_conforme" },
      });
      const obs = within(fila).getByLabelText("Observaciones elemento 1");
      fireEvent.change(obs, { target: { value: "grosor insuficiente" } });
      fireEvent.blur(obs);
      await waitFor(async () =>
        expect(await db.conv_elementos_proteccion.get("el1")).toMatchObject({
          cantidad: 3,
          tipo_paciente: "pediatrico",
          concepto: "No_conforme",
          observacion: "grosor insuficiente",
        })
      );
    });

    it("eliminar hace soft-delete del elemento y de su foto, y la fila desaparece", async () => {
      const visitaId = await conElemento();
      await db.conv_evidencias.add({
        id: "ev-el1",
        visita_id: visitaId,
        prueba_codigo: "3.A.2",
        slot: "elemento_el1",
        blob_local: new Blob(["x"], { type: "image/png" }),
        creado_en: AHORA,
        sync_status: "synced",
        last_modified: AHORA,
      });
      await screen.findByLabelText("Quitar foto");
      fireEvent.click(await screen.findByLabelText("Eliminar elemento 1"));
      await waitFor(async () =>
        expect((await db.conv_elementos_proteccion.get("el1"))?.deleted_at).toBeTruthy()
      );
      expect(deleteAndSync).toHaveBeenCalledWith("conv_elementos_proteccion", "el1");
      expect(deleteAndSync).toHaveBeenCalledWith("conv_evidencias", "ev-el1");
      await waitFor(() =>
        expect(
          screen.queryByRole("row", { name: "Elemento de protección 1" })
        ).not.toBeInTheDocument()
      );
      expect(await db.conv_elementos_proteccion.count()).toBe(1);
    });
  });

  describe("evidencias fotográficas (2b.4)", () => {
    const LABEL_PLANO = "Plano / Croquis radiométrico de la sala";
    const archivo = () => new File(["img"], "foto.png", { type: "image/png" });

    function inputDe(label: string): HTMLInputElement {
      return screen.getByText(label).parentElement!.querySelector("input[type=file]")!;
    }

    it("capturar el plano crea la evidencia 3.A.1/plano_radiometrico con blob local", async () => {
      const visitaId = await sembrarVisita();
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      fireEvent.change(await waitFor(() => inputDe(LABEL_PLANO)), {
        target: { files: [archivo()] },
      });
      await waitFor(async () => expect(await db.conv_evidencias.count()).toBe(1));
      const [ev] = await db.conv_evidencias.toArray();
      expect(ev).toMatchObject({
        visita_id: visitaId,
        prueba_codigo: "3.A.1",
        slot: "plano_radiometrico",
        sync_status: "pending",
      });
      // fake-indexeddb no clona Blob de jsdom: se verifica el tipo conservado.
      expect(ev.blob_local?.type).toBe("image/png");
      expect(pushSingle).toHaveBeenCalledWith("conv_evidencias", ev.id);
    });

    it("capturar sobre una evidencia existente la reemplaza y fuerza re-subida", async () => {
      const visitaId = await sembrarVisita();
      await db.conv_evidencias.add({
        id: "ev1",
        visita_id: visitaId,
        prueba_codigo: "3.A.1",
        slot: "plano_radiometrico",
        url_storage: "visitas/x.png",
        creado_en: AHORA,
        sync_status: "synced",
        last_modified: AHORA,
      });
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      fireEvent.change(await waitFor(() => inputDe(LABEL_PLANO)), {
        target: { files: [archivo()] },
      });
      await waitFor(async () =>
        expect((await db.conv_evidencias.get("ev1"))?.blob_local).toBeTruthy()
      );
      expect(await db.conv_evidencias.count()).toBe(1);
      expect(await db.conv_evidencias.get("ev1")).toMatchObject({
        url_storage: null,
        sync_status: "pending",
      });
      expect(pushSingle).toHaveBeenCalledWith("conv_evidencias", "ev1");
    });

    it("quitar la foto hace soft-delete de la evidencia", async () => {
      const visitaId = await sembrarVisita();
      await db.conv_evidencias.add({
        id: "ev1",
        visita_id: visitaId,
        prueba_codigo: "3.A.1",
        slot: "plano_radiometrico",
        blob_local: new Blob(["x"], { type: "image/png" }),
        creado_en: AHORA,
        sync_status: "synced",
        last_modified: AHORA,
      });
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      const img = await screen.findByAltText(LABEL_PLANO);
      fireEvent.click(img.parentElement!.querySelector("button")!);
      await waitFor(async () =>
        expect((await db.conv_evidencias.get("ev1"))?.deleted_at).toBeTruthy()
      );
      expect(deleteAndSync).toHaveBeenCalledWith("conv_evidencias", "ev1");
    });

    it("la foto del equipo usa 3.A.2/equipo_rayos_x y la del elemento 3.A.2/elemento_<id>", async () => {
      const visitaId = await sembrarVisita();
      await db.conv_elementos_proteccion.add({
        id: "el1",
        visita_id: visitaId,
        descripcion: "Gafas plomadas",
        creado_en: AHORA,
        sync_status: "synced",
        last_modified: AHORA,
      });
      render(<PeriGrupoAModulo visitaId={visitaId} />);
      await esperarModulo();
      fireEvent.change(await waitFor(() => inputDe("Equipo de rayos X")), {
        target: { files: [archivo()] },
      });
      const fila = await filaElemento(1);
      fireEvent.change(fila.querySelector("input[type=file]")!, { target: { files: [archivo()] } });
      await waitFor(async () => expect(await db.conv_evidencias.count()).toBe(2));
      const slots = (await db.conv_evidencias.toArray()).map((e) => `${e.prueba_codigo}/${e.slot}`);
      expect(slots.sort()).toEqual(["3.A.2/elemento_el1", "3.A.2/equipo_rayos_x"]);
    });
  });
});
