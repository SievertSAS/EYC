import { describe, expect, it } from "vitest";
import {
  MOTIVOS_NO_EJECUTADA,
  MOTIVO_NO_EJECUTADA_PREDETERMINADO,
  motivoNoEjecutadaDe,
  textosNoEjecutada,
} from "./no-ejecutada";

// #267: el motivo de una prueba "No se pudo ejecutar" decide la leyenda del
// Concepto y la acción correctiva predeterminada (CONVENCIONAL y PERIAPICAL).
describe("motivos de prueba no ejecutada", () => {
  it("define los cinco motivos en orden, con etiqueta", () => {
    expect(MOTIVOS_NO_EJECUTADA.map((m) => m.id)).toEqual([
      "falla_componente",
      "equipo_no_disponible",
      "falta_accesorios",
      "condiciones_instalacion",
      "otro",
    ]);
    for (const m of MOTIVOS_NO_EJECUTADA) expect(m.etiqueta.trim()).not.toBe("");
  });

  it.each([
    [
      "falla_componente",
      "La prueba aplica al equipo evaluado, pero no pudo ejecutarse durante la visita debido a la falla de un componente del equipo. Se documenta como pendiente de repetición una vez subsanada la falla.",
      "Corregir la falla del componente que impidió la ejecución de la prueba y reprogramar su realización en una visita posterior.",
    ],
    [
      "equipo_no_disponible",
      "La prueba aplica al equipo evaluado, pero no pudo ejecutarse porque el equipo no estuvo disponible durante la visita. Se documenta como pendiente de realización.",
      "Coordinar con el servicio un espacio con el equipo disponible para realizar la prueba.",
    ],
    [
      "falta_accesorios",
      "La prueba aplica al equipo evaluado, pero no pudo ejecutarse por no contar con los accesorios o insumos requeridos (p. ej., chasis, cassettes o estación de lectura). Se documenta como pendiente de realización.",
      "Disponer de los accesorios o insumos requeridos y reprogramar la realización de la prueba.",
    ],
    [
      "condiciones_instalacion",
      "La prueba aplica al equipo evaluado, pero no pudo ejecutarse por las condiciones de la instalación (acceso, espacio o suministro eléctrico). Se documenta como pendiente de realización.",
      "Adecuar las condiciones de la instalación y reprogramar la realización de la prueba.",
    ],
  ] as const)("%s → leyenda y acción", (motivo, leyenda, accion) => {
    expect(textosNoEjecutada({ motivo_no_ejecutada: motivo })).toEqual({ leyenda, accion });
  });

  it("'otro' arma la leyenda con el detalle escrito por el ingeniero", () => {
    expect(
      textosNoEjecutada({
        motivo_no_ejecutada: "otro",
        motivo_no_ejecutada_detalle: "  el servicio suspendió la atención por una emergencia.  ",
      })
    ).toEqual({
      leyenda:
        "La prueba aplica al equipo evaluado, pero no pudo ejecutarse durante la visita: el servicio suspendió la atención por una emergencia. Se documenta como pendiente de realización.",
      accion: "Reprogramar la realización de la prueba una vez resuelta la causa.",
    });
  });

  it("'otro' sin detalle no deja una leyenda trunca", () => {
    expect(
      textosNoEjecutada({ motivo_no_ejecutada: "otro", motivo_no_ejecutada_detalle: " " })
    ).toEqual({
      leyenda:
        "La prueba aplica al equipo evaluado, pero no pudo ejecutarse durante la visita. Se documenta como pendiente de realización.",
      accion: "Reprogramar la realización de la prueba una vez resuelta la causa.",
    });
  });

  it("sin motivo (filas previas a #267) se trata como falla de un componente", () => {
    expect(MOTIVO_NO_EJECUTADA_PREDETERMINADO).toBe("falla_componente");
    expect(motivoNoEjecutadaDe({})).toBe("falla_componente");
    expect(motivoNoEjecutadaDe({ motivo_no_ejecutada: null })).toBe("falla_componente");
    expect(motivoNoEjecutadaDe({ motivo_no_ejecutada: "otro" })).toBe("otro");
  });
});
