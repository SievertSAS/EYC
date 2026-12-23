import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { EstadoInformeVisitaBadge, IdentificacionVisita } from "./identificacion-visita";

// ============================================================
//  #265 — número de solicitud + número/estado del informe de una visita
// ============================================================

describe("EstadoInformeVisitaBadge", () => {
  it.each([
    ["sin_informe", "Sin informe", "bg-slate-100"],
    ["aprobado_sin_pdf", "Aprobado — PDF pendiente", "bg-amber-100"],
    ["oficial", "Oficial", "bg-emerald-100"],
    ["en_correccion", "En corrección", "bg-blue-100"],
  ] as const)("%s → %s", (estado, texto, clase) => {
    render(<EstadoInformeVisitaBadge estado={estado} />);
    const badge = screen.getByTestId("estado-informe-visita");
    expect(badge).toHaveTextContent(texto);
    expect(badge).toHaveAttribute("data-estado", estado);
    expect(badge.className).toContain(clase);
  });
});

describe("#271 — en_correccion cubre ajustes del cliente y reapertura interna", () => {
  it("la etiqueta es neutra: no menciona al cliente", () => {
    render(<EstadoInformeVisitaBadge estado="en_correccion" />);
    expect(screen.getByTestId("estado-informe-visita").textContent?.trim()).toBe("En corrección");
  });
});

describe("IdentificacionVisita", () => {
  const oficial = {
    numeroSolicitud: "SOL-2026-001",
    resumen: {
      estado: "oficial" as const,
      numeroInforme: "EYC-2026-007",
      informe: { id: "inf-7" } as never,
    },
  };

  it("muestra solicitud, informe y estado como texto plano sin href", () => {
    render(<IdentificacionVisita identificacion={oficial} />);
    expect(screen.getByText("SOL-2026-001")).toBeInTheDocument();
    expect(screen.getByText("EYC-2026-007")).toBeInTheDocument();
    expect(screen.getByTestId("estado-informe-visita")).toHaveTextContent("Oficial");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("con hrefInforme el número de informe enlaza al informe", () => {
    render(
      <IdentificacionVisita identificacion={oficial} hrefInforme="/dashboard/informes/inf-7" />
    );
    expect(screen.getByRole("link", { name: /EYC-2026-007/ })).toHaveAttribute(
      "href",
      "/dashboard/informes/inf-7"
    );
  });

  it("sin solicitud ni informe muestra guiones y 'Sin informe'", () => {
    render(<IdentificacionVisita identificacion={{ resumen: { estado: "sin_informe" } }} />);
    expect(screen.getByTestId("numero-solicitud")).toHaveTextContent("—");
    expect(screen.queryByTestId("numero-informe")).toBeNull();
    expect(screen.getByTestId("estado-informe-visita")).toHaveTextContent("Sin informe");
  });
});
