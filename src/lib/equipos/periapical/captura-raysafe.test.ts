import { describe, expect, it } from "vitest";
import type { RaysafeRow } from "@/lib/equipos/pruebas/raysafe/parser";
import type { PeriRaysafeMedicion, PeriRaysafeSetup } from "./db/types";
import { filasImportadas, siguienteToma, tecnicaLineaBase } from "./captura-raysafe";

const fila = (toma_numero: number, extra: Partial<PeriRaysafeMedicion> = {}) =>
  ({ visita_id: "v1", tipo_medicion: "principal", toma_numero, ...extra }) as PeriRaysafeMedicion;

const rs = (numero: number, extra: Partial<RaysafeRow> = {}): RaysafeRow => ({
  numero,
  kv: null,
  dosis_mgy: null,
  tiempo_s: null,
  chr_mmal: null,
  rendimiento_mgy_min: null,
  ...extra,
});

describe("siguienteToma", () => {
  it("sin filas arranca en 1", () => {
    expect(siguienteToma([])).toBe(1);
  });

  it("es max + 1 sobre todas las filas de la visita, sin importar el bloque", () => {
    const filas = [
      fila(1, { grupo_numero: 1 }),
      fila(2, { grupo_numero: 1 }),
      fila(3, { grupo_numero: 1 }),
    ];
    expect(siguienteToma(filas)).toBe(4);
  });

  it("no depende del orden de las filas", () => {
    expect(siguienteToma([fila(7), fila(2), fila(5)])).toBe(8);
  });

  it("cuenta las filas soft-deleted (siguen ocupando el índice único)", () => {
    const filas = [fila(1), fila(8), fila(9, { deleted_at: "2026-01-01T00:00:00.000Z" })];
    expect(siguienteToma(filas)).toBe(10);
  });
});

describe("filasImportadas", () => {
  it("numera base+1…base+n con tipo principal y el bloque elegido", () => {
    const filas = filasImportadas([rs(1), rs(2), rs(3)], 5, 2);
    expect(filas.map((f) => f.toma_numero)).toEqual([6, 7, 8]);
    expect(filas.every((f) => f.tipo_medicion === "principal")).toBe(true);
    expect(filas.every((f) => f.grupo_numero === 2)).toBe(true);
  });

  it("mapea kv, dosis, tiempo y CHR a las columnas medidas", () => {
    const [f] = filasImportadas(
      [rs(1, { kv: 80.5, dosis_mgy: 1.25, tiempo_s: 0.2, chr_mmal: 2.4 })],
      0,
      3
    );
    expect(f).toMatchObject({
      kv_medido: 80.5,
      dosis_medida_mgy: 1.25,
      tiempo_medido_s: 0.2,
      chr_medido_mmal: 2.4,
    });
  });

  it("un valor ausente en el archivo queda undefined, no null", () => {
    const [f] = filasImportadas([rs(1, { kv: 70 })], 0, 1);
    expect(f.kv_medido).toBe(70);
    expect(f.dosis_medida_mgy).toBeUndefined();
    expect(f.tiempo_medido_s).toBeUndefined();
    expect(f.chr_medido_mmal).toBeUndefined();
  });

  it("copia la técnica nominal del bloque a cada fila importada", () => {
    const filas = filasImportadas([rs(1), rs(2)], 0, 3, {
      kv_nominal: 70,
      ma_nominal: 8,
      tiempo_nominal_s: 0.5,
      mas_nominal: 4,
    });
    for (const f of filas) {
      expect(f).toMatchObject({
        kv_nominal: 70,
        ma_nominal: 8,
        tiempo_nominal_s: 0.5,
        mas_nominal: 4,
      });
    }
  });

  it("sin filas importadas devuelve una lista vacía", () => {
    expect(filasImportadas([], 4, 1)).toEqual([]);
  });
});

describe("tecnicaLineaBase", () => {
  const setup = { visita_id: "v1", distancia_foco_sensor_cm: 20 } as PeriRaysafeSetup;
  const clinico = (n: number, extra: Partial<PeriRaysafeMedicion> = {}) =>
    fila(n, { grupo_numero: 3, kv_nominal: 70, ma_nominal: 8, tiempo_nominal_s: 0.5, ...extra });

  it("kv clínico, mAs medio y distancia del setup, con mA y tiempo cuando todas coinciden", () => {
    const t = tecnicaLineaBase({
      raysafeMediciones: [clinico(7), clinico(8), clinico(9)],
      raysafeSetup: setup,
    });
    expect(t).toEqual({
      tecnica_kv: 70,
      tecnica_mas: 4,
      tecnica_ma: 8,
      tecnica_tiempo_s: 0.5,
      distancia_foco_sensor_cm: 20,
    });
  });

  it("omite mA y tiempo cuando los disparos del bloque 3 no coinciden", () => {
    const t = tecnicaLineaBase({
      raysafeMediciones: [clinico(7), clinico(8, { ma_nominal: 10, tiempo_nominal_s: 0.4 })],
      raysafeSetup: setup,
    });
    expect(t.tecnica_ma).toBeUndefined();
    expect(t.tecnica_tiempo_s).toBeUndefined();
    expect(t.tecnica_kv).toBe(70);
    // mAs medio: (8 × 0.5 + 10 × 0.4) / 2 = 4
    expect(t.tecnica_mas).toBe(4);
  });

  it("usa mas_nominal cuando está y solo los disparos al kVp clínico del bloque 3", () => {
    const t = tecnicaLineaBase({
      raysafeMediciones: [
        clinico(7, { mas_nominal: 5 }),
        clinico(8, { mas_nominal: 5 }),
        // otra serie de kVp en el bloque 3: se ignora
        clinico(9, { kv_nominal: 90, mas_nominal: 99 }),
        // otro bloque: se ignora
        fila(1, { grupo_numero: 1, kv_nominal: 60, mas_nominal: 1 }),
      ],
      raysafeSetup: setup,
    });
    expect(t.tecnica_kv).toBe(70);
    expect(t.tecnica_mas).toBe(5);
  });

  it("ignora disparos que no son principales", () => {
    const t = tecnicaLineaBase({
      raysafeMediciones: [clinico(7, { tipo_medicion: "kerma", kv_nominal: 100 }), clinico(8)],
      raysafeSetup: setup,
    });
    expect(t.tecnica_kv).toBe(70);
  });

  it("sin disparos en el bloque 3 solo informa la distancia", () => {
    const t = tecnicaLineaBase({
      raysafeMediciones: [fila(1, { grupo_numero: 1, kv_nominal: 60 })],
      raysafeSetup: setup,
    });
    expect(t).toEqual({ distancia_foco_sensor_cm: 20 });
  });
});
