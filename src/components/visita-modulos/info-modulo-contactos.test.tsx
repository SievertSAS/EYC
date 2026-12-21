import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db } from "@/lib/db";
import type { Contacto } from "@/lib/db/types";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { makeVisita } from "@/test/factories";

// ============================================================
//  #263 — Información General: el contacto de cada cargo se ELIGE de los
//  contactos del cliente o se crea uno nuevo, y queda enlazado SOLO a esta
//  visita. Nunca se edita la fila compartida del contacto. Cliente y sede
//  son de solo lectura (se corrigen desde la ficha del cliente).
// ============================================================

const useDb = vi.fn();
vi.mock("@/components/db-provider", () => ({ useDb: () => useDb() }));
vi.mock("@/components/role-provider", () => ({
  useRole: () => ({ role: "tecnico", cargo: "tecnico", usuarioId: "u1", nombre: "Tec" }),
}));
const pushSingle = vi.fn().mockResolvedValue(true);
vi.mock("@/lib/supabase/sync-engine", () => ({
  pushSingle: (...args: unknown[]) => pushSingle(...args),
  updateAndSync: vi.fn().mockResolvedValue(undefined),
  deleteAndSync: vi.fn().mockResolvedValue(undefined),
}));

import { InfoModulo } from "./info-modulo";

const S = { sync_status: "synced" as const, last_modified: "2026-01-01T00:00:00.000Z" };

async function escenario() {
  const g = await seedGraph();
  const c = (o: Partial<Contacto> & { id: string; nombre: string }): Contacto => ({
    cliente_id: g.cliente.id!,
    para_programar: false,
    ...S,
    ...o,
  });
  await db.contactos.bulkAdd([
    c({ id: "c-1", nombre: "Médica Uno", cargo: "medico_responsable" }),
    c({ id: "c-2", nombre: "Médico Dos", cargo: "medico_responsable" }),
    c({ id: "c-3", nombre: "Tecnóloga", cargo: "tecnologo", email: "t@x.co", telefono: "300" }),
    c({ id: "c-9", nombre: "Borrada", cargo: "medico_responsable", deleted_at: "2026-01-02" }),
  ]);
  // Otra visita del MISMO cliente (B), con el médico c-1 enlazado.
  const visitaB = makeVisita(g.solicitud!.id!, {
    equipo_id: g.equipo.id,
    ubicacion_id: g.ubicacion.id,
    contacto_medico_responsable_id: "c-1",
    ...S,
  });
  await db.visitas.add(visitaB);
  return { ...g, visitaB };
}

async function abrir(visitaId: string) {
  render(<InfoModulo visitaId={visitaId} />);
  await screen.findByText(/Volver al workspace/i);
}

const selector = (cargo: string) =>
  screen.getByRole("combobox", { name: cargo }) as HTMLSelectElement;

describe("InfoModulo — contactos de la visita", () => {
  beforeEach(async () => {
    await resetTestDb();
    pushSingle.mockClear();
    useDb.mockReturnValue({ isReady: true });
  });
  afterEach(() => cleanup());

  it("muestra el contacto enlazado y lista los contactos vivos del cliente", async () => {
    const g = await escenario();
    await db.visitas.update(g.visita!.id!, { contacto_medico_responsable_id: "c-2" });
    await abrir(g.visita!.id!);

    const sel = selector("Médico Responsable");
    await waitFor(() => expect(sel.value).toBe("c-2"));
    const opciones = within(sel)
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(opciones.some((t) => t?.includes("Médica Uno"))).toBe(true);
    expect(opciones.some((t) => t?.includes("Borrada"))).toBe(false);
  });

  it("sin enlace local (undefined) preselecciona el contacto de la regla de antes", async () => {
    const g = await escenario();
    await abrir(g.visita!.id!);
    await waitFor(() => expect(selector("Médico Responsable").value).toBe("c-1"));
    expect(selector("Tecnólogo Responsable del Servicio").value).toBe("c-3");
    // Los datos del contacto se muestran (solo lectura).
    expect(screen.getByDisplayValue("t@x.co")).toBeDisabled();
  });

  it("elegir otro contacto en A escribe solo el enlace de A: ni B ni el contacto cambian", async () => {
    const g = await escenario();
    await abrir(g.visita!.id!);
    await waitFor(() => expect(selector("Médico Responsable").value).toBe("c-1"));

    fireEvent.change(selector("Médico Responsable"), { target: { value: "c-2" } });

    await waitFor(async () => {
      const a = (await db.visitas.get(g.visita!.id!)) as unknown as Record<string, unknown>;
      expect(a).toMatchObject({
        contacto_medico_responsable_id: "c-2",
        sync_status: "pending",
        campos_pendientes: ["contacto_medico_responsable_id"],
      });
    });
    expect(pushSingle).toHaveBeenCalledWith("visitas", g.visita!.id);
    expect((await db.visitas.get(g.visitaB.id!))?.contacto_medico_responsable_id).toBe("c-1");
    expect(await db.contactos.get("c-1")).toMatchObject({ nombre: "Médica Uno", ...S });
    expect(await db.contactos.get("c-2")).toMatchObject({ nombre: "Médico Dos", ...S });
    expect(pushSingle).not.toHaveBeenCalledWith("contactos", expect.anything());
  });

  it("vaciar un cargo guarda null (no vuelve a la regla de antes)", async () => {
    const g = await escenario();
    await abrir(g.visita!.id!);
    await waitFor(() => expect(selector("Médico Responsable").value).toBe("c-1"));

    fireEvent.change(selector("Médico Responsable"), { target: { value: "" } });

    await waitFor(async () => {
      const a = await db.visitas.get(g.visita!.id!);
      expect(a?.contacto_medico_responsable_id).toBeNull();
    });
    await waitFor(() => expect(selector("Médico Responsable").value).toBe(""));
  });

  it("'Crear nuevo' crea el contacto del cliente con ese cargo y lo enlaza solo a esta visita", async () => {
    const g = await escenario();
    await abrir(g.visita!.id!);
    await waitFor(() => expect(selector("Oficial de Protección Radiológica (OPR)")).toBeTruthy());

    fireEvent.change(selector("Oficial de Protección Radiológica (OPR)"), {
      target: { value: "__nuevo__" },
    });
    fireEvent.change(await screen.findByPlaceholderText("Nombre completo"), {
      target: { value: "OPR Nueva" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^agregar$/i }));

    let nuevoId = "";
    await waitFor(async () => {
      const nuevo = (await db.contactos.toArray()).find((c) => c.nombre === "OPR Nueva");
      expect(nuevo).toMatchObject({ cliente_id: g.cliente.id, cargo: "opr" });
      nuevoId = nuevo!.id!;
      expect((await db.visitas.get(g.visita!.id!))?.contacto_opr_id).toBe(nuevoId);
    });
    expect((await db.visitas.get(g.visitaB.id!))?.contacto_opr_id).toBeUndefined();
    await waitFor(() =>
      expect(selector("Oficial de Protección Radiológica (OPR)").value).toBe(nuevoId)
    );
    // El contacto sube antes que la visita (FK visitas → contactos).
    await waitFor(() => expect(pushSingle).toHaveBeenCalledWith("visitas", g.visita!.id));
    const orden = pushSingle.mock.calls.map((c) => c[0]);
    expect(orden.indexOf("contactos")).toBeLessThan(orden.lastIndexOf("visitas"));
  });

  it("no hay campos para editar el nombre de un contacto", async () => {
    const g = await escenario();
    await abrir(g.visita!.id!);
    await waitFor(() => expect(selector("Médico Responsable").value).toBe("c-1"));
    // El nombre solo aparece en el selector; ningún <input> de texto lo edita.
    const conNombre = screen.queryAllByDisplayValue(/Médica Uno|Tecnóloga/);
    expect(conNombre.length).toBeGreaterThan(0);
    for (const el of conNombre) expect(el.tagName).toBe("SELECT");
  });
});

describe("InfoModulo — cliente y sede de solo lectura", () => {
  beforeEach(async () => {
    await resetTestDb();
    pushSingle.mockClear();
    useDb.mockReturnValue({ isReady: true });
  });
  afterEach(() => cleanup());

  it("muestra los datos del cliente y la sede deshabilitados, con la indicación", async () => {
    const g = await seedGraph();
    await abrir(g.visita!.id!);

    const nombre = screen.getByDisplayValue(g.cliente.nombre_cliente);
    expect(nombre).toBeDisabled();
    expect(screen.getByDisplayValue(g.cliente.nit!)).toBeDisabled();
    expect(screen.getByDisplayValue(g.sede.nombre_sede)).toBeDisabled();
    expect(screen.getByDisplayValue("Cundinamarca")).toBeDisabled();
    expect(screen.getByDisplayValue("Bogotá")).toBeDisabled();
    expect(screen.getByText(/se corrigen desde la ficha del cliente/i)).toBeInTheDocument();
  });

  it("intentar cambiar un dato del cliente no escribe nada", async () => {
    const g = await seedGraph();
    await abrir(g.visita!.id!);

    const nombre = screen.getByDisplayValue(g.cliente.nombre_cliente);
    fireEvent.change(nombre, { target: { value: "Otro nombre" } });
    fireEvent.blur(nombre);

    expect(await db.clientes.get(g.cliente.id!)).toMatchObject({
      nombre_cliente: g.cliente.nombre_cliente,
      sync_status: "synced",
    });
    expect(pushSingle).not.toHaveBeenCalledWith("clientes", expect.anything());
    expect(pushSingle).not.toHaveBeenCalledWith("sedes", expect.anything());
  });

  it("la sala (ubicación) sigue editable", async () => {
    const g = await seedGraph();
    await abrir(g.visita!.id!);
    const etiqueta = screen.getByText("Código de Habilitación");
    const input = etiqueta.closest("div")!.parentElement!.querySelector("input")!;
    expect(input).not.toBeDisabled();
  });
});
