// ============================================================
//  Manual de pruebas — Periapical (TECDOC-1958 cap. 3.A)
//  Versión lean: se deriva del catálogo (CE_NIT) para no duplicar ni inventar
//  textos. Objetivo, instrumentación, metodología (en pasos) y criterio salen
//  tal cual del catálogo; tips y alertas quedan vacíos hasta que el físico
//  los aporte.
// ============================================================

import type { ManualPrueba } from "../catalogo-types";
import { CATALOGO_SECCIONES_PERI } from "./informe-secciones";

/** Parte la metodología en oraciones (un paso por oración). */
function pasosDe(metodologia: string): string[] {
  return metodologia
    .split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑ])/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export const MANUAL_PERIAPICAL: ManualPrueba[] = CATALOGO_SECCIONES_PERI.map((s) => ({
  codigo: s.codigo,
  nombre: s.nombre,
  grupo: s.grupo,
  objetivo: s.objetivo,
  instrumentacion: [s.instrumentacion],
  pasos: pasosDe(s.metodologia),
  criterios: [{ descripcion: "Criterio de aceptación", limite: s.criterio }],
  tips: [],
  alertas: [],
}));

export function getManualPruebaPeri(codigo: string): ManualPrueba | undefined {
  return MANUAL_PERIAPICAL.find((m) => m.codigo === codigo);
}

export function getManualGrupoPeri(grupo: string): ManualPrueba[] {
  return MANUAL_PERIAPICAL.filter((m) => m.grupo === grupo);
}
