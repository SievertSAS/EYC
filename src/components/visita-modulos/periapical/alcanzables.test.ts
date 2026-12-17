import { describe, expect, it } from "vitest";
import { getModules } from "@/lib/equipos/registry";

// La página de la visita solo abre un `?modulo=` que figure en la lista de
// módulos de la visita. Mientras PERIAPICAL no esté registrado (fase 5), esa
// lista es la de por defecto: ninguna pantalla nueva del periapical puede
// abrirse en producción aunque esté en el mapa por tipo.
describe("pantallas PERIAPICAL inalcanzables antes de registrar el paquete", () => {
  it.each(["PERIAPICAL", "PERIAPICAL_PORTATIL"] as const)(
    "%s no lista grupo-a/b/c entre sus módulos",
    (tipo) => {
      const ids = getModules(tipo).map((m) => m.id);
      expect(ids).not.toContain("grupo-a");
      expect(ids).not.toContain("grupo-b");
      expect(ids).not.toContain("grupo-c");
    }
  );
});
