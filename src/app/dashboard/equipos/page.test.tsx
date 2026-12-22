import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { makeRole } from "@/test/roles";
import { makeCliente, makeEquipo, makeSede, makeUbicacion } from "@/test/factories";

// ============================================================
//  /dashboard/equipos — #288: orden por columna antes de paginar
// ============================================================

const role = makeRole("coordinador");
import { esperarLayoutDeTabla } from "@/test/lista-layout";
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/components/role-provider", () => ({ useRole: () => role }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/equipo-form-dialog", () => ({ EquipoFormDialog: () => null }));

import EquiposPage from "./page";

/** 26 equipos (2 páginas). En el orden por defecto, el más antiguo queda en la página 2. */
async function sembrar() {
  const cliente = makeCliente();
  const sede = makeSede(cliente.id!);
  const ubicacion = makeUbicacion(sede.id!);
  await db.clientes.add(cliente);
  await db.sedes.add(sede);
  await db.ubicaciones_rx.add(ubicacion);
  const equipos = Array.from({ length: 26 }, (_, i) => {
    const n = String(i).padStart(2, "0");
    return makeEquipo(ubicacion.id!, {
      id: `e-${n}`,
      gen_marca: `Marca ${n}`,
      gen_modelo: "M",
      gen_numero_serie: `S-${n}`,
      gen_fecha_fabricacion: `2020-${String((i % 12) + 1).padStart(2, "0")}`,
    });
  });
  equipos[25] = { ...equipos[25], gen_fecha_fabricacion: "1999" };
  equipos[24] = { ...equipos[24], gen_fecha_fabricacion: "" };
  await db.equipos.bulkAdd(equipos);
}

const primeraFila = () => within(screen.getByRole("table")).getAllByRole("row")[1];
const ultimaFila = () => within(screen.getByRole("table")).getAllByRole("row").at(-1)!;

beforeEach(async () => {
  await resetTestDb();
});

describe("EquiposPage — orden por columna", () => {
  it("ordenar por Fabricación reordena toda la lista y vuelve a la página 1", async () => {
    await sembrar();
    render(<EquiposPage />);
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByText("Página 2 de 2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Fabricación/ }));
    expect(await screen.findByText("Página 1 de 2")).toBeInTheDocument();
    expect(within(primeraFila()).getByText("S-25")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Fabricación/ })).toHaveAttribute(
      "aria-sort",
      "ascending"
    );

    // Descendente: la fecha vacía sigue al final (página 2)
    fireEvent.click(screen.getByRole("button", { name: /^Fabricación/ }));
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByText("Página 2 de 2")).toBeInTheDocument();
    expect(within(ultimaFila()).getByText("S-24")).toBeInTheDocument();
  });

  it("acciones y abrir no son ordenables", async () => {
    await sembrar();
    render(<EquiposPage />);
    await screen.findByRole("table");
    const ordenables = screen
      .getAllByRole("columnheader")
      .filter((th) => th.hasAttribute("aria-sort"));
    expect(ordenables).toHaveLength(6);
  });
});

describe("EquiposPage — layout (#291)", () => {
  it("búsqueda y filtro por tipo en una sola barra fija; solo la tabla hace scroll", async () => {
    await sembrar();
    render(<EquiposPage />);
    await screen.findByRole("table");
    const toolbar = esperarLayoutDeTabla();
    expect(within(toolbar).getByPlaceholderText(/Buscar por marca/)).toBeInTheDocument();
    expect(within(toolbar).getByRole("button", { name: /^Todos/ })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Paginación" })).toBeInTheDocument();
  });
});
