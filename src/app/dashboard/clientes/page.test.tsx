import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { makeRole } from "@/test/roles";
import { makeCliente } from "@/test/factories";

// ============================================================
//  /dashboard/clientes — #288: orden por columna antes de paginar
// ============================================================

const role = makeRole("coordinador");
import { esperarLayoutDeTabla } from "@/test/lista-layout";
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/components/role-provider", () => ({ useRole: () => role }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/cliente-form-dialog", () => ({ ClienteFormDialog: () => null }));

import ClientesPage from "./page";

/** 26 clientes (2 páginas). En el orden por defecto, "Árbol Médico" queda en la página 2. */
async function sembrar() {
  const clientes = Array.from({ length: 26 }, (_, i) => {
    const n = String(i).padStart(2, "0");
    return makeCliente({ id: `c-${n}`, nombre_cliente: `Zeta ${n}`, nit: String(1000 + i) });
  });
  clientes[25] = { ...clientes[25], nombre_cliente: "Árbol Médico", nit: "9" };
  await db.clientes.bulkAdd(clientes);
}

const primeraFila = () => within(screen.getByRole("table")).getAllByRole("row")[1];

beforeEach(async () => {
  await resetTestDb();
});

describe("ClientesPage — orden por columna", () => {
  it("ordenar por Cliente reordena toda la lista (antes de paginar) y vuelve a la página 1", async () => {
    await sembrar();
    render(<ClientesPage />);
    await screen.findByRole("table");
    expect(within(screen.getByRole("table")).queryByText("Árbol Médico")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByText("Página 2 de 2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Cliente/ }));
    expect(await screen.findByText("Página 1 de 2")).toBeInTheDocument();
    expect(within(primeraFila()).getByText("Árbol Médico")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Cliente/ })).toHaveAttribute(
      "aria-sort",
      "ascending"
    );

    // Descendente: el primero pasa a ser el último (página 2)
    fireEvent.click(screen.getByRole("button", { name: /^Cliente/ }));
    expect(within(primeraFila()).getByText("Zeta 24")).toBeInTheDocument();

    // Tercer clic: orden por defecto
    fireEvent.click(screen.getByRole("button", { name: /^Cliente/ }));
    expect(within(primeraFila()).getByText("Zeta 00")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Cliente/ })).toHaveAttribute(
      "aria-sort",
      "none"
    );
  });

  it("NIT se ordena por valor numérico", async () => {
    await sembrar();
    render(<ClientesPage />);
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: /^NIT/ }));
    expect(within(primeraFila()).getByText("Árbol Médico")).toBeInTheDocument();
  });

  it("la columna de abrir no es ordenable", async () => {
    await sembrar();
    render(<ClientesPage />);
    await screen.findByRole("table");
    const encabezados = screen.getAllByRole("columnheader");
    const ordenables = encabezados.filter((th) => th.hasAttribute("aria-sort"));
    expect(ordenables).toHaveLength(5);
    expect(screen.getByRole("columnheader", { name: "Abrir" })).not.toHaveAttribute("aria-sort");
  });
});

describe("ClientesPage — layout (#291)", () => {
  it("solo la tabla hace scroll: búsqueda en la barra fija y paginación fuera del scroll", async () => {
    await sembrar();
    render(<ClientesPage />);
    await screen.findByRole("table");
    const toolbar = esperarLayoutDeTabla();
    expect(within(toolbar).getByPlaceholderText(/Buscar por nombre o NIT/)).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Paginación" })).toBeInTheDocument();
  });
});
