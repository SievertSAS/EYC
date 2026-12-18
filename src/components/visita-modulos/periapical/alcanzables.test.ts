import { describe, expect, it } from "vitest";
import { getModules } from "@/lib/equipos/registry";

// La página de la visita solo abre un `?modulo=` que figure en la lista de
// módulos de la visita. Con PERIAPICAL registrado (PR4), esa lista es la del
// paquete y las pantallas del periapical son alcanzables.
describe("pantallas PERIAPICAL alcanzables con el paquete registrado", () => {
  it.each(["PERIAPICAL", "PERIAPICAL_PORTATIL"] as const)(
    "%s lista grupo-a/b/c y pre-informe entre sus módulos",
    (tipo) => {
      const ids = getModules(tipo).map((m) => m.id);
      expect(ids).toContain("grupo-a");
      expect(ids).toContain("grupo-b");
      expect(ids).toContain("grupo-c");
      expect(ids).toContain("pre-informe");
    }
  );
});
