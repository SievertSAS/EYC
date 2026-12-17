import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import { InfoModulo } from "./info-modulo";
import { GrupoAModulo } from "./grupo-a-modulo";
import { GrupoEModulo } from "./grupo-e-modulo";
import { PreInformeModulo } from "./pre-informe-modulo";
import { componenteDeModulo } from "./modulos-por-tipo";

describe("componenteDeModulo", () => {
  it("resuelve los módulos de CONVENCIONAL", () => {
    expect(componenteDeModulo("CONVENCIONAL", "grupo-a")).toBe(GrupoAModulo);
    expect(componenteDeModulo("CONVENCIONAL", "grupo-e")).toBe(GrupoEModulo);
    expect(componenteDeModulo("CONVENCIONAL", "pre-informe")).toBe(PreInformeModulo);
  });

  it("info es núcleo: aplica a cualquier tipo, incluso sin tipo", () => {
    expect(componenteDeModulo("CONVENCIONAL", "info")).toBe(InfoModulo);
    expect(componenteDeModulo("VARIOS_RX", "info")).toBe(InfoModulo);
    expect(componenteDeModulo(undefined, "info")).toBe(InfoModulo);
  });

  it("pre-informe y grupos solo existen bajo CONVENCIONAL", () => {
    expect(componenteDeModulo("VARIOS_RX", "pre-informe")).toBeUndefined();
    expect(componenteDeModulo(undefined, "grupo-a")).toBeUndefined();
  });

  it("módulo desconocido -> undefined", () => {
    expect(componenteDeModulo("CONVENCIONAL", "grupo-z")).toBeUndefined();
  });
});

describe("componenteDeModulo — PERIAPICAL (guard de despacho, periapical-captura)", () => {
  const TIPOS = ["PERIAPICAL", "PERIAPICAL_PORTATIL"] as const;
  const IDS_CONOCIDOS = [
    "info",
    "grupo-a",
    "grupo-b",
    "grupo-c",
    "grupo-d",
    "grupo-e",
    "pre-informe",
  ];

  it.each(TIPOS)("%s no resuelve pre-informe (queda la vista legada, Q1)", (tipo) => {
    expect(componenteDeModulo(tipo, "pre-informe")).toBeUndefined();
  });

  it.each(TIPOS)("%s solo declara entradas dentro de info y grupo-a/b/c", (tipo) => {
    const resueltos = IDS_CONOCIDOS.filter((id) => componenteDeModulo(tipo, id) !== undefined);
    expect(["info", "grupo-a", "grupo-b", "grupo-c"]).toEqual(expect.arrayContaining(resueltos));
    expect(resueltos).not.toContain("grupo-d");
    expect(resueltos).not.toContain("grupo-e");
    expect(resueltos).not.toContain("pre-informe");
  });
});
