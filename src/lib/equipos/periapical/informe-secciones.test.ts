import { describe, it, expect } from "vitest";
import { CATALOGO_SECCIONES_PERI, SUBSECCIONES_PRUEBA } from "./informe-secciones";

const CODIGOS = ["3.A.1", "3.A.2", "3.A.3", "3.A.4", "3.A.5", "3.A.6", "3.A.7", "3.A.8", "3.A.9"];

/** Títulos de CE_NIT A48-A56 (sin el prefijo numérico). */
const NOMBRES = [
  "Evaluación de las Condiciones Ambientales o Estudio Ambiental o Levantamiento Radiométrico",
  "Inspección visual, descripción de blindajes y de la instalación",
  "Sistema de colimación del haz y distancia mínima foco-piel",
  "Exactitud y repetibilidad del tiempo de exposición",
  "Exactitud y repetibilidad de la tensión del tubo de rayos X",
  "Capa hemirreductora (CHR)",
  "Kerma en aire incidente",
  "Valor del rendimiento del tubo de rayos X, repetibilidad y linealidad",
  "Sistema de procesamiento de películas",
];

const PROHIBIDAS = /\b(dañad[oa]s?|malo|mala|descalibrad[oa]s?|defectuos[oa]s?|fallas?)\b/i;

function textosDe(s: (typeof CATALOGO_SECCIONES_PERI)[number]): string[] {
  const c = s.comoSeEvalua;
  return [
    s.nombre,
    s.objetivo,
    s.instrumentacion,
    s.metodologia,
    s.metodologiaNoAplica,
    s.criterio,
    s.analisis ?? "",
    s.descripcionInstalacion ?? "",
    s.accionesConforme ?? "",
    s.accionesNoConforme ?? "",
    c?.datos ?? "",
    c?.calculo ?? "",
    c?.criterio ?? "",
  ];
}

describe("CATALOGO_SECCIONES_PERI", () => {
  it("tiene exactamente 3.A.1 a 3.A.9, en orden, con los títulos de CE_NIT", () => {
    expect(CATALOGO_SECCIONES_PERI.map((s) => s.codigo)).toEqual(CODIGOS);
    expect(CATALOGO_SECCIONES_PERI.map((s) => s.nombre)).toEqual(NOMBRES);
    expect(CATALOGO_SECCIONES_PERI.map((s) => s.orden)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("reparte las pruebas en los grupos A (3.A.1-2), B (3.A.4-8) y C (3.A.3, 3.A.9)", () => {
    const grupo = Object.fromEntries(CATALOGO_SECCIONES_PERI.map((s) => [s.codigo, s.grupo]));
    expect(grupo).toEqual({
      "3.A.1": "A",
      "3.A.2": "A",
      "3.A.3": "C",
      "3.A.4": "B",
      "3.A.5": "B",
      "3.A.6": "B",
      "3.A.7": "B",
      "3.A.8": "B",
      "3.A.9": "C",
    });
  });

  it("define las nueve subsecciones en el orden del Manual de redacción", () => {
    expect(SUBSECCIONES_PRUEBA).toEqual([
      "Objetivo",
      "Instrumentación",
      "Metodología",
      "Resultados",
      "Análisis",
      "Criterio de aceptación",
      "Evidencia gráfica",
      "Concepto",
      "Acciones correctivas",
    ]);
  });

  it.each(CODIGOS)("%s trae los textos de las subsecciones que son plantilla", (codigo) => {
    const s = CATALOGO_SECCIONES_PERI.find((x) => x.codigo === codigo)!;
    for (const t of [
      s.objetivo,
      s.instrumentacion,
      s.metodologia,
      s.metodologiaNoAplica,
      s.criterio,
      s.accionesConforme,
      s.accionesNoConforme,
      s.comoSeEvalua?.datos,
      s.comoSeEvalua?.calculo,
      s.comoSeEvalua?.criterio,
    ]) {
      expect(t?.trim(), codigo).toBeTruthy();
    }
  });

  it("la metodología va en pasado y el motivo de No aplica empieza por NO APLICA", () => {
    for (const s of CATALOGO_SECCIONES_PERI) {
      expect(s.metodologia, s.codigo).toMatch(
        /\b(se|fue|fueron) \p{L}+(ó|aron|ieron|ado|ido)(?!\p{L})/iu
      );
      expect(s.metodologiaNoAplica, s.codigo).toMatch(/^NO APLICA, toda vez que /);
    }
  });

  it("3.A.9 trae un motivo de No aplica propio, centrado en la película", () => {
    const s = CATALOGO_SECCIONES_PERI.find((x) => x.codigo === "3.A.9")!;
    expect(s.metodologiaNoAplica.length).toBeGreaterThan(30);
    expect(s.metodologiaNoAplica).toMatch(/pel[ií]cula/i);
  });

  it("solo la 3.A.2 tiene análisis fijo y descripción de la instalación", () => {
    for (const s of CATALOGO_SECCIONES_PERI) {
      const es32 = s.codigo === "3.A.2";
      expect(Boolean(s.analisis), s.codigo).toBe(es32);
      expect(Boolean(s.descripcionInstalacion), s.codigo).toBe(es32);
    }
  });

  it("los criterios de aceptación son numéricos y siguen los supuestos", () => {
    const c = Object.fromEntries(CATALOGO_SECCIONES_PERI.map((s) => [s.codigo, s.criterio]));
    expect(c["3.A.1"]).toMatch(/5,0 mSv\/año/);
    expect(c["3.A.1"]).toMatch(/0,5 mSv\/año/);
    expect(c["3.A.3"]).toMatch(/≥ 20 cm/);
    expect(c["3.A.3"]).toMatch(/≤ 6 cm/);
    expect(c["3.A.4"]).toMatch(/≤ 10 %/);
    expect(c["3.A.4"]).toMatch(/≤ 5 %/);
    expect(c["3.A.5"]).toMatch(/≤ 10 %/);
    expect(c["3.A.5"]).toMatch(/≤ 5 %/);
    expect(c["3.A.6"]).toMatch(/1,5 mmAl/);
    expect(c["3.A.6"]).toMatch(/2,1 mmAl/);
    expect(c["3.A.7"]).toMatch(/± 20 %/);
    expect(c["3.A.8"]).toMatch(/≥ 25 µGy\/mAs/);
    expect(c["3.A.8"]).toMatch(/≤ 10 %/);
    expect(c["3.A.9"]).toMatch(/no se observa/i);
  });

  it("no usa palabras prohibidas del Manual de redacción ni la redacción de radiografía general", () => {
    for (const s of CATALOGO_SECCIONES_PERI) {
      for (const t of textosDe(s)) {
        expect(t, s.codigo).not.toMatch(PROHIBIDAS);
        expect(t, s.codigo).not.toMatch(/radiograf[ií]a general|radiolog[ií]a general/i);
      }
    }
  });

  it("no deja marcadores de relleno de la plantilla (XXXX, #DIV/0!)", () => {
    for (const s of CATALOGO_SECCIONES_PERI) {
      for (const t of textosDe(s)) expect(t, s.codigo).not.toMatch(/XXX|#DIV|\{\w+\}/);
    }
  });
});
