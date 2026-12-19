import { describe, expect, it } from "vitest";
import type { EstadoVisita, RolUsuario } from "@/lib/db/types";
import { coordinadorPuedeHabilitar, permisoPruebas } from "./permiso-captura";

const ESTADOS: EstadoVisita[] = ["asignada", "en_progreso", "en_revision", "aprobada", "enviada"];
const visita = (estado_visita: EstadoVisita, tecnico_id: string | undefined = "u1") => ({
  tecnico_id,
  estado_visita,
});

describe("permisoPruebas — técnico asignado", () => {
  it.each(ESTADOS)("estado %s: siembra y edita solo en en_progreso", (estado) => {
    const esperado = estado === "en_progreso";
    expect(permisoPruebas({ visita: visita(estado), usuarioId: "u1", cargo: "tecnico" })).toEqual({
      puedeSembrar: esperado,
      puedeEditar: esperado,
    });
  });
});

describe("permisoPruebas — otro técnico y programador", () => {
  it.each<RolUsuario>(["tecnico", "programador"])("%s no asignado: solo lectura", (cargo) => {
    for (const estado of ESTADOS) {
      expect(
        permisoPruebas({
          visita: visita(estado),
          usuarioId: "u2",
          cargo,
          desbloqueadoCoordinador: true, // el desbloqueo no le sirve a quien no es coordinador
        })
      ).toEqual({ puedeSembrar: false, puedeEditar: false });
    }
  });
});

describe("permisoPruebas — coordinador", () => {
  it.each(ESTADOS)("estado %s sin desbloquear: solo lectura y no siembra", (estado) => {
    expect(
      permisoPruebas({ visita: visita(estado), usuarioId: "u9", cargo: "coordinador" })
    ).toEqual({ puedeSembrar: false, puedeEditar: false });
  });

  it.each(ESTADOS)(
    "estado %s desbloqueado: edita solo en en_progreso/en_revision, nunca siembra",
    (estado) => {
      const edita = estado === "en_progreso" || estado === "en_revision";
      expect(
        permisoPruebas({
          visita: visita(estado),
          usuarioId: "u9",
          cargo: "coordinador",
          desbloqueadoCoordinador: true,
        })
      ).toEqual({ puedeSembrar: false, puedeEditar: edita });
      expect(coordinadorPuedeHabilitar(estado)).toBe(edita);
    }
  );

  it("si además es el técnico asignado, siembra como técnico", () => {
    expect(
      permisoPruebas({ visita: visita("en_progreso"), usuarioId: "u1", cargo: "coordinador" })
    ).toEqual({ puedeSembrar: true, puedeEditar: true });
  });
});

describe("permisoPruebas — datos faltantes", () => {
  it("sin visita, usuario o técnico asignado: nada", () => {
    const nada = { puedeSembrar: false, puedeEditar: false };
    expect(permisoPruebas({ visita: undefined, usuarioId: "u1" })).toEqual(nada);
    expect(permisoPruebas({ visita: null, usuarioId: "u1" })).toEqual(nada);
    expect(permisoPruebas({ visita: visita("en_progreso"), usuarioId: undefined })).toEqual(nada);
    expect(
      permisoPruebas({
        visita: { tecnico_id: undefined, estado_visita: "en_progreso" },
        usuarioId: "u1",
      })
    ).toEqual(nada);
  });
});
