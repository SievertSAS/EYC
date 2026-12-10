import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { FilaAuditoria } from "@/lib/auditoria/historial";
import { HistorialCambiosCliente } from "./historial-cambios-cliente";

const cargarHistorial = vi.fn();
vi.mock("@/lib/auditoria/historial", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auditoria/historial")>()),
  cargarHistorial: (...args: unknown[]) => cargarHistorial(...args),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

function fila(overrides: Partial<FilaAuditoria>): FilaAuditoria {
  return {
    id: 1,
    tabla: "clientes",
    registro_id: "c1",
    operacion: "UPDATE",
    cambios: {},
    auth_uid: null,
    usuario_id: null,
    usuario_nombre: null,
    rol: null,
    fecha: "2026-12-10T12:56:46Z",
    ...overrides,
  };
}

const nombres = { c1: "HOSPITAL SUSANA LOPEZ", s1: "Sede principal" };

describe("HistorialCambiosCliente", () => {
  beforeEach(() => {
    cargarHistorial.mockReset();
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  });
  afterEach(cleanup);

  it("shows who changed which field, with before and after values", async () => {
    cargarHistorial.mockResolvedValue([
      fila({
        usuario_nombre: "Juan Camilo",
        cambios: { nombre_cliente: { antes: "HOSPITAL SUSANA LOPEZ", despues: "miraflores" } },
      }),
    ]);

    render(<HistorialCambiosCliente registroIds={["c1", "s1"]} nombres={nombres} />);

    expect(await screen.findByText("Juan Camilo")).toBeTruthy();
    expect(screen.getByText("Nombre cliente")).toBeTruthy();
    expect(screen.getAllByText("HOSPITAL SUSANA LOPEZ").length).toBeGreaterThan(0);
    expect(screen.getByText("miraflores")).toBeTruthy();
    expect(cargarHistorial).toHaveBeenCalledWith(expect.anything(), ["c1", "s1"]);
  });

  it("labels the affected record and creations of child records", async () => {
    cargarHistorial.mockResolvedValue([
      fila({ tabla: "sedes", registro_id: "s1", operacion: "INSERT", usuario_nombre: "Ana" }),
    ]);

    render(<HistorialCambiosCliente registroIds={["c1", "s1"]} nombres={nombres} />);

    expect(await screen.findByText(/Sede · Sede principal/)).toBeTruthy();
    expect(screen.getByText(/Creó el registro/)).toBeTruthy();
  });

  it("marks changes made without a logged-in user", async () => {
    cargarHistorial.mockResolvedValue([fila({ rol: "service_role" })]);

    render(<HistorialCambiosCliente registroIds={["c1"]} nombres={nombres} />);

    expect(await screen.findByText(/Sin usuario \(service_role\)/)).toBeTruthy();
  });

  it("shows an empty state when there is no history", async () => {
    cargarHistorial.mockResolvedValue([]);

    render(<HistorialCambiosCliente registroIds={["c1"]} nombres={nombres} />);

    expect(await screen.findByText(/Sin cambios registrados/)).toBeTruthy();
  });

  it("shows the error when the query fails", async () => {
    cargarHistorial.mockRejectedValue(new Error("permission denied"));

    render(<HistorialCambiosCliente registroIds={["c1"]} nombres={nombres} />);

    expect(await screen.findByText(/permission denied/)).toBeTruthy();
  });

  it("explains that history needs a connection when offline", async () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });

    render(<HistorialCambiosCliente registroIds={["c1"]} nombres={nombres} />);

    expect(await screen.findByText(/requiere conexión/)).toBeTruthy();
    expect(cargarHistorial).not.toHaveBeenCalled();
  });
});
