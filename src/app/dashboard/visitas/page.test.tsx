import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { makeRole, type RoleContextValue } from "@/test/roles";
import { seedGraph, seedInforme } from "@/test/seed";
import { makeSolicitud, makeVisita } from "@/test/factories";
import { fijarUrl } from "@/test/search-params";

// ============================================================
//  /dashboard/visitas — vista Tabla | Kanban + filtros combinables en la URL
// ============================================================

const { irAVisita } = vi.hoisted(() => ({ irAVisita: vi.fn() }));
let role: RoleContextValue = makeRole("coordinador");
import { esperarLayoutDeTabla, esperarLayoutSinAltoFijo } from "@/test/lista-layout";
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/components/role-provider", () => ({ useRole: () => role }));
vi.mock("@/lib/visita-nav", () => ({ irAVisita }));
vi.mock("next/navigation", async () => {
  const { useSearchParamsDeVentana } = await import("@/test/search-params");
  return { useSearchParams: useSearchParamsDeVentana };
});

import VisitasPage from "./page";

async function sembrar() {
  await db.usuarios.bulkAdd([
    { id: "tec-1", nombre: "Ana Pérez", cedula: "1", cargo: "tecnico", activo: true },
    { id: "tec-2", nombre: "Luis Gómez", cedula: "2", cargo: "tecnico", activo: true },
  ]);
  const norte = await seedGraph({ estadoVisita: "asignada" });
  await db.clientes.update(norte.cliente.id!, { nombre_cliente: "Clínica Norte" });
  await db.visitas.update(norte.visita!.id!, { tecnico_id: "tec-1", fecha_visita: "2026-03-01" });

  const sur = await seedGraph({ estadoVisita: "en_progreso", tipoEquipo: "CT" });
  await db.clientes.update(sur.cliente.id!, { nombre_cliente: "Hospital Sur" });
  await db.sedes.update(sur.sede.id!, { ciudad: "Medellín" });
  await db.visitas.update(sur.visita!.id!, { tecnico_id: "tec-2", fecha_visita: "2026-03-10" });

  const sur2 = await seedGraph({ estadoVisita: "aprobada", tipoEquipo: "CT" });
  await db.clientes.update(sur2.cliente.id!, { nombre_cliente: "Hospital Sur Dos" });
  await db.visitas.update(sur2.visita!.id!, { tecnico_id: "tec-1" });

  return { norte, sur, sur2 };
}

function tabla() {
  return screen.getByRole("table");
}

beforeEach(async () => {
  await resetTestDb();
  role = makeRole("coordinador");
  irAVisita.mockReset();
  fijarUrl("/dashboard/visitas");
});

describe("VisitasPage — vistas y filtros", () => {
  it("el toggle pasa a Kanban: columnas por estado con conteo, sin pestañas de estado", async () => {
    await sembrar();
    render(<VisitasPage />);
    await screen.findByRole("table");
    expect(screen.getByRole("tablist", { name: /Filtro de visitas/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Kanban" }));

    expect(await screen.findByRole("region", { name: "Asignada (1)" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "En Progreso (1)" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "En Revisión (0)" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Aprobada (1)" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("tablist", { name: /Filtro de visitas/ })).toBeNull();
    expect(window.location.search).toBe("?vista=kanban");
  });

  it("dos filtros desde la URL acotan la tabla y el kanban (AND)", async () => {
    await sembrar();
    fijarUrl("/dashboard/visitas?tipo=CT&tecnico=tec-1");
    render(<VisitasPage />);
    const t = await screen.findByRole("table");
    expect(within(t).getByText("Hospital Sur Dos")).toBeInTheDocument();
    expect(within(t).queryByText("Hospital Sur")).toBeNull();
    expect(within(t).queryByText("Clínica Norte")).toBeNull();
    expect(screen.getByText("Tipo de equipo: CT (Tomógrafo)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Kanban" }));
    expect(await screen.findByRole("region", { name: "Aprobada (1)" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Asignada (0)" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "En Progreso (0)" })).toBeInTheDocument();
    // Los filtros persisten al cambiar de vista
    expect(window.location.search).toBe("?vista=kanban&tecnico=tec-1&tipo=CT");
  });

  it("quitar un chip amplía los resultados y la búsqueda ignora tildes", async () => {
    await sembrar();
    fijarUrl("/dashboard/visitas?tipo=CT");
    render(<VisitasPage />);
    await screen.findByRole("table");
    expect(within(tabla()).queryByText("Clínica Norte")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Quitar filtro Tipo de equipo/ }));
    expect(await within(tabla()).findByText("Clínica Norte")).toBeInTheDocument();
    expect(window.location.search).toBe("");

    fireEvent.change(screen.getByPlaceholderText(/Buscar por cliente/), {
      target: { value: "clinica" },
    });
    expect(await within(tabla()).findByText("Clínica Norte")).toBeInTheDocument();
    expect(within(tabla()).queryByText("Hospital Sur")).toBeNull();
  });

  it("el técnico no ve el filtro de técnico y solo sus visitas", async () => {
    await sembrar();
    role = makeRole("tecnico", { usuarioId: "tec-2" });
    render(<VisitasPage />);
    const t = await screen.findByRole("table");
    expect(within(t).getByText("Hospital Sur")).toBeInTheDocument();
    expect(within(t).queryByText("Clínica Norte")).toBeNull();
    expect(screen.queryByRole("combobox", { name: /^Técnico/ })).toBeNull();
    expect(screen.getByRole("combobox", { name: /^Cliente/ })).toBeInTheDocument();
  });

  it("clic en una tarjeta del kanban abre la visita con irAVisita", async () => {
    const { sur } = await sembrar();
    fijarUrl("/dashboard/visitas?vista=kanban");
    render(<VisitasPage />);
    const card = await screen.findByRole("link", { name: /Abrir visita: Hospital Sur,/ });
    fireEvent.click(card);
    expect(irAVisita).toHaveBeenCalledWith(sur.visita!.id);
  });
});

// #265: cada visita se identifica por su solicitud y el número/estado del informe.
describe("VisitasPage — identificación de la visita y estado del informe", () => {
  async function sembrarConInformes() {
    const g = await sembrar();
    await db.solicitudes.update(g.norte.solicitud!.id!, { numero_solicitud: "SOL-2026-001" });
    await db.solicitudes.update(g.sur.solicitud!.id!, { numero_solicitud: "SOL-2026-002" });
    await db.solicitudes.update(g.sur2.solicitud!.id!, { numero_solicitud: "SOL-2026-003" });
    // sur: aprobado pero falló la subida del PDF; sur2: oficial; norte: sin informe
    await seedInforme(g.sur.visita!, { numero: "EYC-2026-010" });
    await seedInforme(g.sur2.visita!, { numero: "EYC-2026-011", conPdf: true });
    return g;
  }

  function filaDe(t: HTMLElement, cliente: string) {
    return within(t).getByText(cliente).closest("tr")!;
  }

  it("la tabla muestra número de solicitud, número de informe y estado por fila", async () => {
    await sembrarConInformes();
    render(<VisitasPage />);
    const t = await screen.findByRole("table");

    const norte = within(filaDe(t, "Clínica Norte"));
    expect(await norte.findByText("SOL-2026-001")).toBeInTheDocument();
    expect(norte.getByTestId("estado-informe-visita")).toHaveTextContent("Sin informe");
    expect(norte.queryByTestId("numero-informe")).toBeNull();

    const sur = within(filaDe(t, "Hospital Sur"));
    expect(sur.getByText("SOL-2026-002")).toBeInTheDocument();
    expect(sur.getByText("EYC-2026-010")).toBeInTheDocument();
    expect(sur.getByTestId("estado-informe-visita")).toHaveTextContent("Aprobado — PDF pendiente");

    const sur2 = within(filaDe(t, "Hospital Sur Dos"));
    expect(sur2.getByText("SOL-2026-003")).toBeInTheDocument();
    expect(sur2.getByText("EYC-2026-011")).toBeInTheDocument();
    expect(sur2.getByTestId("estado-informe-visita")).toHaveTextContent("Oficial");
    // Dentro de una fila clicable no hay enlaces anidados
    expect(sur2.queryByRole("link")).toBeNull();
  });

  it("las tarjetas móviles muestran número de informe y estado", async () => {
    await sembrarConInformes();
    render(<VisitasPage />);
    await screen.findByRole("table");
    const tarjetas = screen
      .getAllByTestId("identificacion-visita")
      .filter((el) => !el.closest("table"));
    const sur2 = tarjetas.find((el) => within(el).queryByText("EYC-2026-011"));
    expect(sur2).toBeDefined();
    expect(within(sur2!).getByText("SOL-2026-003")).toBeInTheDocument();
    expect(within(sur2!).getByTestId("estado-informe-visita")).toHaveTextContent("Oficial");
  });

  it("las tarjetas del kanban muestran número de solicitud, informe y estado", async () => {
    await sembrarConInformes();
    fijarUrl("/dashboard/visitas?vista=kanban");
    render(<VisitasPage />);
    const card = await screen.findByRole("link", { name: /Abrir visita: Hospital Sur,/ });
    expect(await within(card).findByText("SOL-2026-002")).toBeInTheDocument();
    expect(within(card).getByText("EYC-2026-010")).toBeInTheDocument();
    expect(within(card).getByTestId("estado-informe-visita")).toHaveTextContent(
      "Aprobado — PDF pendiente"
    );
  });
});

describe("VisitasPage — orden por columna (#288)", () => {
  /**
   * 26 visitas (2 páginas) con id fijo. Por defecto v-23 y v-25 quedan una en
   * cada página; las dos comparten la solicitud más baja y se desempatan por
   * número de informe. v-24 no tiene número de solicitud.
   */
  async function sembrarMuchas() {
    const g = await seedGraph({ conVisita: false });
    const baja = makeSolicitud(g.cliente.id!, {
      id: "sol-baja",
      numero_solicitud: "SOL-2025-999",
      ubicacion_id: g.ubicacion.id,
    });
    const sinNumero = makeSolicitud(g.cliente.id!, { id: "sol-sin", ubicacion_id: g.ubicacion.id });
    await db.solicitudes.bulkAdd([baja, sinNumero]);
    await db.solicitudes.update(g.solicitud!.id!, { numero_solicitud: "SOL-2026-500" });
    const visitas = Array.from({ length: 26 }, (_, i) => {
      const n = String(i).padStart(2, "0");
      const solicitud = i === 23 || i === 25 ? "sol-baja" : i === 24 ? "sol-sin" : g.solicitud!.id!;
      return makeVisita(solicitud, {
        id: `v-${n}`,
        equipo_id: g.equipo.id,
        ubicacion_id: g.ubicacion.id,
        estado_visita: i === 25 ? "en_revision" : "asignada",
        fecha_visita: `2026-05-${String(i + 1).padStart(2, "0")}`,
      });
    });
    await db.visitas.bulkAdd(visitas);
    await seedInforme(visitas[23], { id: "inf-23", numero: "EYC-2026-002" });
    await seedInforme(visitas[25], { id: "inf-25", numero: "EYC-2026-001" });
  }

  const filas = () => within(tabla()).getAllByRole("row").slice(1);

  it("Solicitud / Informe ordena por solicitud y luego informe, sobre toda la lista, y vuelve a la página 1", async () => {
    await sembrarMuchas();
    fijarUrl("/dashboard/visitas?pagina=2");
    render(<VisitasPage />);
    expect(await screen.findByText("Página 2 de 2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Solicitud \/ Informe/ }));
    expect(await screen.findByText("Página 1 de 2")).toBeInTheDocument();
    expect(window.location.search).toBe("?orden=solicitud");
    expect(within(filas()[0]).getByText("EYC-2026-001")).toBeInTheDocument();
    expect(within(filas()[1]).getByText("EYC-2026-002")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Solicitud \/ Informe/ })).toHaveAttribute(
      "aria-sort",
      "ascending"
    );

    // Descendente: la visita sin número de solicitud sigue al final (página 2)
    fireEvent.click(screen.getByRole("button", { name: /^Solicitud \/ Informe/ }));
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByText("Página 2 de 2")).toBeInTheDocument();
    expect(within(filas().at(-1)!).getByTestId("numero-solicitud")).toHaveTextContent("—");
  });

  it("Estado sigue el orden del flujo de la visita", async () => {
    await sembrarMuchas();
    render(<VisitasPage />);
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: /^Estado/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Estado/ }));
    expect(within(filas()[0]).getByText("EYC-2026-001")).toBeInTheDocument();
  });

  it("solo la columna de abrir queda sin ordenar", async () => {
    await sembrarMuchas();
    render(<VisitasPage />);
    await screen.findByRole("table");
    const ordenables = screen
      .getAllByRole("columnheader")
      .filter((th) => th.hasAttribute("aria-sort"));
    expect(ordenables).toHaveLength(8);
  });
});

describe("VisitasPage — layout (#291)", () => {
  it("búsqueda, selectores y fechas en una barra; pestañas en la cabecera fija; solo la tabla hace scroll", async () => {
    await sembrar();
    render(<VisitasPage />);
    await screen.findByRole("table");
    const toolbar = esperarLayoutDeTabla();
    expect(within(toolbar).getByPlaceholderText(/Buscar por cliente/)).toBeInTheDocument();
    for (const nombre of [/^Técnico/, /^Cliente/, /^Tipo de equipo/, /^Ciudad/]) {
      expect(within(toolbar).getByRole("combobox", { name: nombre })).toBeInTheDocument();
    }
    expect(within(toolbar).getByLabelText("Fecha desde")).toBeInTheDocument();
    expect(within(toolbar).getByLabelText("Fecha hasta")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("lista-cabecera")).getByRole("tablist", {
        name: /Filtro de visitas/,
      })
    ).toBeInTheDocument();
  });

  it("en kanban la página mantiene su scroll normal", async () => {
    await sembrar();
    fijarUrl("/dashboard/visitas?vista=kanban");
    render(<VisitasPage />);
    await screen.findByRole("region", { name: /^Asignada/ });
    esperarLayoutSinAltoFijo();
  });
});
