import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Paginacion } from "./paginacion";

const base = { pagina: 2, totalPaginas: 3, desde: 26, hasta: 50, total: 60 };

describe("Paginacion", () => {
  it("muestra el rango, la página actual y navega", () => {
    const onCambiar = vi.fn();
    render(<Paginacion {...base} onCambiar={onCambiar} />);
    expect(screen.getByRole("navigation", { name: /paginación/i })).toBeInTheDocument();
    expect(screen.getByText("Mostrando 26–50 de 60")).toBeInTheDocument();
    expect(screen.getByText("Página 2 de 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Anterior/ }));
    expect(onCambiar).toHaveBeenLastCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
    expect(onCambiar).toHaveBeenLastCalledWith(3);
  });

  it("deshabilita Anterior en la primera página y Siguiente en la última", () => {
    const { rerender } = render(
      <Paginacion {...base} pagina={1} desde={1} hasta={25} onCambiar={vi.fn()} />
    );
    expect(screen.getByRole("button", { name: /Anterior/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Siguiente/ })).toBeEnabled();

    rerender(<Paginacion {...base} pagina={3} desde={51} hasta={60} onCambiar={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Anterior/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Siguiente/ })).toBeDisabled();
  });

  it("vuelve al inicio de la página al cambiar de página", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    render(<Paginacion {...base} onCambiar={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: "smooth" });

    scrollTo.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Anterior/ }));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    scrollTo.mockRestore();
  });

  it("no se muestra si todo cabe en una página", () => {
    const { container } = render(
      <Paginacion pagina={1} totalPaginas={1} desde={1} hasta={25} total={25} onCambiar={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
