import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ConceptoGeneralBadge } from "./concepto-general-badge";

afterEach(cleanup);

// #267: insignia del concepto general guardado en las vistas de informes
// (listado, detalle y /verificar). CONDICIONADO va en ámbar.
describe("ConceptoGeneralBadge", () => {
  it("FAVORABLE en verde", () => {
    render(<ConceptoGeneralBadge concepto="FAVORABLE" />);
    const b = screen.getByTestId("concepto-general");
    expect(b.textContent).toBe("FAVORABLE");
    expect(b.className).toContain("emerald");
  });

  it("NO_FAVORABLE en rojo (texto tal como se guarda)", () => {
    render(<ConceptoGeneralBadge concepto="NO_FAVORABLE" />);
    const b = screen.getByTestId("concepto-general");
    expect(b.textContent).toBe("NO_FAVORABLE");
    expect(b.className).toContain("red");
  });

  it("CONDICIONADO en ámbar, no en rojo", () => {
    render(<ConceptoGeneralBadge concepto="CONDICIONADO" />);
    const b = screen.getByTestId("concepto-general");
    expect(b.textContent).toBe("CONDICIONADO");
    expect(b.className).toContain("amber");
    expect(b.className).not.toContain("red");
  });

  it("sin concepto muestra un guion neutro", () => {
    render(<ConceptoGeneralBadge concepto={null} />);
    const b = screen.getByTestId("concepto-general");
    expect(b.textContent).toBe("—");
    expect(b.className).toContain("slate");
  });

  it("acepta clases extra (p. ej. whitespace-nowrap del listado)", () => {
    render(<ConceptoGeneralBadge concepto="FAVORABLE" className="whitespace-nowrap" />);
    expect(screen.getByTestId("concepto-general").className).toContain("whitespace-nowrap");
  });
});
