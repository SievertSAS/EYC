import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Gauge } from "lucide-react";

const useImagenSrc = vi.fn();
vi.mock("@/hooks/use-imagen-src", () => ({ useImagenSrc: (e: unknown) => useImagenSrc(e) }));

import { Alert, CollapsibleSection, ConceptoSelect, ImageSlot, StepHeader, Tip } from "./index";

afterEach(() => {
  cleanup();
  useImagenSrc.mockReset();
});

describe("compartido — atoms presentacionales", () => {
  it("Alert y Tip muestran su contenido", () => {
    render(
      <>
        <Alert>Cuidado</Alert>
        <Tip>Consejo</Tip>
      </>
    );
    expect(screen.getByText("Cuidado")).toBeInTheDocument();
    expect(screen.getByText("Consejo")).toBeInTheDocument();
  });

  it("StepHeader muestra paso, título y descripción opcional", () => {
    const { rerender } = render(<StepHeader step="3.A.1" title="Levantamiento" icon={Gauge} />);
    expect(screen.getByText("3.A.1")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Levantamiento" })).toBeInTheDocument();
    rerender(
      <StepHeader step="3.A.1" title="Levantamiento" icon={Gauge}>
        Detalle
      </StepHeader>
    );
    expect(screen.getByText("Detalle")).toBeInTheDocument();
  });

  it("CollapsibleSection abre por defecto, colapsa y respeta defaultOpen=false", () => {
    const { rerender } = render(
      <CollapsibleSection title="Sección">
        <p>cuerpo</p>
      </CollapsibleSection>
    );
    expect(screen.getByText("cuerpo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Sección/ }));
    expect(screen.queryByText("cuerpo")).not.toBeInTheDocument();
    rerender(
      <CollapsibleSection title="Otra" defaultOpen={false}>
        <p>oculto</p>
      </CollapsibleSection>
    );
    expect(screen.queryByText("oculto")).not.toBeInTheDocument();
  });

  it.each([
    ["Conforme", "emerald"],
    ["No_conforme", "red"],
    ["No_aplica", "slate-500"],
    [undefined, "bg-white"],
  ])("ConceptoSelect(%s) aplica su color y emite el cambio", (valor, clase) => {
    const onChange = vi.fn();
    render(<ConceptoSelect value={valor} onChange={onChange} />);
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.className).toContain(clase);
    expect(select.value).toBe(valor ?? "");
    fireEvent.change(select, { target: { value: "Conforme" } });
    expect(onChange).toHaveBeenCalledWith("Conforme");
  });

  it("ImageSlot sin preview: acepta solo imágenes (input y drop)", () => {
    useImagenSrc.mockReturnValue(null);
    const onCapture = vi.fn();
    const { container } = render(
      <ImageSlot label="Foto" onCapture={onCapture} onRemove={vi.fn()} />
    );
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const img = new File([new Uint8Array([1])], "a.jpg", { type: "image/jpeg" });
    const txt = new File(["x"], "a.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [txt] } });
    expect(onCapture).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [img] } });
    expect(onCapture).toHaveBeenCalledWith(img);

    const zona = screen.getByRole("button", { name: /Tomar foto/ });
    fireEvent.dragOver(zona);
    expect(zona.className).toContain("bg-primary/5");
    fireEvent.dragLeave(zona);
    expect(zona.className).not.toContain("bg-primary/5");
    fireEvent.drop(zona, { dataTransfer: { files: [img] } });
    expect(onCapture).toHaveBeenCalledTimes(2);
  });

  it("ImageSlot con preview muestra la imagen y permite quitarla", () => {
    useImagenSrc.mockReturnValue("blob:preview");
    const onRemove = vi.fn();
    render(
      <ImageSlot label="Foto" evidencia={{ id: "e1" }} onCapture={vi.fn()} onRemove={onRemove} />
    );
    expect(screen.getByRole("img", { name: "Foto" })).toHaveAttribute("src", "blob:preview");
    fireEvent.click(screen.getByRole("button"));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});
