import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Table, TableHeader, TableRow } from "@/components/ui/table";
import { EncabezadoOrdenable } from "./encabezado-ordenable";
import type { OrdenColumna } from "@/lib/listas/ordenar";

// ============================================================
//  #288 — Encabezado de columna ordenable (botón dentro del <th>)
// ============================================================

function pintar(orden: OrdenColumna<"cliente" | "fecha"> | null, onOrdenar = vi.fn()) {
  render(
    <Table>
      <TableHeader>
        <TableRow>
          <EncabezadoOrdenable columna="cliente" orden={orden} onOrdenar={onOrdenar}>
            Cliente
          </EncabezadoOrdenable>
          <EncabezadoOrdenable
            columna="fecha"
            orden={orden}
            onOrdenar={onOrdenar}
            className="text-center"
          >
            Fecha
          </EncabezadoOrdenable>
        </TableRow>
      </TableHeader>
    </Table>
  );
  return onOrdenar;
}

const th = (nombre: string) => screen.getByRole("columnheader", { name: new RegExp(nombre) });

describe("EncabezadoOrdenable", () => {
  it("aria-sort refleja la columna y el sentido activos; el resto queda en none", () => {
    pintar({ columna: "cliente", sentido: "asc" });
    expect(th("Cliente")).toHaveAttribute("aria-sort", "ascending");
    expect(th("Fecha")).toHaveAttribute("aria-sort", "none");
  });

  it("descendente y sin orden", () => {
    pintar({ columna: "fecha", sentido: "desc" });
    expect(th("Fecha")).toHaveAttribute("aria-sort", "descending");
    expect(th("Cliente")).toHaveAttribute("aria-sort", "none");
  });

  it("el indicador cambia según el estado", () => {
    pintar({ columna: "cliente", sentido: "desc" });
    expect(th("Cliente").querySelector("[data-indicador='desc']")).not.toBeNull();
    expect(th("Fecha").querySelector("[data-indicador='ninguno']")).not.toBeNull();
  });

  it("el clic en el botón pide ordenar por esa columna", async () => {
    const onOrdenar = pintar(null);
    await userEvent.click(screen.getByRole("button", { name: /Fecha/ }));
    expect(onOrdenar).toHaveBeenCalledWith("fecha");
  });

  it("accesible por teclado: Tab llega al botón y Enter/Espacio ordenan", async () => {
    const onOrdenar = pintar(null);
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getByRole("button", { name: /Cliente/ })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onOrdenar).toHaveBeenLastCalledWith("cliente");
    await user.tab();
    await user.keyboard(" ");
    expect(onOrdenar).toHaveBeenLastCalledWith("fecha");
    expect(onOrdenar).toHaveBeenCalledTimes(2);
  });

  it("conserva las clases del th (alineación) y el botón es de tipo button", () => {
    pintar(null);
    expect(th("Fecha")).toHaveClass("text-center");
    expect(screen.getByRole("button", { name: /Fecha/ })).toHaveAttribute("type", "button");
  });
});
