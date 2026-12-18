import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

import { InfoModulo } from "./info-modulo";
import { GrupoAModulo } from "./grupo-a-modulo";
import { GrupoBModulo } from "./grupo-b-modulo";
import { GrupoCModulo } from "./grupo-c-modulo";
import { GrupoEModulo } from "./grupo-e-modulo";
import { PreInformeModulo } from "./pre-informe-modulo";
import { componenteDeModulo } from "./modulos-por-tipo";
import { PeriGrupoAModulo } from "./periapical/peri-grupo-a-modulo";
import { PeriGrupoBModulo } from "./periapical/peri-grupo-b-modulo";
import { PeriGrupoCModulo } from "./periapical/peri-grupo-c-modulo";
import { PreInformePeriModulo } from "./periapical/pre-informe-peri-modulo";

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

  it.each(TIPOS)(
    "%s resuelve pre-informe a PreInformePeriModulo y no al de CONVENCIONAL",
    (tipo) => {
      expect(componenteDeModulo(tipo, "pre-informe")).toBe(PreInformePeriModulo);
      expect(componenteDeModulo(tipo, "pre-informe")).not.toBe(PreInformeModulo);
    }
  );

  it.each(TIPOS)("%s solo declara entradas dentro de info, grupo-a/b/c y pre-informe", (tipo) => {
    const resueltos = IDS_CONOCIDOS.filter((id) => componenteDeModulo(tipo, id) !== undefined);
    expect(["info", "grupo-a", "grupo-b", "grupo-c", "pre-informe"]).toEqual(
      expect.arrayContaining(resueltos)
    );
    expect(resueltos).not.toContain("grupo-d");
    expect(resueltos).not.toContain("grupo-e");
  });
});

describe("componenteDeModulo — PERIAPICAL grupo-a (periapical-captura PR2a)", () => {
  const TIPOS = ["PERIAPICAL", "PERIAPICAL_PORTATIL"] as const;
  const IDS = ["grupo-a", "grupo-b", "grupo-c", "grupo-d", "grupo-e", "pre-informe"];

  it.each(TIPOS)("%s resuelve grupo-a a PeriGrupoAModulo y no al de CONVENCIONAL", (tipo) => {
    expect(componenteDeModulo(tipo, "grupo-a")).toBe(PeriGrupoAModulo);
    expect(componenteDeModulo(tipo, "grupo-a")).not.toBe(GrupoAModulo);
  });

  it.each(TIPOS)("%s declara grupo-a entre los módulos por tipo", (tipo) => {
    expect(IDS.filter((id) => componenteDeModulo(tipo, id) !== undefined)).toContain("grupo-a");
  });

  it("CONVENCIONAL sigue resolviendo su propio grupo-a", () => {
    expect(componenteDeModulo("CONVENCIONAL", "grupo-a")).toBe(GrupoAModulo);
  });
});

describe("componenteDeModulo — PERIAPICAL grupo-b (periapical-captura PR3a)", () => {
  const TIPOS = ["PERIAPICAL", "PERIAPICAL_PORTATIL"] as const;
  const IDS = ["grupo-a", "grupo-b", "grupo-c", "grupo-d", "grupo-e", "pre-informe"];

  it.each(TIPOS)("%s resuelve grupo-b a PeriGrupoBModulo y no al de CONVENCIONAL", (tipo) => {
    expect(componenteDeModulo(tipo, "grupo-b")).toBe(PeriGrupoBModulo);
    expect(componenteDeModulo(tipo, "grupo-b")).not.toBe(GrupoBModulo);
  });

  it.each(TIPOS)("%s declara grupo-a y grupo-b entre los módulos por tipo", (tipo) => {
    expect(IDS.filter((id) => componenteDeModulo(tipo, id) !== undefined)).toEqual(
      expect.arrayContaining(["grupo-a", "grupo-b"])
    );
  });

  it("CONVENCIONAL sigue resolviendo su propio grupo-b", () => {
    expect(componenteDeModulo("CONVENCIONAL", "grupo-b")).toBe(GrupoBModulo);
  });
});

describe("componenteDeModulo — PERIAPICAL grupo-c (periapical-captura PR4)", () => {
  const TIPOS = ["PERIAPICAL", "PERIAPICAL_PORTATIL"] as const;
  const IDS = ["grupo-a", "grupo-b", "grupo-c", "grupo-d", "grupo-e", "pre-informe"];

  it.each(TIPOS)("%s resuelve grupo-c a PeriGrupoCModulo y no al de CONVENCIONAL", (tipo) => {
    expect(componenteDeModulo(tipo, "grupo-c")).toBe(PeriGrupoCModulo);
    expect(componenteDeModulo(tipo, "grupo-c")).not.toBe(GrupoCModulo);
  });

  it.each(TIPOS)("%s declara exactamente grupo-a, grupo-b, grupo-c y pre-informe", (tipo) => {
    expect(IDS.filter((id) => componenteDeModulo(tipo, id) !== undefined)).toEqual([
      "grupo-a",
      "grupo-b",
      "grupo-c",
      "pre-informe",
    ]);
  });

  it.each(TIPOS)("%s no resuelve grupo-d ni grupo-e", (tipo) => {
    expect(componenteDeModulo(tipo, "grupo-d")).toBeUndefined();
    expect(componenteDeModulo(tipo, "grupo-e")).toBeUndefined();
  });

  it("CONVENCIONAL sigue resolviendo su propio grupo-c", () => {
    expect(componenteDeModulo("CONVENCIONAL", "grupo-c")).toBe(GrupoCModulo);
  });
});
