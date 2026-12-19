import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EnlaceAccion } from "./enlace-accion";

// En modo lectura los módulos de pruebas van dentro de un `fieldset disabled`,
// que deshabilita todo botón. Volver al workspace o abrir el manual son
// acciones de consulta: tienen que seguir funcionando.
describe("EnlaceAccion dentro de un fieldset deshabilitado", () => {
  afterEach(cleanup);

  // happy-dom no aplica el `disabled` del fieldset a los botones (el navegador
  // sí), así que acá solo se comprueba que el enlace no queda deshabilitado.
  it("sigue habilitado y ejecuta la acción", () => {
    const accion = vi.fn();
    render(
      <fieldset disabled>
        <EnlaceAccion href="/dashboard/visitas/v1" onClick={accion}>
          Volver al workspace
        </EnlaceAccion>
        <button type="button">Guardar</button>
      </fieldset>
    );
    const enlace = screen.getByRole("button", { name: "Volver al workspace" });
    expect(enlace.matches(":disabled")).toBe(false);
    fireEvent.click(enlace);
    expect(accion).toHaveBeenCalledTimes(1);
  });

  it("no navega con el href: la acción la decide onClick", () => {
    render(
      <EnlaceAccion href="/x" onClick={() => {}}>
        Ir
      </EnlaceAccion>
    );
    const evento = new MouseEvent("click", { bubbles: true, cancelable: true });
    screen.getByRole("button", { name: "Ir" }).dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
  });
});
