import { describe, it, expect } from "vitest";
import {
  EVALUADORES_PERI,
  evaluarConceptoPruebaPeri,
  tieneCriterioPeri,
  calcularTiempoPeri,
  calcularKvPeri,
  calcularChrPeri,
  calcularKermaBasePeri,
  calcularRendimientoPeri,
  type DatosEvalPeri,
} from "./evaluacion";
import { CONFIG_PERI } from "./config-pruebas";
import {
  cargaTrabajoEstimada,
  calcularWUsado,
  conceptoPunto,
  dosisAnualMsv,
} from "../pruebas/levantamiento";

// Las filas reales tienen muchos campos obligatorios que no importan acá.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rs = (o: any) => o;

function datos(over: Partial<DatosEvalPeri> = {}): DatosEvalPeri {
  return { mediciones: [], inspeccion: [], elementos: [], raysafeMediciones: [], ...over };
}

const ev = (codigo: string, d: DatosEvalPeri) => evaluarConceptoPruebaPeri(codigo, d);

// Disparos de un bloque/grupo: misma técnica, lecturas variables.
function disparos(
  grupo: number,
  base: Record<string, number | undefined>,
  campo: string,
  valores: number[]
) {
  return valores.map((v, i) =>
    rs({ tipo_medicion: "principal", grupo_numero: grupo, toma_numero: i + 1, ...base, [campo]: v })
  );
}

describe("catálogo de evaluadores", () => {
  it("expone 3.A.1 a 3.A.9 y todas tienen criterio automático", () => {
    expect(Object.keys(EVALUADORES_PERI)).toStrictEqual([
      "3.A.1",
      "3.A.2",
      "3.A.3",
      "3.A.4",
      "3.A.5",
      "3.A.6",
      "3.A.7",
      "3.A.8",
      "3.A.9",
    ]);
    expect(tieneCriterioPeri("3.A.5")).toBe(true);
    expect(tieneCriterioPeri("2.1")).toBe(false);
    expect(ev("2.1", datos())).toBeUndefined();
  });

  it("sin datos todas las pruebas con criterio quedan pendientes, nunca No conforme", () => {
    for (const codigo of Object.keys(EVALUADORES_PERI)) {
      expect(ev(codigo, datos())).toBeUndefined();
    }
  });
});

describe("3.A.1 levantamiento (rollup del concepto persistido)", () => {
  it("sin puntos -> pendiente", () => {
    expect(ev("3.A.1", datos())).toBeUndefined();
  });
  it("un punto No conforme -> No conforme", () => {
    const m = [rs({ concepto: "Conforme" }), rs({ concepto: "No_conforme" })];
    expect(ev("3.A.1", datos({ mediciones: m }))).toBe("No_conforme");
  });
  it("todos Conforme, o sin concepto persistido -> Conforme", () => {
    expect(ev("3.A.1", datos({ mediciones: [rs({ concepto: "Conforme" })] }))).toBe("Conforme");
    expect(ev("3.A.1", datos({ mediciones: [rs({ punto_numero: 1 })] }))).toBe("Conforme");
  });
  it("caso 0.625 mSv/año con la config PERI (W estándar 4): supervisada NC, controlada Conforme", () => {
    const w = calcularWUsado(
      cargaTrabajoEstimada(100, 1.2),
      CONFIG_PERI.levantamiento.wEstandar,
      undefined
    );
    expect(w).toBe(4);
    const dosis = dosisAnualMsv({ tasaUsvH: 1500, t: 1, u: 1, w, semanas: 50, corrienteMa: 8 });
    expect(dosis).toBeCloseTo(0.625, 10);
    expect(conceptoPunto(dosis, "supervisada", CONFIG_PERI.levantamiento)).toBe("No_conforme");
    expect(conceptoPunto(dosis, "controlada", CONFIG_PERI.levantamiento)).toBe("Conforme");
  });
});

describe("3.A.2 inspección visual", () => {
  const items = (n: number, concepto?: string) =>
    Array.from({ length: n }, (_, i) => rs({ item_numero: i + 1, concepto }));
  it("todo Conforme (con 2 No aplica) y elementos Conforme -> Conforme", () => {
    const i = [...items(16, "Conforme"), ...items(2, "No_aplica")];
    expect(ev("3.A.2", datos({ inspeccion: i, elementos: [rs({ concepto: "Conforme" })] }))).toBe(
      "Conforme"
    );
  });
  it("tercer elemento de protección No conforme -> No conforme", () => {
    const e = [
      rs({ concepto: "Conforme" }),
      rs({ concepto: "Conforme" }),
      rs({ concepto: "No_conforme" }),
    ];
    expect(ev("3.A.2", datos({ inspeccion: items(18, "Conforme"), elementos: e }))).toBe(
      "No_conforme"
    );
  });
  it("17 de 18 respondidos sin NC -> Conforme", () => {
    const i = [...items(17, "Conforme"), rs({ item_numero: 18 })];
    expect(ev("3.A.2", datos({ inspeccion: i }))).toBe("Conforme");
  });
  it("sin iniciar -> pendiente", () => {
    expect(ev("3.A.2", datos({ inspeccion: [rs({ item_numero: 1 })] }))).toBeUndefined();
  });
});

describe("3.A.3 colimación", () => {
  const col = (dist?: number, diam?: number) =>
    datos({
      colimacion: rs({ distancia_foco_piel_min_cm: dist, diametro_campo_medido_cm: diam }),
    });
  it("20 cm y 6.0 cm -> Conforme (fronteras inclusivas)", () => {
    expect(ev("3.A.3", col(20, 6))).toBe("Conforme");
  });
  it("19.9 cm -> No conforme; campo 6.1 cm -> No conforme", () => {
    expect(ev("3.A.3", col(19.9, 6))).toBe("No_conforme");
    expect(ev("3.A.3", col(20, 6.1))).toBe("No_conforme");
  });
  it("dato parcial que falla -> No conforme; parcial que cumple -> pendiente", () => {
    expect(ev("3.A.3", col(19.9, undefined))).toBe("No_conforme");
    expect(ev("3.A.3", col(undefined, 6.5))).toBe("No_conforme");
    expect(ev("3.A.3", col(25, undefined))).toBeUndefined();
  });
  it("sin datos ni registro -> pendiente", () => {
    expect(ev("3.A.3", col(undefined, undefined))).toBeUndefined();
    expect(ev("3.A.3", datos())).toBeUndefined();
  });
});

describe("3.A.4 tiempo de exposición", () => {
  const tecnica = { kv_nominal: 70, tiempo_nominal_s: 0.2 };
  const t = (valores: number[], extra: Partial<DatosEvalPeri> = {}) =>
    datos({ raysafeMediciones: disparos(1, tecnica, "tiempo_medido_s", valores), ...extra });

  it("0.21/0.20/0.22 -> desv 5 %, CV 4.76 %, Conforme", () => {
    const r = calcularTiempoPeri(t([0.21, 0.2, 0.22]));
    expect(r).toHaveLength(1);
    expect(r[0].desvPct).toBeCloseTo(5, 8);
    expect(r[0].cvPct).toBeCloseTo(4.76, 2);
    expect(ev("3.A.4", t([0.21, 0.2, 0.22]))).toBe("Conforme");
  });
  it("0.20/0.20/0.23 -> CV 8.25 % supera el 5 % de PERIAPICAL", () => {
    const r = calcularTiempoPeri(t([0.2, 0.2, 0.23]));
    expect(r[0].cvPct).toBeCloseTo(8.25, 2);
    expect(ev("3.A.4", t([0.2, 0.2, 0.23]))).toBe("No_conforme");
  });
  it("frontera de exactitud: media 0.22 con CV 0 -> desv 10 % pasa; 0.23 falla", () => {
    expect(ev("3.A.4", t([0.22, 0.22, 0.22]))).toBe("Conforme");
    expect(ev("3.A.4", t([0.23, 0.23, 0.23]))).toBe("No_conforme");
  });
  it("dos grupos (kV, t): uno Conforme y otro No conforme -> No conforme", () => {
    const ok = disparos(1, tecnica, "tiempo_medido_s", [0.2, 0.2, 0.2]);
    const mal = disparos(
      2,
      { kv_nominal: 70, tiempo_nominal_s: 0.4 },
      "tiempo_medido_s",
      [0.5, 0.5, 0.5]
    );
    const d = datos({ raysafeMediciones: [...ok, ...mal] });
    expect(calcularTiempoPeri(d)).toHaveLength(2);
    expect(ev("3.A.4", d)).toBe("No_conforme");
  });
  it("sin disparos o sin tiempo nominal -> pendiente", () => {
    expect(ev("3.A.4", datos())).toBeUndefined();
    const sinNominal = disparos(1, { kv_nominal: 70 }, "tiempo_medido_s", [0.2, 0.2]);
    expect(ev("3.A.4", datos({ raysafeMediciones: sinNominal }))).toBeUndefined();
  });
  it("#190: la consola sin tiempo no evalúa la exactitud, decide la repetibilidad", () => {
    const d = t([0.3, 0.3, 0.3], { parametros_consola: ["kv", "ma"] });
    expect(calcularTiempoPeri(d)[0].conformeExactitud).toBeNull();
    expect(ev("3.A.4", d)).toBe("Conforme");
    expect(ev("3.A.4", t([0.3, 0.3, 0.3]))).toBe("No_conforme");
  });
});

describe("3.A.5 tensión del tubo", () => {
  const k = (valores: number[], base = { kv_nominal: 70, tiempo_nominal_s: 0.2 }) =>
    datos({ raysafeMediciones: disparos(1, base, "kv_medido", valores) });

  it("66/67/68 a 70 kVp -> desv 4.29 %, CV 1.49 %, Conforme", () => {
    const r = calcularKvPeri(k([66, 67, 68]));
    expect(r[0].desvPct).toBeCloseTo(4.2857, 3);
    expect(r[0].cvPct).toBeCloseTo(1.4925, 3);
    expect(ev("3.A.5", k([66, 67, 68]))).toBe("Conforme");
  });
  it("61/62/63 -> desv 11.43 %, No conforme", () => {
    expect(calcularKvPeri(k([61, 62, 63]))[0].desvPct).toBeCloseTo(11.4286, 3);
    expect(ev("3.A.5", k([61, 62, 63]))).toBe("No_conforme");
  });
  it("CV: 67/70/73 (4.29 %) Conforme y 66/70/74 (5.71 %) No conforme", () => {
    expect(ev("3.A.5", k([67, 70, 73]))).toBe("Conforme");
    expect(ev("3.A.5", k([66, 70, 74]))).toBe("No_conforme");
  });
  it("dos kVp: 60 Conforme y 70 fallando -> No conforme", () => {
    const a = disparos(1, { kv_nominal: 60, tiempo_nominal_s: 0.2 }, "kv_medido", [60, 60, 60]);
    const b = disparos(2, { kv_nominal: 70, tiempo_nominal_s: 0.2 }, "kv_medido", [61, 62, 63]);
    expect(ev("3.A.5", datos({ raysafeMediciones: [...a, ...b] }))).toBe("No_conforme");
  });
  it("sin lecturas -> pendiente", () => {
    expect(ev("3.A.5", datos())).toBeUndefined();
  });
});

describe("3.A.6 capa hemirreductora", () => {
  const c = (kv: number, chr: number) =>
    datos({ raysafeMediciones: disparos(1, { kv_nominal: kv }, "chr_medido_mmal", [chr]) });
  it("60 kV con 1.5 -> Conforme (frontera)", () => {
    expect(calcularChrPeri(c(60, 1.5))[0].chrMin).toBe(1.5);
    expect(ev("3.A.6", c(60, 1.5))).toBe("Conforme");
  });
  it("60 kV con 1.4 -> No conforme", () => {
    expect(ev("3.A.6", c(60, 1.4))).toBe("No_conforme");
  });
  it("75 kV con 2.0 -> No conforme (mínimo 2.1); 2.1 -> Conforme", () => {
    expect(ev("3.A.6", c(75, 2.0))).toBe("No_conforme");
    expect(ev("3.A.6", c(75, 2.1))).toBe("Conforme");
  });
  it("escalón: 70 kV con 1.5 Conforme y 70.1 kV con 1.5 No conforme", () => {
    expect(ev("3.A.6", c(70, 1.5))).toBe("Conforme");
    expect(ev("3.A.6", c(70.1, 1.5))).toBe("No_conforme");
  });
  it("sin lectura -> pendiente", () => {
    expect(ev("3.A.6", datos())).toBeUndefined();
  });
});

describe("3.A.7 kerma en aire incidente", () => {
  const bloque3 = (kermas: number[], kv = 70) =>
    disparos(
      3,
      { kv_nominal: kv, ma_nominal: 8, tiempo_nominal_s: 0.2 },
      "dosis_medida_mgy",
      kermas
    );
  const base = (kerma: number | undefined, extra: Record<string, number> = {}) =>
    rs({ equipo_id: "e", kerma_base_mgy: kerma, tecnica_kv: 70, ...extra });
  const d = (kermas: number[], vb?: ReturnType<typeof base>, kv = 70) =>
    datos({ raysafeMediciones: bloque3(kermas, kv), valoresBase: vb });

  it("media 1.1 vs base 1.0 -> 10 %, Conforme", () => {
    const r = calcularKermaBasePeri(d([1.1, 1.1, 1.1], base(1.0)));
    expect(r.estado).toBe("evaluado");
    expect(ev("3.A.7", d([1.1, 1.1, 1.1], base(1.0)))).toBe("Conforme");
  });
  it("1.1 vs 0.9 -> 22.2 %, No conforme", () => {
    expect(ev("3.A.7", d([1.1, 1.1, 1.1], base(0.9)))).toBe("No_conforme");
  });
  it("1.2 vs 1.0 -> frontera 20 %, Conforme", () => {
    expect(ev("3.A.7", d([1.2], base(1.0)))).toBe("Conforme");
  });
  it("sin base -> Conforme y el medido es candidato a línea base", () => {
    const r = calcularKermaBasePeri(d([1.1, 1.1, 1.1]));
    expect(r.estado).toBe("sin_base");
    expect(r.candidatoBase).toBeCloseTo(1.1, 10);
    expect(ev("3.A.7", d([1.1, 1.1, 1.1]))).toBe("Conforme");
  });
  it("base medida a 70 kV y medición a 60 kV -> pendiente (técnica distinta)", () => {
    const r = calcularKermaBasePeri(d([1.1], base(1.0), 60));
    expect(r.estado).toBe("tecnica_distinta");
    expect(ev("3.A.7", d([1.1], base(1.0), 60))).toBeUndefined();
  });
  it("mAs distinto -> pendiente; campos de la base ausentes se tratan como coincidentes", () => {
    expect(ev("3.A.7", d([1.1], base(1.0, { tecnica_mas: 5 })))).toBeUndefined();
    expect(ev("3.A.7", d([1.1], base(1.0, { tecnica_mas: 1.6 })))).toBe("Conforme");
    expect(ev("3.A.7", d([1.1], rs({ equipo_id: "e", kerma_base_mgy: 1.0 })))).toBe("Conforme");
  });
  it("hay base pero no kerma en el bloque 3 -> pendiente", () => {
    const otro = disparos(1, { kv_nominal: 70 }, "dosis_medida_mgy", [1.1]);
    expect(ev("3.A.7", datos({ raysafeMediciones: otro, valoresBase: base(1.0) }))).toBeUndefined();
    expect(ev("3.A.7", datos({ valoresBase: base(1.0) }))).toBeUndefined();
  });
});

describe("3.A.8 rendimiento, repetibilidad y linealidad", () => {
  const tec = (t: number) => ({ kv_nominal: 70, ma_nominal: 8, tiempo_nominal_s: t });
  const setup = rs({ distancia_foco_sensor_cm: 20 });
  const d = (b1: number[], b2?: number[]) =>
    datos({
      raysafeSetup: setup,
      raysafeMediciones: [
        ...disparos(1, tec(0.2), "dosis_medida_mgy", b1),
        ...(b2 ? disparos(2, tec(0.4), "dosis_medida_mgy", b2) : []),
      ],
    });

  it("caso Conforme: Y 40 y 37.5, CV peor 6.25 %, linealidad 3.23 %", () => {
    const r = calcularRendimientoPeri(d([1.5, 1.6, 1.7], [3, 3, 3]));
    expect(r.bloques[0].rendimientoUgyMas).toBeCloseTo(40, 8);
    expect(r.bloques[1].rendimientoUgyMas).toBeCloseTo(37.5, 8);
    expect(r.cvMaxPct).toBeCloseTo(6.25, 8);
    expect(r.linealidadMaxPct).toBeCloseTo(3.2258, 3);
    expect(ev("3.A.8", d([1.5, 1.6, 1.7], [3, 3, 3]))).toBe("Conforme");
  });
  it("rendimiento bajo: kerma 0.9 -> Y 22.5 -> No conforme", () => {
    const x = d([0.9, 0.9, 0.9], [3, 3, 3]);
    expect(calcularRendimientoPeri(x).bloques[0].rendimientoUgyMas).toBeCloseTo(22.5, 8);
    expect(ev("3.A.8", x)).toBe("No_conforme");
  });
  it("frontera Y = 25 exacto pasa; justo por debajo falla", () => {
    const exacto = datos({
      raysafeSetup: rs({ distancia_foco_sensor_cm: 100 }),
      raysafeMediciones: [
        ...disparos(
          1,
          { kv_nominal: 70, ma_nominal: 80, tiempo_nominal_s: 0.5 },
          "dosis_medida_mgy",
          [1]
        ),
        ...disparos(
          2,
          { kv_nominal: 70, ma_nominal: 40, tiempo_nominal_s: 1 },
          "dosis_medida_mgy",
          [1]
        ),
      ],
    });
    const r = calcularRendimientoPeri(exacto);
    expect(r.bloques.map((b) => b.rendimientoUgyMas)).toStrictEqual([25, 25]);
    expect(ev("3.A.8", exacto)).toBe("Conforme");
    const menos = datos({
      raysafeSetup: rs({ distancia_foco_sensor_cm: 100 }),
      raysafeMediciones: [
        ...disparos(
          1,
          { kv_nominal: 70, ma_nominal: 80, tiempo_nominal_s: 0.5 },
          "dosis_medida_mgy",
          [0.99]
        ),
        ...disparos(
          2,
          { kv_nominal: 70, ma_nominal: 40, tiempo_nominal_s: 1 },
          "dosis_medida_mgy",
          [0.99]
        ),
      ],
    });
    expect(ev("3.A.8", menos)).toBe("No_conforme");
  });
  it("CV real, no desviación: 1.5/1.6/1.7 -> 6.25 %, no 0.1", () => {
    const r = calcularRendimientoPeri(d([1.5, 1.6, 1.7], [3, 3, 3]));
    expect(r.bloques[0].cvPct).toBeCloseTo(6.25, 8);
    expect(r.bloques[0].cvPct).not.toBeCloseTo(0.1, 1);
  });
  it("CV de un bloque por encima de 10 % -> No conforme (manda el peor)", () => {
    expect(ev("3.A.8", d([1.0, 1.6, 2.2], [3, 3, 3]))).toBe("No_conforme");
  });
  it("linealidad: Y 40 y 30 -> 14.29 % -> No conforme", () => {
    const x = d([1.6, 1.6, 1.6], [2.4, 2.4, 2.4]);
    expect(calcularRendimientoPeri(x).linealidadMaxPct).toBeCloseTo(14.2857, 3);
    expect(ev("3.A.8", x)).toBe("No_conforme");
  });
  it("un solo bloque -> pendiente; sin kerma -> pendiente", () => {
    expect(ev("3.A.8", d([1.6, 1.6, 1.6]))).toBeUndefined();
    expect(ev("3.A.8", datos())).toBeUndefined();
  });
  it("sin tiempo ni mA los disparos no cuentan; el tiempo medido manda sobre el nominal", () => {
    const sinMa = datos({
      raysafeMediciones: disparos(
        1,
        { kv_nominal: 70, tiempo_nominal_s: 0.2 },
        "dosis_medida_mgy",
        [1]
      ),
    });
    expect(calcularRendimientoPeri(sinMa).bloques).toHaveLength(0);
    const medido = datos({
      raysafeSetup: setup,
      raysafeMediciones: [
        rs({
          tipo_medicion: "principal",
          grupo_numero: 1,
          toma_numero: 1,
          kv_nominal: 70,
          ma_nominal: 8,
          tiempo_nominal_s: 0.2,
          tiempo_medido_s: 0.4,
          dosis_medida_mgy: 3,
        }),
      ],
    });
    expect(calcularRendimientoPeri(medido).bloques[0].rendimientoUgyMas).toBeCloseTo(37.5, 8);
  });
  it("sólo se usan los bloques al kVp clínico (kV del bloque 3)", () => {
    const x = datos({
      raysafeSetup: setup,
      raysafeMediciones: [
        ...disparos(1, tec(0.2), "dosis_medida_mgy", [1.6]),
        ...disparos(2, tec(0.4), "dosis_medida_mgy", [3]),
        ...disparos(
          3,
          { kv_nominal: 70, ma_nominal: 8, tiempo_nominal_s: 0.2 },
          "dosis_medida_mgy",
          [1.6]
        ),
        ...disparos(
          4,
          { kv_nominal: 60, ma_nominal: 8, tiempo_nominal_s: 0.2 },
          "dosis_medida_mgy",
          [0.1]
        ),
      ],
    });
    expect(calcularRendimientoPeri(x).bloques.map((b) => b.grupoNumero)).toStrictEqual([1, 2, 3]);
  });
});

describe("3.A.9 procesamiento de películas", () => {
  const p = (resultado: string | undefined, sistema: string | undefined = "Análogo") =>
    datos({ sistema_adquisicion: sistema, procesamiento: rs({ resultado }) });
  it("No_visible -> Conforme; Visible -> No conforme (supuesto 21)", () => {
    expect(ev("3.A.9", p("No_visible"))).toBe("Conforme");
    expect(ev("3.A.9", p("Visible"))).toBe("No_conforme");
  });
  it("Digital y Digitalizado -> No aplica, aun con resultado", () => {
    expect(ev("3.A.9", p(undefined, "Digital"))).toBe("No_aplica");
    expect(ev("3.A.9", p("Visible", "Digitalizado"))).toBe("No_aplica");
  });
  it("película sin resultado o sin registro -> pendiente; resultado No_aplica -> No aplica", () => {
    expect(ev("3.A.9", p(undefined))).toBeUndefined();
    expect(ev("3.A.9", datos({ sistema_adquisicion: "Análogo" }))).toBeUndefined();
    expect(ev("3.A.9", p("No_aplica"))).toBe("No_aplica");
  });
});

// #268: mismos límites con tolerancia de coma flotante que el CONVENCIONAL
// (helper compartido pruebas/comparar).
describe("#268 — límites con tolerancia de coma flotante (end-to-end por el evaluador)", () => {
  const tecnica1s = { kv_nominal: 70, tiempo_nominal_s: 1 };
  const t1 = (valores: number[]) =>
    datos({ raysafeMediciones: disparos(1, tecnica1s, "tiempo_medido_s", valores) });

  it("3.A.4 repetibilidad: CV exactamente 5 % (5.000000000000004) → Conforme", () => {
    const d = t1([0.95, 1, 1.05]);
    expect(calcularTiempoPeri(d)[0].cvPct).toBe(5.000000000000004);
    expect(ev("3.A.4", d)).toBe("Conforme");
  });

  it("3.A.4 exactitud: desviación exactamente 10 % (10.000000000000009) → Conforme", () => {
    const d = t1([1.1, 1.1]);
    expect(calcularTiempoPeri(d)[0].desvPct).toBe(10.000000000000009);
    expect(ev("3.A.4", d)).toBe("Conforme");
  });

  it("3.A.4 sin redondeo a lo mostrado: CV 5.04 % sigue No conforme", () => {
    expect(ev("3.A.4", t1([0.9496, 1, 1.0504]))).toBe("No_conforme");
  });

  const tec = (t: number) => ({ kv_nominal: 70, ma_nominal: 8, tiempo_nominal_s: t });
  const setup = rs({ distancia_foco_sensor_cm: 20 });

  it("3.A.8 repetibilidad: CV exactamente 10 % (10.000000000000004) → Conforme", () => {
    const d = datos({
      raysafeSetup: setup,
      raysafeMediciones: [
        ...disparos(1, tec(0.2), "dosis_medida_mgy", [1.8, 2, 2.2]),
        ...disparos(2, tec(0.4), "dosis_medida_mgy", [4, 4, 4]),
      ],
    });
    expect(calcularRendimientoPeri(d).cvMaxPct).toBe(10.000000000000004);
    expect(ev("3.A.8", d)).toBe("Conforme");
  });

  it("3.A.8 linealidad exactamente 10 % (10.000000000000004) → Conforme", () => {
    const d = datos({
      raysafeSetup: setup,
      raysafeMediciones: [
        ...disparos(1, tec(0.2), "dosis_medida_mgy", [4.5]),
        ...disparos(2, tec(0.2), "dosis_medida_mgy", [5.5]),
      ],
    });
    expect(calcularRendimientoPeri(d).linealidadMaxPct).toBe(10.000000000000004);
    expect(ev("3.A.8", d)).toBe("Conforme");
  });

  it("3.A.3 fronteras inclusivas con artefacto: 19.999999999999996 cm y 6.000000000000001 cm → Conforme", () => {
    const d = datos({
      colimacion: rs({
        distancia_foco_piel_min_cm: 19.999999999999996,
        diametro_campo_medido_cm: 6.000000000000001,
      }),
    });
    expect(ev("3.A.3", d)).toBe("Conforme");
  });
});
