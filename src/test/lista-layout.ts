import { expect } from "vitest";
import { screen, within } from "@testing-library/react";

// ============================================================
//  #291 — aserciones de estructura del layout de listas: solo la
//  tabla hace scroll, el encabezado es sticky, la cabecera (título +
//  filtros) queda fuera del scroll y la paginación también.
// ============================================================

/** Verifica la estructura de tabla con scroll propio. Devuelve la barra de filtros. */
export function esperarLayoutDeTabla(): HTMLElement {
  const layout = screen.getByTestId("lista-layout");
  expect(layout).toHaveClass("md:h-[calc(100dvh-4rem)]", "lg:h-[calc(100dvh-5rem)]");

  const scroll = screen.getByTestId("lista-scroll");
  const table = screen.getByRole("table");
  expect(scroll).toContainElement(table);
  expect(scroll).toHaveClass("overflow-auto");
  expect(table.querySelector("thead")).toHaveClass("sticky", "top-0");

  const cabecera = screen.getByTestId("lista-cabecera");
  expect(scroll).not.toContainElement(cabecera);
  const toolbar = within(cabecera).getByTestId("lista-toolbar");

  const nav = screen.queryByRole("navigation", { name: "Paginación" });
  if (nav) {
    expect(scroll).not.toContainElement(nav);
    expect(screen.getByTestId("lista-contenido")).toContainElement(nav);
  }
  return toolbar;
}

/** En kanban la página conserva su scroll normal (sin alto fijo). */
export function esperarLayoutSinAltoFijo() {
  expect(screen.getByTestId("lista-layout").className).not.toMatch(/100dvh/);
  expect(screen.queryByTestId("lista-scroll")).toBeNull();
}
