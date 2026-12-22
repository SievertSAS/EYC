import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { db } from "@/lib/db";
import type { Informe } from "@/lib/db/types";
import { resetTestDb } from "@/test/db-reset";
import { makeRole } from "@/test/roles";

// ============================================================
//  /dashboard/informes — #288: orden por columna antes de paginar
// ============================================================

const role = makeRole("coordinador");
import { esperarLayoutDeTabla } from "@/test/lista-layout";
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/components/role-provider", () => ({ useRole: () => role }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import InformesPage from "./page";

function informe(i: number, extra: Partial<Informe> = {}): Informe {
  const n = String(i).padStart(2, "0");
  return {
    id: `i-${n}`,
    visita_id: `v-${n}`,
    equipo_id: "eq",
    ubicacion_id: "ub",
    numero_informe: `EYC-2026-0${n}`,
    version_actual: 1,
    qr_token: `qr-${n}`,
    fecha_emision: `2026-02-${n === "00" ? "28" : n}`,
    fecha_vencimiento: "2099-01-01",
    estado: "aprobado",
    sync_status: "synced",
    last_modified: "2026-03-01T00:00:00Z",
    ...extra,
  } as Informe;
}

/** 26 informes (2 páginas). En el orden por defecto, el más antiguo queda en la página 2. */
async function sembrar() {
  const informes = Array.from({ length: 26 }, (_, i) => informe(i));
  informes[25] = { ...informes[25], fecha_emision: "2020-01-01", fecha_vencimiento: "2022-01-01" };
  await db.informes.bulkAdd(informes);
}

const primeraFila = () => within(screen.getByRole("table")).getAllByRole("row")[1];

beforeEach(async () => {
  await resetTestDb();
});

describe("InformesPage — orden por columna", () => {
  it("ordenar por Fecha de informe reordena toda la lista y vuelve a la página 1", async () => {
    await sembrar();
    render(<InformesPage />);
    await screen.findByRole("table");
    expect(within(screen.getByRole("table")).queryByText("EYC-2026-025")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByText("Página 2 de 2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Fecha de informe/ }));
    expect(await screen.findByText("Página 1 de 2")).toBeInTheDocument();
    expect(within(primeraFila()).getByText("EYC-2026-025")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Fecha de informe/ }));
    expect(within(primeraFila()).getByText("EYC-2026-000")).toBeInTheDocument();
  });

  it("Vigencia ordena por fecha de vencimiento (vencidos primero en ascendente)", async () => {
    await sembrar();
    render(<InformesPage />);
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: /^Vigencia/ }));
    expect(within(primeraFila()).getByText("Vencido")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Vigencia/ })).toHaveAttribute(
      "aria-sort",
      "ascending"
    );
  });

  it("todas las columnas con datos son ordenables, abrir no", async () => {
    await sembrar();
    render(<InformesPage />);
    await screen.findByRole("table");
    const ordenables = screen
      .getAllByRole("columnheader")
      .filter((th) => th.hasAttribute("aria-sort"));
    expect(ordenables).toHaveLength(6);
  });
});

describe("InformesPage — layout (#291)", () => {
  it("búsqueda y pestañas de vigencia en una sola barra fija; solo la tabla hace scroll", async () => {
    await sembrar();
    render(<InformesPage />);
    await screen.findByRole("table");
    const toolbar = esperarLayoutDeTabla();
    expect(within(toolbar).getByPlaceholderText(/Buscar por número/)).toBeInTheDocument();
    expect(
      within(toolbar).getByRole("tablist", { name: "Filtro de informes" })
    ).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Paginación" })).toBeInTheDocument();
  });
});
