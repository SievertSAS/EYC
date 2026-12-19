import { describe, expect, it } from "vitest";
import type { EstadoVisita } from "@/lib/db/types";
import { puedeEditarPruebas } from "./permiso-captura";

const visita = (tecnico_id: string | undefined, estado_visita: EstadoVisita) => ({
  tecnico_id,
  estado_visita,
});

describe("puedeEditarPruebas", () => {
  it("permite al técnico asignado con la visita en progreso", () => {
    expect(puedeEditarPruebas({ visita: visita("u1", "en_progreso"), usuarioId: "u1" })).toBe(true);
  });

  it("niega a otro usuario aunque la visita esté en progreso", () => {
    expect(puedeEditarPruebas({ visita: visita("u1", "en_progreso"), usuarioId: "u2" })).toBe(
      false
    );
  });

  it.each<EstadoVisita>(["asignada", "en_revision", "aprobada", "enviada"])(
    "niega al técnico asignado con la visita en estado %s",
    (estado) => {
      expect(puedeEditarPruebas({ visita: visita("u1", estado), usuarioId: "u1" })).toBe(false);
    }
  );

  it("niega si falta la visita, el usuario o el técnico asignado", () => {
    expect(puedeEditarPruebas({ visita: undefined, usuarioId: "u1" })).toBe(false);
    expect(puedeEditarPruebas({ visita: null, usuarioId: "u1" })).toBe(false);
    expect(puedeEditarPruebas({ visita: visita("u1", "en_progreso"), usuarioId: undefined })).toBe(
      false
    );
    expect(puedeEditarPruebas({ visita: visita(undefined, "en_progreso"), usuarioId: "u1" })).toBe(
      false
    );
  });
});
