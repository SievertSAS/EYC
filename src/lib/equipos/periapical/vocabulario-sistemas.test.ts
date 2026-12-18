import { describe, expect, it } from "vitest";
import { SISTEMAS_ADQUISICION } from "@/lib/db/types";
import { CONFIG_PERI } from "./config-pruebas";

// 3.A.9 compara `equipo.sistema_adquisicion` con `CONFIG_PERI.sistemasSinPelicula`
// por igualdad exacta: si el dropdown cambia un texto, la prueba dejaría de
// reconocer el sistema sin película sin avisar.
describe("vocabulario sistemasSinPelicula vs SISTEMAS_ADQUISICION", () => {
  const opciones = SISTEMAS_ADQUISICION.map((o) => o.value as string);

  it("hay sistemas sin película configurados", () => {
    expect(CONFIG_PERI.sistemasSinPelicula.length).toBeGreaterThan(0);
  });

  it.each(CONFIG_PERI.sistemasSinPelicula)("%s es exactamente una opción del dropdown", (s) => {
    expect(opciones).toContain(s);
  });

  it("los sistemas con película no están en la lista de sin película", () => {
    const conPelicula = opciones.filter((o) => !CONFIG_PERI.sistemasSinPelicula.includes(o));
    expect(conPelicula).toEqual(
      expect.arrayContaining(["Análogo: Revelado manual", "Monitor análogo", "No Aplica"])
    );
  });
});
