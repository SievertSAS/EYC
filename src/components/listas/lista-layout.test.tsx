import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TableCell, TableHead, TableRow } from "@/components/ui/table";
import { CampoBusqueda, ListaLayout, ListaToolbar, TablaLista } from "./lista-layout";

// ============================================================
//  #291 — layout de listas: cabecera fija, solo la tabla hace scroll
// ============================================================

function tabla(pagina = 1) {
  return (
    <TablaLista
      pagina={pagina}
      encabezado={
        <TableRow>
          <TableHead>Nombre</TableHead>
        </TableRow>
      }
    >
      <TableRow>
        <TableCell>Fila 1</TableCell>
      </TableRow>
    </TablaLista>
  );
}

describe("ListaLayout", () => {
  it("en escritorio ocupa el alto de la ventana y la cabecera no se encoge", () => {
    render(
      <ListaLayout titulo="Visitas" descripcion="Servicios" acciones={<button>Acción</button>}>
        <p>contenido</p>
      </ListaLayout>
    );
    const layout = screen.getByTestId("lista-layout");
    expect(layout).toHaveClass("md:h-[calc(100dvh-4rem)]", "lg:h-[calc(100dvh-5rem)]", "flex-col");
    const cabecera = screen.getByTestId("lista-cabecera");
    expect(cabecera).toHaveClass("shrink-0");
    expect(within(cabecera).getByRole("heading", { name: "Visitas" })).toBeInTheDocument();
    expect(within(cabecera).getByText("Servicios")).toBeInTheDocument();
    expect(within(cabecera).getByRole("button", { name: "Acción" })).toBeInTheDocument();
    const contenido = screen.getByTestId("lista-contenido");
    expect(contenido).toHaveClass("flex-1", "min-h-0");
    expect(within(contenido).getByText("contenido")).toBeInTheDocument();
  });

  it("sin alto fijo (kanban) la página conserva su scroll normal", () => {
    render(
      <ListaLayout titulo="Visitas" altoFijo={false}>
        <p>tablero</p>
      </ListaLayout>
    );
    const layout = screen.getByTestId("lista-layout");
    expect(layout.className).not.toMatch(/100dvh/);
    expect(screen.getByTestId("lista-contenido").className).not.toMatch(/min-h-0/);
  });

  it("los filtros van dentro de la cabecera fija", () => {
    render(
      <ListaLayout titulo="Clientes" filtros={<ListaToolbar>filtros</ListaToolbar>}>
        <p>contenido</p>
      </ListaLayout>
    );
    expect(within(screen.getByTestId("lista-cabecera")).getByTestId("lista-toolbar")).toHaveClass(
      "flex",
      "flex-wrap"
    );
  });
});

describe("TablaLista", () => {
  it("la tabla vive en su propio contenedor de scroll con el encabezado fijo", () => {
    render(tabla());
    const scroll = screen.getByTestId("lista-scroll");
    expect(scroll).toHaveClass("overflow-auto", "flex-1", "min-h-0");
    const table = within(scroll).getByRole("table");
    const thead = table.querySelector("thead")!;
    expect(thead).toHaveClass("sticky", "top-0", "z-10", "bg-slate-50");
    expect(thead.className).not.toMatch(/bg-slate-50\/60/);
    expect(within(table).getByText("Fila 1")).toBeInTheDocument();
  });

  it("al cambiar de página vuelve al inicio del scroll de la tabla", () => {
    const { rerender } = render(tabla(1));
    const scroll = screen.getByTestId("lista-scroll");
    scroll.scrollTop = 200;
    const set = vi.spyOn(scroll, "scrollTop", "set");
    rerender(tabla(2));
    expect(set).toHaveBeenCalledWith(0);
  });
});

describe("CampoBusqueda", () => {
  it("es flexible en la barra y emite el texto", () => {
    const onChange = vi.fn();
    render(<CampoBusqueda value="" onChange={onChange} placeholder="Buscar..." />);
    const input = screen.getByPlaceholderText("Buscar...");
    expect(input.parentElement).toHaveClass("flex-1");
    fireEvent.change(input, { target: { value: "abc" } });
    expect(onChange).toHaveBeenCalledWith("abc");
  });
});
