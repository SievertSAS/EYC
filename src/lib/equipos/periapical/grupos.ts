import type { GrupoPruebaDefinition, PruebaEnGrupo } from "../grupo-types";
import { CATALOGO_SECCIONES_PERI } from "./informe-secciones";

// ============================================================
//  Grupos de pruebas — Periapical (TECDOC-1958 cap. 3.A)
//
//  3 grupos (A–C). La composición sale del campo `grupo` del catálogo
//  (informe-secciones.ts): A = 3.A.1–2, B = 3.A.4–8, C = 3.A.3 y 3.A.9.
//  Los schemas de medición, fórmulas y criterios los aporta cada evaluador.
// ============================================================

const EMPTY_TEXTOS = { objetivo: "", instrumentacion: "", metodologia: "", criterio: "" };

const NOMBRES_GRUPO: Record<string, string> = {
  a: "Levantamiento Radiométrico e Inspección Visual",
  b: "RaySafe: Tiempo, kVp, CHR, Kerma y Rendimiento",
  c: "Colimación y Procesamiento de Películas",
};

const DESCRIPCIONES: Record<string, string> = {
  "3.A.1": "Levantamiento radiométrico: dosis anual estimada por punto frente a su tipo de área",
  "3.A.2": "Inspección visual del equipo, condiciones de operación y elementos de protección",
  "3.A.3": "Distancia foco-piel y diámetro del campo en el extremo del cilindro localizador",
  "3.A.4": "Tiempo configurado vs. medido por el analizador RaySafe",
  "3.A.5": "kVp configurado vs. medido por el analizador RaySafe",
  "3.A.6": "Capa hemirreductora medida frente al mínimo según el kVp",
  "3.A.7": "Kerma en aire incidente frente al valor base del equipo",
  "3.A.8": "Rendimiento a 1 m, repetibilidad y linealidad del tubo",
  "3.A.9": "Verificación del sistema de procesamiento de películas (no aplica en digital)",
};

function pruebasDelGrupo(letra: string): PruebaEnGrupo[] {
  return CATALOGO_SECCIONES_PERI.filter((s) => s.grupo.toLowerCase() === letra)
    .sort((a, b) => a.orden - b.orden)
    .map((s, i) => ({
      codigo: s.codigo,
      numero_tecdoc: s.codigo,
      nombre: s.nombre,
      descripcion: DESCRIPCIONES[s.codigo] ?? "",
      orden_en_grupo: i + 1,
      orden_global: s.orden,
      formulas: [],
      criterios_aceptacion: [],
      textos_informe: EMPTY_TEXTOS,
      slots_imagen: [],
    }));
}

function grupo(codigo: string, orden: number): GrupoPruebaDefinition {
  return {
    codigo,
    nombre: NOMBRES_GRUPO[codigo],
    orden,
    schema_mediciones: { columnas: [] },
    slots_imagen: [],
    pruebas: pruebasDelGrupo(codigo),
  };
}

export const GRUPOS_PERIAPICAL: GrupoPruebaDefinition[] = [
  grupo("a", 1),
  grupo("b", 2),
  grupo("c", 3),
];
