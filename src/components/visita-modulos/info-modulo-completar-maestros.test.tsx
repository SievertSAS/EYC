import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { makeVisita } from "@/test/factories";
import { getCamposFaltantesInfo } from "@/lib/workflow/module-completeness";

// ============================================================
//  #263 — cliente y sede desde la visita: un campo VACÍO al cargar el módulo
//  se puede completar (y corregir mientras se sigue en el módulo); un campo
//  que ya tenía valor es de solo lectura (se corrige en la ficha del cliente).
//  Se guarda solo ese campo (push por campo de #275 PR5).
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

/** Input del campo con esa etiqueta (EditableField: <p>label</p> + <input>). */
function campo(label: string) {
  const etiqueta = screen.getByText(label, { selector: "p" });
  return etiqueta.parentElement!.querySelector("input, select") as
    | HTMLInputElement
    | HTMLSelectElement;
}

function escribir(label: string, valor: string) {
  const input = campo(label);
  fireEvent.change(input, { target: { value: valor } });
  fireEvent.blur(input);
}

async function abrir(visitaId: string) {
  const r = render(<InfoModulo visitaId={visitaId} />);
  await screen.findByText(/Volver al workspace/i);
  return r;
}

describe("InfoModulo — completar cliente y sede vacíos desde la visita", () => {
  beforeEach(async () => {
    await resetTestDb();
    pushSingle.mockClear();
    useDb.mockReturnValue({ isReady: true });
  });
  afterEach(() => cleanup());

  it("un campo vacío del cliente es editable y guarda SOLO ese campo", async () => {
    const g = await seedGraph(); // cliente sin teléfono
    await abrir(g.visita!.id!);

    expect(campo("Teléfono")).not.toBeDisabled();
    escribir("Teléfono", "6011234567");

    await waitFor(async () => {
      const c = (await db.clientes.get(g.cliente.id!)) as unknown as Record<string, unknown>;
      expect(c).toMatchObject({
        telefono: "6011234567",
        nombre_cliente: g.cliente.nombre_cliente,
        sync_status: "pending",
        campos_pendientes: ["telefono"],
      });
    });
    expect(pushSingle).toHaveBeenCalledWith("clientes", g.cliente.id);
  });

  it("un campo vacío de la sede es editable y guarda solo ese campo", async () => {
    const g = await seedGraph(); // sede sin dirección
    await abrir(g.visita!.id!);

    escribir("Dirección", "Calle 1 # 2-3");

    await waitFor(async () => {
      const s = (await db.sedes.get(g.sede.id!)) as unknown as Record<string, unknown>;
      expect(s).toMatchObject({
        direccion_sede: "Calle 1 # 2-3",
        campos_pendientes: ["direccion_sede"],
      });
    });
    expect(pushSingle).toHaveBeenCalledWith("sedes", g.sede.id);
  });

  it("un campo con valor al cargar es de solo lectura", async () => {
    const g = await seedGraph();
    await db.clientes.update(g.cliente.id!, { telefono: "300", naturaleza: "privado" });
    await abrir(g.visita!.id!);

    expect(campo("Teléfono")).toBeDisabled();
    expect(campo("Naturaleza de la Institución")).toBeDisabled();
    expect(campo("Nombre de la Institución")).toBeDisabled();
    expect(campo("NIT")).toBeDisabled();
    expect(campo("Sede")).toBeDisabled();
  });

  it("lo completado en esta sesión sigue editable hasta recargar; no se puede vaciar", async () => {
    const g = await seedGraph();
    const r = await abrir(g.visita!.id!);

    escribir("Representante Legal", "Ana Pérez");
    await waitFor(async () =>
      expect((await db.clientes.get(g.cliente.id!))?.nombre_representante_legal).toBe("Ana Pérez")
    );
    // Sigue editable: corrige el error de tipeo.
    await waitFor(() => expect(campo("Representante Legal")).toHaveValue("Ana Pérez"));
    expect(campo("Representante Legal")).not.toBeDisabled();
    escribir("Representante Legal", "Ana Pérez Gómez");
    await waitFor(async () =>
      expect((await db.clientes.get(g.cliente.id!))?.nombre_representante_legal).toBe(
        "Ana Pérez Gómez"
      )
    );
    // Vaciarlo no se guarda.
    escribir("Representante Legal", "");
    expect((await db.clientes.get(g.cliente.id!))?.nombre_representante_legal).toBe(
      "Ana Pérez Gómez"
    );

    // Recargar el módulo: ya tiene valor → solo lectura.
    r.unmount();
    await abrir(g.visita!.id!);
    expect(campo("Representante Legal")).toBeDisabled();
  });

  it("naturaleza vacía se elige del selector y guarda solo ese campo", async () => {
    const g = await seedGraph();
    await abrir(g.visita!.id!);

    const sel = campo("Naturaleza de la Institución");
    expect(sel).not.toBeDisabled();
    fireEvent.change(sel, { target: { value: "publico" } });

    await waitFor(async () => {
      const c = (await db.clientes.get(g.cliente.id!)) as unknown as Record<string, unknown>;
      expect(c).toMatchObject({ naturaleza: "publico", campos_pendientes: ["naturaleza"] });
    });
  });

  it("departamento y ciudad vacíos de la sede se pueden completar (texto libre)", async () => {
    const g = await seedGraph();
    await db.sedes.update(g.sede.id!, { departamento: undefined, ciudad: undefined });
    await abrir(g.visita!.id!);

    escribir("Departamento", "Antioquia");
    await waitFor(async () =>
      expect((await db.sedes.get(g.sede.id!))?.departamento).toBe("Antioquia")
    );
    escribir("Ciudad", "Medellín");
    await waitFor(async () => {
      const s = (await db.sedes.get(g.sede.id!)) as unknown as Record<string, unknown>;
      expect(s).toMatchObject({ departamento: "Antioquia", ciudad: "Medellín" });
      expect(s.campos_pendientes).toEqual(["departamento", "ciudad"]);
    });
  });

  it("la otra visita del mismo cliente ve el valor completado (fila compartida)", async () => {
    const g = await seedGraph();
    const visitaB = makeVisita(g.solicitud!.id!, {
      equipo_id: g.equipo.id,
      ubicacion_id: g.ubicacion.id,
    });
    await db.visitas.add(visitaB);
    const r = await abrir(g.visita!.id!);
    escribir("Teléfono", "6019999999");
    await waitFor(async () =>
      expect((await db.clientes.get(g.cliente.id!))?.telefono).toBe("6019999999")
    );
    r.unmount();

    await abrir(visitaB.id!);
    expect(campo("Teléfono")).toHaveValue("6019999999");
    expect(campo("Teléfono")).toBeDisabled();
  });

  it("completar teléfono, naturaleza y representante legal los saca de los faltantes", async () => {
    const g = await seedGraph();
    const faltan = async () =>
      (await getCamposFaltantesInfo(g.visita!))
        .map((f) => f.campo)
        .filter((c) => c.startsWith("cliente."));
    expect(await faltan()).toEqual([
      "cliente.telefono",
      "cliente.naturaleza",
      "cliente.nombre_representante_legal",
    ]);

    await abrir(g.visita!.id!);
    escribir("Teléfono", "6011234567");
    fireEvent.change(campo("Naturaleza de la Institución"), { target: { value: "privado" } });
    escribir("Representante Legal", "Ana Pérez");

    await waitFor(async () => expect(await faltan()).toEqual([]));
  });

  it("muestra la indicación ajustada", async () => {
    const g = await seedGraph();
    await abrir(g.visita!.id!);
    expect(
      screen.getByText(
        "Cliente y sede: los datos ya registrados se corrigen desde la ficha del cliente; desde la visita solo se completan los vacíos."
      )
    ).toBeInTheDocument();
  });
  it("un cambio externo mientras el usuario escribe no le borra el texto", async () => {
    // Carrera real: el usuario guarda, vuelve a escribir enseguida y la
    // recarga del primer guardado (o un pull) llega en pleno tipeo. Antes,
    // el campo se pisaba con el valor guardado y la corrección no se subía.
    const g = await seedGraph();
    await abrir(g.visita!.id!);

    fireEvent.change(campo("Representante Legal"), { target: { value: "Ana Pérez Gómez" } });
    await db.clientes.update(g.cliente.id!, {
      nombre_representante_legal: "Ana Pérez",
      nit: "900111222",
    });
    await waitFor(() => expect(campo("NIT")).toHaveValue("900111222"));
    expect(campo("Representante Legal")).toHaveValue("Ana Pérez Gómez");

    fireEvent.blur(campo("Representante Legal"));
    await waitFor(async () =>
      expect((await db.clientes.get(g.cliente.id!))?.nombre_representante_legal).toBe(
        "Ana Pérez Gómez"
      )
    );
  });
});
