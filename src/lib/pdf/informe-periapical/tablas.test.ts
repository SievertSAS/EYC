import { describe, expect, it } from "vitest";
import type { Equipo, Tubo, VisitaEjecucion } from "@/lib/db/types";
import { datosVacios } from "@/test/datos-periapical";
import type { DatosPeriapical } from "../datos-periapical";
import {
  cargaTrabajoLevantamiento,
  condicionesAmbientales,
  equipoColimador,
  equipoGenerador,
  equipoTubo,
  tabla1,
  tabla2,
  tabla3,
  tabla4,
  tabla5,
  tabla6,
  tabla7,
  tabla8,
  tabla9,
  tabla10,
  tabla11,
  tabla12,
  tabla13,
  tabla14,
  tabla15,
  tabla16,
  tabla17,
  notaKerma,
  tecnicaProcesamiento,
  tecnicaColimacion,
  tecnicaLevantamiento,
} from "./tablas";

describe("bloque de identificación del equipo (A98-A142)", () => {
  it("generador: campos del equipo, 'No reporta' y energía 'No aplica' si falta", () => {
    const eq = {
      gen_marca: "MARCA-SINT",
      gen_fase: "alta_frecuencia",
      gen_fecha_fabricacion: "03/2019",
    } as Equipo;
    const filas = equipoGenerador(datosVacios({ equipo: eq }));
    expect(filas).toContainEqual(["Marca", "MARCA-SINT"]);
    expect(filas).toContainEqual(["Modelo", "No reporta"]);
    expect(filas).toContainEqual(["Fase del generador", "alta frecuencia"]);
    expect(filas).toContainEqual(["Fecha de fabricación", "03/2019"]);
    expect(filas).toContainEqual(["Energía fotones / electrones (MeV)", "No aplica"]);
  });

  it("tubo: foco grueso faltante es 'No aplica' en portátil y 'No reporta' en fijo", () => {
    const tubo = { id: "t1", equipo_id: "e", marca: "TUBO-SINT", kv_max: 70 } as Tubo;
    const fijo = equipoTubo(tubo, datosVacios({ equipo: {} as Equipo }));
    expect(fijo).toContainEqual(["kV máx", "70"]);
    expect(fijo).toContainEqual(["Foco grueso (mm)", "No reporta"]);
    const port = equipoTubo(
      tubo,
      datosVacios({ equipo: { tipo_instalacion: "portatil" } as Equipo })
    );
    expect(port).toContainEqual(["Foco grueso (mm)", "No aplica"]);
  });

  it("colimador/adquisición y condiciones ambientales sin datos no imprimen undefined", () => {
    const col = equipoColimador(
      datosVacios({ equipo: { sistema_adquisicion: "Digital" } as Equipo })
    );
    expect(col).toContainEqual(["Sistema de Adquisición de Imágenes", "Digital"]);
    expect(col).toContainEqual(["Filtración Inherente (mm Al)", "No reporta"]);
    const amb = condicionesAmbientales(
      datosVacios({ visita: { temperatura_c: 21.5 } as VisitaEjecucion })
    );
    expect(amb).toEqual([
      ["Temperatura (°C)", "21,5"],
      ["Presión (hPa)", "No reporta"],
    ]);
    expect(JSON.stringify([col, amb])).not.toMatch(/undefined|NaN/);
  });
});

describe("Tablas 1-2 (levantamiento radiométrico 3.A.1)", () => {
  const mediciones = [
    {
      visita_id: "v1",
      punto_numero: 2,
      ubicacion_descripcion: "Control",
      tasa_dosis_usv_h: 3,
      tasa_dosis_msv_h: 0.003,
      factor_ocupacion_t: 1,
      tipo_area: "controlada",
      dosis_anual_msv: 0.123456789,
      concepto: "No_conforme",
    },
    { visita_id: "v1", punto_numero: 1, ubicacion_descripcion: "Puerta" },
  ] as DatosPeriapical["tablas"]["mediciones"];

  it("Tabla 1 ordena por punto y deja '—' donde falta la lectura", () => {
    const t = tabla1(datosVacios({ tablas: { ...datosVacios().tablas, mediciones } }));
    expect(t.head).toEqual(["No.", "Punto de medición", "Lectura (mSv/h)"]);
    expect(t.body).toEqual([
      ["1", "Puerta", "—"],
      ["2", "Control", "0,003"],
    ]);
  });

  it("Tabla 2: T, dosis anual (6 decimales), tipo de área y concepto", () => {
    const t = tabla2(datosVacios({ tablas: { ...datosVacios().tablas, mediciones } }));
    expect(t.head).toEqual([
      "No.",
      "Punto de medición",
      "Factor de ocupación T",
      "Dosis anual (mSv/año)",
      "Tipo de área",
      "Concepto",
    ]);
    expect(t.body[0]).toEqual(["1", "Puerta", "—", "—", "—", "—"]);
    expect(t.body[1]).toEqual(["2", "Control", "1", "0,123457", "Controlada", "No conforme"]);
  });

  it("sin puntos las tablas quedan vacías (el renderer imprime el aviso)", () => {
    expect(tabla1(datosVacios()).body).toEqual([]);
    expect(tabla2(datosVacios()).body).toEqual([]);
  });

  it("técnica y carga de trabajo: usan el setup, la visita y los valores por defecto de CONFIG_PERI", () => {
    const d = datosVacios({
      visita: { radiografias_por_semana: 80, mas_maximo_usado: 10 } as VisitaEjecucion,
      tablas: {
        ...datosVacios().tablas,
        levantamientoSetup: {
          visita_id: "v1",
          tecnica_kv: 70,
          tecnica_ma: 7,
          tecnica_tiempo_s: 0.5,
          fondo_natural_usv_h: 0.1,
          w_estimada: 13.3333,
          factor_uso_u: 1,
        },
      },
    });
    expect(tecnicaLevantamiento(d)).toBe(
      "Técnica utilizada: Tensión (kV): 70    Corriente (mA): 7    Tiempo (s): 0,5"
    );
    const carga = cargaTrabajoLevantamiento(d);
    expect(carga).toContainEqual(["Fondo natural de radiación ionizante (µSv/h)", "0,1"]);
    expect(carga).toContainEqual(["Radiografías por semana (NR)", "80"]);
    expect(carga).toContainEqual(["Exposición máxima clínica (mAs)", "10"]);
    expect(carga).toContainEqual(["Carga de trabajo estándar (mA·min/semana)", "4"]);
    expect(carga).toContainEqual(["Semanas laborales", "50"]);
    expect(carga).toContainEqual(["Corriente utilizada en la prueba I (mA)", "7"]);
    expect(JSON.stringify(carga)).not.toMatch(/undefined|NaN/);
  });
});

describe("Tablas 3-6 (inspección, condiciones, protección y colimación)", () => {
  const base = datosVacios().tablas;

  it("Tabla 3 lista los ítems del catálogo con su concepto y 'Ninguna.' por defecto", () => {
    const t = tabla3(
      datosVacios({
        tablas: {
          ...base,
          inspeccion: [
            { visita_id: "v1", seccion: "equipo", item_numero: 1, concepto: "Conforme" },
            {
              visita_id: "v1",
              seccion: "equipo",
              item_numero: 3,
              concepto: "No_conforme",
              observacion: "Fuga leve",
            },
            {
              visita_id: "v1",
              seccion: "condiciones_operacion",
              item_numero: 1,
              concepto: "No_aplica",
            },
          ],
        },
      })
    );
    expect(t.head).toEqual(["No.", "Descripción", "Concepto", "Observaciones"]);
    expect(t.body).toHaveLength(6);
    expect(t.body[0][0]).toBe("1");
    expect(t.body[0].slice(2)).toEqual(["Conforme", "Ninguna."]);
    expect(t.body[1].slice(2)).toEqual(["—", "—"]);
    expect(t.body[2].slice(2)).toEqual(["No conforme", "Fuga leve"]);
  });

  it("Tabla 4 usa los ítems de condiciones de operación (12)", () => {
    const t = tabla4(
      datosVacios({
        tablas: {
          ...base,
          inspeccion: [
            {
              visita_id: "v1",
              seccion: "condiciones_operacion",
              item_numero: 4,
              concepto: "No_aplica",
            },
          ],
        },
      })
    );
    expect(t.body).toHaveLength(12);
    expect(t.body[3].slice(2)).toEqual(["No aplica", "Ninguna."]);
  });

  it("Tabla 5: elementos de protección con cantidad, concepto y observaciones", () => {
    const t = tabla5(
      datosVacios({
        tablas: {
          ...base,
          elementos: [
            { visita_id: "v1", descripcion: "Delantal plomado", cantidad: 2, concepto: "Conforme" },
            { visita_id: "v1", descripcion: "Protector de tiroides" },
          ],
        },
      })
    );
    expect(t.head).toEqual(["No.", "Descripción", "Cantidad", "Concepto", "Observaciones"]);
    expect(t.body).toEqual([
      ["1", "Delantal plomado", "2", "Conforme", "Ninguna."],
      ["2", "Protector de tiroides", "—", "—", "Ninguna."],
    ]);
    expect(tabla5(datosVacios()).body).toEqual([]);
  });

  it("Tabla 6: siempre las cuatro filas; '—' donde falta el valor", () => {
    const t = tabla6(
      datosVacios({
        tablas: {
          ...base,
          colimacion: {
            visita_id: "v1",
            distancia_foco_piel_min_cm: 20,
            diametro_campo_medido_cm: 5.5,
          },
        },
      })
    );
    expect(t.head).toEqual(["Parámetro", "Valor medido"]);
    expect(t.body).toEqual([
      ["Distancia mínima foco-piel (cm)", "20"],
      ["Diámetro nominal interior (cm)", "—"],
      ["Diámetro nominal exterior (cm)", "—"],
      ["Diámetro medido en la imagen (cm)", "5,5"],
    ]);
    expect(tabla6(datosVacios()).body.every((f) => f[1] === "—")).toBe(true);
  });

  it("técnica de colimación sin datos imprime guiones", () => {
    expect(tecnicaColimacion(datosVacios())).toBe(
      "Técnica utilizada: Tensión (kV): —    Corriente (mA): —    Tiempo (s): —"
    );
  });
});

// ─── Tablas 7-17 (RaySafe, kerma, rendimiento, procesamiento) ───

type Disparo = DatosPeriapical["tablas"]["raysafeMediciones"][number];

let toma = 0;
function disparo(o: Partial<Disparo>): Disparo {
  toma += 1;
  return { visita_id: "v1", tipo_medicion: "principal", toma_numero: toma, ...o } as Disparo;
}

function conDisparos(ds: Disparo[], over: Partial<DatosPeriapical["tablas"]> = {}) {
  return datosVacios({
    tablas: { ...datosVacios().tablas, raysafeMediciones: ds, ...over },
  });
}

describe("Tablas 7-8 (tiempo) y 9-10 (kV)", () => {
  const ds = [
    disparo({
      grupo_numero: 1,
      kv_nominal: 60,
      tiempo_nominal_s: 0.2,
      tiempo_medido_s: 0.21,
      kv_medido: 61,
    }),
    disparo({
      grupo_numero: 1,
      kv_nominal: 60,
      tiempo_nominal_s: 0.2,
      tiempo_medido_s: 0.19,
      kv_medido: 59,
    }),
    disparo({
      grupo_numero: 2,
      kv_nominal: 70,
      tiempo_nominal_s: 0.4,
      tiempo_medido_s: 0.4,
      kv_medido: 70,
    }),
    disparo({ tipo_medicion: "kerma", kv_nominal: 99, tiempo_nominal_s: 9, tiempo_medido_s: 9 }),
  ];

  it("Tabla 7 y 9 listan solo los disparos principales, numerados", () => {
    const t7 = tabla7(conDisparos(ds));
    expect(t7.head).toEqual(["No.", "Tiempo nominal (s)", "Tiempo medido (s)"]);
    expect(t7.body).toEqual([
      ["1", "0,2", "0,21"],
      ["2", "0,2", "0,19"],
      ["3", "0,4", "0,4"],
    ]);
    const t9 = tabla9(conDisparos(ds));
    expect(t9.head).toEqual(["No.", "Tensión nominal (kVp)", "Tensión medida (kVp)"]);
    expect(t9.body[1]).toEqual(["2", "60", "59"]);
  });

  it("Tabla 8 y 10 salen de calcularTiempoPeri / calcularKvPeri (promedio, desviación, CV)", () => {
    const t8 = tabla8(conDisparos(ds));
    expect(t8.head).toEqual([
      "Tiempo nominal (s)",
      "Tiempo promedio medido (s)",
      "Desviación máxima (%)",
      "Desviación estándar (s)",
      "CV (%)",
    ]);
    expect(t8.body).toHaveLength(2);
    expect(t8.body[0][0]).toBe("0,2");
    // La desviación máxima del evaluador compara el promedio con el nominal.
    const desviado = tabla8(
      conDisparos([
        disparo({ grupo_numero: 1, kv_nominal: 60, tiempo_nominal_s: 0.2, tiempo_medido_s: 0.22 }),
        disparo({ grupo_numero: 1, kv_nominal: 60, tiempo_nominal_s: 0.2, tiempo_medido_s: 0.2 }),
      ])
    );
    expect(desviado.body[0].slice(0, 3)).toEqual(["0,2", "0,21", "5"]);
    const t10 = tabla10(conDisparos(ds));
    expect(t10.body).toHaveLength(2);
    expect(t10.body[0][0]).toBe("60");
    expect(t10.body[0][1]).toBe("60");
  });

  it("sin tiempo en la consola la exactitud no se evalúa y la desviación máxima queda '—'", () => {
    const t8 = tabla8(conDisparos(ds, { parametros_consola: ["kv", "ma"] }));
    expect(t8.body[0][2]).toBe("—");
  });

  it("sin disparos las cuatro tablas quedan vacías", () => {
    const d = datosVacios();
    expect([tabla7(d), tabla8(d), tabla9(d), tabla10(d)].map((t) => t.body.length)).toEqual([
      0, 0, 0, 0,
    ]);
  });
});

describe("Tablas 11-12 (CHR)", () => {
  const ds = [
    disparo({ grupo_numero: 1, kv_nominal: 60, chr_medido_mmal: 1.4 }),
    disparo({ grupo_numero: 2, kv_nominal: 70, chr_medido_mmal: 2.2 }),
    disparo({ grupo_numero: 3, kv_nominal: 80, chr_medido_mmal: 2.0 }),
  ];
  it("Tabla 11 lista cada medición y Tabla 12 compara con la CHR mínima (≤70 kVp: 1,5; >70: 2,1)", () => {
    const d = conDisparos(ds);
    expect(tabla11(d).body).toEqual([
      ["60", "1,4"],
      ["70", "2,2"],
      ["80", "2"],
    ]);
    expect(tabla12(d).head).toEqual([
      "Tensión nominal (kVp)",
      "CHR mínima requerida (mmAl)",
      "CHR medida (mmAl)",
      "Resultado",
    ]);
    expect(tabla12(d).body).toEqual([
      ["60", "1,5", "1,4", "No conforme"],
      ["70", "1,5", "2,2", "Conforme"],
      ["80", "2,1", "2", "No conforme"],
    ]);
  });
});

describe("Tablas 13-14 (kerma 3.A.7)", () => {
  const bloque3 = (kerma: number, mas = 8) =>
    disparo({ grupo_numero: 3, kv_nominal: 66, mas_nominal: mas, dosis_medida_mgy: kerma });
  const base = (kermaBase: number) => ({
    valoresBase: { equipo_id: "e", kerma_base_mgy: kermaBase, tecnica_kv: 66, tecnica_mas: 8 },
  });

  it("Tabla 13 toma solo el bloque 3 al kVp clínico y Tabla 14 compara con la línea base", () => {
    const d = conDisparos(
      [
        bloque3(1.0),
        bloque3(1.2),
        disparo({ grupo_numero: 1, kv_nominal: 60, dosis_medida_mgy: 5 }),
      ],
      base(1.0)
    );
    expect(tabla13(d).head).toEqual([
      "Programa",
      "Tensión (kV)",
      "Exposición (mAs)",
      "Kerma (mGy)",
    ]);
    expect(tabla13(d).body).toEqual([
      ["Diente molar superior", "66", "8", "1"],
      ["Diente molar superior", "66", "8", "1,2"],
    ]);
    const t14 = tabla14(d);
    expect(t14.head).toEqual([
      "Programa",
      "Kerma promedio (mGy)",
      "Valor base institucional (mGy)",
      "Diferencia (%)",
      "Concepto",
    ]);
    expect(t14.body).toEqual([["Diente molar superior", "1,1", "1", "10", "Conforme"]]);
    expect(notaKerma(d)).toBeUndefined();
  });

  it("sin línea base: el medido pasa a ser la base y se avisa", () => {
    const d = conDisparos([bloque3(1.0), bloque3(1.2)]);
    expect(tabla14(d).body).toEqual([["Diente molar superior", "1,1", "—", "—", "—"]]);
    expect(notaKerma(d)).toMatch(/línea base/);
    expect(notaKerma(d)).toMatch(/1,1 mGy/);
  });

  it("técnica distinta: Concepto pendiente y motivo provisional (PR3 lo reemplaza por la constante)", () => {
    const d = conDisparos([bloque3(1.0)], {
      valoresBase: { equipo_id: "e", kerma_base_mgy: 1, tecnica_kv: 80, tecnica_mas: 8 },
    });
    expect(tabla14(d).body).toEqual([["Diente molar superior", "1", "1", "—", "—"]]);
    expect(notaKerma(d)).toMatch(/técnica/i);
  });

  it("fuera de tolerancia: No conforme; sin medición: tablas vacías y sin nota", () => {
    const d = conDisparos([bloque3(2.0)], base(1.0));
    expect(tabla14(d).body[0].slice(3)).toEqual(["100", "No conforme"]);
    const vacio = datosVacios();
    expect(tabla13(vacio).body).toEqual([]);
    expect(tabla14(vacio).body).toEqual([]);
    expect(notaKerma(vacio)).toBeUndefined();
  });
});

describe("Tablas 15-16 (rendimiento 3.A.8)", () => {
  const bloque = (g: number, t: number, ma: number, kermas: number[]) =>
    kermas.map((k) =>
      disparo({
        grupo_numero: g,
        kv_nominal: 66,
        ma_nominal: ma,
        tiempo_nominal_s: t,
        tiempo_medido_s: t,
        dosis_medida_mgy: k,
      })
    );
  const ds = [
    ...bloque(3, 0.1, 8, [0.2, 0.2, 0.2]),
    ...bloque(4, 0.2, 8, [0.4, 0.4, 0.4]),
    ...bloque(5, 0.4, 8, [0.8, 0.8, 0.8]),
  ];

  it("Tabla 15 lista los disparos del kVp clínico y Tabla 16 el rendimiento por bloque", () => {
    const d = conDisparos(ds);
    expect(tabla15(d).head).toEqual([
      "No.",
      "Tensión nominal (kVp)",
      "Tiempo nominal (s)",
      "Exposición nominal (mAs)",
      "Tiempo medido (s)",
      "Kerma en aire medido (mGy)",
    ]);
    expect(tabla15(d).body).toHaveLength(9);
    expect(tabla15(d).body[0]).toEqual(["1", "66", "0,1", "0,8", "0,1", "0,2"]);
    const t16 = tabla16(d);
    expect(t16.head[0]).toBe("No.");
    expect(t16.head).toContain("Rendimiento a 100 cm (µGy/mAs)");
    expect(t16.head).toContain("Kerma en aire promedio (mGy) a 100 cm");
    expect(t16.body).toHaveLength(3);
    expect(t16.body[0][0]).toBe("1");
    // 0,2 mGy / 0,8 mAs a 100 cm = 250 µGy/mAs; CV 0; primer bloque sin linealidad.
    expect(t16.body[0].slice(1)).toEqual(["0,1", "0,8", "0,2", "250", "0", "—"]);
    expect(t16.body[1][t16.body[1].length - 1]).toBe("0");
  });

  it("la distancia del setup RaySafe rotula el kerma y sin datos las tablas quedan vacías", () => {
    const d = conDisparos(ds, {
      raysafeSetup: { visita_id: "v1", distancia_foco_sensor_cm: 20 },
    });
    expect(tabla16(d).head).toContain("Kerma en aire promedio (mGy) a 20 cm");
    expect(tabla15(datosVacios()).body).toEqual([]);
    expect(tabla16(datosVacios()).body).toEqual([]);
  });
});

describe("Tabla 17 (procesamiento 3.A.9)", () => {
  it("resultado Visible / No visible según la prueba", () => {
    const con = (resultado: "Visible" | "No_visible") =>
      datosVacios({
        equipo: { sistema_adquisicion: "Película" } as Equipo,
        tablas: {
          ...datosVacios().tablas,
          sistema_adquisicion: "Película",
          procesamiento: { visita_id: "v1", resultado },
        },
      });
    expect(tabla17(con("Visible")).body).toEqual([
      ["Visibilidad del objeto radiopaco sobre la película procesada", "Visible"],
    ]);
    expect(tabla17(con("No_visible")).body[0][1]).toBe("No visible");
  });

  it("sistema digital: la adquisición no aplica", () => {
    const d = datosVacios({
      equipo: { sistema_adquisicion: "Digital" } as Equipo,
      tablas: { ...datosVacios().tablas, sistema_adquisicion: "Digital" },
    });
    expect(tabla17(d).body[0][1]).toBe("No aplica");
  });

  it("sin datos: resultado '—'; técnica con distancia foco-película", () => {
    expect(tabla17(datosVacios()).body[0][1]).toBe("—");
    const d = datosVacios({
      tablas: {
        ...datosVacios().tablas,
        procesamiento: {
          visita_id: "v1",
          tecnica_kv: 60,
          tecnica_ma: 7,
          tecnica_tiempo_s: 0.2,
          distancia_foco_pelicula_cm: 20,
        },
      },
    });
    expect(tecnicaProcesamiento(d)).toEqual([
      "Técnica utilizada: Tensión (kV): 60    Corriente (mA): 7    Tiempo (s): 0,2",
      "Distancia foco-película radiográfica (cm): 20",
    ]);
  });
});
