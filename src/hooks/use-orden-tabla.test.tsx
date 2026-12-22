import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { fijarUrl } from "@/test/search-params";
import { parseFiltrosVisitas, serializarFiltrosVisitas } from "@/lib/listas/filtros-visitas";

vi.mock("next/navigation", async () => {
  const { useSearchParamsDeVentana } = await import("@/test/search-params");
  return { useSearchParams: useSearchParamsDeVentana };
});

import { useFiltrosUrl, usePaginaUrl } from "./use-filtros-url";
import { siguienteOrden, useOrdenTabla, useOrdenUrl } from "./use-orden-tabla";

// ============================================================
//  #288 — Estado del orden por columna: asc → desc → por defecto
// ============================================================

const COLUMNAS = ["cliente", "fecha"] as const;

describe("siguienteOrden", () => {
  it("ciclo asc → desc → sin orden en la misma columna", () => {
    const asc = siguienteOrden(null, "cliente");
    expect(asc).toEqual({ columna: "cliente", sentido: "asc" });
    const desc = siguienteOrden(asc, "cliente");
    expect(desc).toEqual({ columna: "cliente", sentido: "desc" });
    expect(siguienteOrden(desc, "cliente")).toBeNull();
  });

  it("otra columna siempre empieza en ascendente", () => {
    expect(siguienteOrden({ columna: "cliente", sentido: "desc" }, "fecha")).toEqual({
      columna: "fecha",
      sentido: "asc",
    });
  });
});

describe("useOrdenTabla (estado local)", () => {
  it("recorre el ciclo y avisa cada cambio", () => {
    const onCambio = vi.fn();
    const { result } = renderHook(() => useOrdenTabla<"cliente" | "fecha">({ onCambio }));
    expect(result.current[0]).toBeNull();

    act(() => result.current[1]("cliente"));
    expect(result.current[0]).toEqual({ columna: "cliente", sentido: "asc" });
    act(() => result.current[1]("cliente"));
    expect(result.current[0]).toEqual({ columna: "cliente", sentido: "desc" });
    act(() => result.current[1]("cliente"));
    expect(result.current[0]).toBeNull();
    expect(onCambio).toHaveBeenCalledTimes(3);
  });
});

describe("useOrdenUrl (orden en la URL, junto a los filtros)", () => {
  it("lee ?orden y ?dir; valores inválidos = sin orden", () => {
    fijarUrl("/dashboard/visitas?orden=fecha&dir=desc");
    const { result, rerender } = renderHook(() => useOrdenUrl(COLUMNAS));
    expect(result.current[0]).toEqual({ columna: "fecha", sentido: "desc" });

    fijarUrl("/dashboard/visitas?orden=otra&dir=desc");
    rerender();
    expect(result.current[0]).toBeNull();

    fijarUrl("/dashboard/visitas?orden=fecha&dir=raro");
    rerender();
    expect(result.current[0]).toEqual({ columna: "fecha", sentido: "asc" });
  });

  it("recorre el ciclo con replaceState, conserva filtros y vuelve a la página 1", () => {
    fijarUrl("/dashboard/visitas?tipo=CT&pagina=3");
    const push = vi.spyOn(window.history, "pushState");
    const { result } = renderHook(() => ({
      orden: useOrdenUrl(COLUMNAS),
      pagina: usePaginaUrl(),
    }));

    act(() => result.current.orden[1]("cliente"));
    expect(window.location.search).toBe("?tipo=CT&orden=cliente");
    expect(result.current.orden[0]).toEqual({ columna: "cliente", sentido: "asc" });
    expect(result.current.pagina[0]).toBe(1);

    act(() => result.current.orden[1]("cliente"));
    expect(window.location.search).toBe("?tipo=CT&orden=cliente&dir=desc");

    act(() => result.current.orden[1]("cliente"));
    expect(window.location.search).toBe("?tipo=CT");
    expect(result.current.orden[0]).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it("un cambio de filtros conserva el orden (y sigue volviendo a la página 1)", () => {
    fijarUrl("/dashboard/visitas?tipo=CT&orden=fecha&dir=desc&pagina=2");
    const { result } = renderHook(() => ({
      filtros: useFiltrosUrl(parseFiltrosVisitas, serializarFiltrosVisitas),
      orden: useOrdenUrl(COLUMNAS),
    }));
    act(() => result.current.filtros[1]({ q: "norte" }));
    expect(window.location.search).toBe("?q=norte&tipo=CT&orden=fecha&dir=desc");
    expect(result.current.orden[0]).toEqual({ columna: "fecha", sentido: "desc" });
  });
});
