import { describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { CONVENCIONAL_PACKAGE } from "@/lib/equipos/convencional";
import {
  evaluarConceptoPrueba,
  conceptoEfectivoSeccion,
  getEstadoPruebasPorGrupo,
  calcularResultado24,
  calcularResultado25,
  calcularResultado26,
  calcularResultado27,
  rendimiento27,
  chrMinimaParaKv,
  exactitudTiempoAplica,
  CHR_MIN,
  GRUPOS_TIEMPO_KV_CHR,
  GRUPOS_LINEALIDAD_27,
  MOTIVO_NO_APLICA_EXACTITUD_TIEMPO,
  type DatosEvalConv,
} from "@/lib/equipos/convencional/evaluacion";
import { calcularWUsado } from "@/lib/equipos/convencional/carga-trabajo";
import { convertirKerma } from "@/lib/equipos/convencional/unidades-raysafe";

// ============================================================
//  RED DE CARACTERIZACIÓN — CONVENCIONAL (periapical-catalogo, PR0)
//
//  Congela el comportamiento ACTUAL de los evaluadores CONVENCIONAL que PR1 y
//  PR2 van a recablear sobre módulos compartidos (`pruebas/**`). Estos tests
//  pasan sobre el código previo al refactor por diseño y NO deben modificarse
//  durante PR1/PR2: si uno falla, el refactor cambió un resultado.
//
//  Reglas: aserciones con `toStrictEqual` / `toBe` y valores exactos (los
//  flotantes son los que produce hoy el código, sin tolerancias), e imports
//  desde las rutas públicas actuales.
// ============================================================

// Las filas conv_* tienen muchos campos obligatorios que no importan acá.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rs = (o: any) => o;

function datos(over: Partial<DatosEvalConv> = {}): DatosEvalConv {
  return {
    mediciones: [],
    inspeccion: [],
    elementos: [],
    raysafeMediciones: [],
    ddiMediciones: [],
    uniformidadDetector: [],
    cassettes: [],
    uniformidadCr: [],
    caeMediciones: [],
    ...over,
  } as DatosEvalConv;
}

const ev = (codigo: string, d: DatosEvalConv) => evaluarConceptoPrueba(codigo, d);

// ─── 2.1 — rollup del concepto por punto ───

describe("caracterización 2.1 — evaluar21 (rollup del concepto persistido por punto)", () => {
  it("sin puntos → undefined (pendiente)", () => {
    expect(ev("2.1", datos())).toStrictEqual(undefined);
  });

  it("punto sin concepto → Conforme (solo un No_conforme explícito falla)", () => {
    expect(ev("2.1", datos({ mediciones: [rs({ punto_numero: 1 })] }))).toStrictEqual("Conforme");
  });

  it("punto con concepto null/No_aplica → Conforme", () => {
    expect(
      ev("2.1", datos({ mediciones: [rs({ concepto: null }), rs({ concepto: "No_aplica" })] }))
    ).toStrictEqual("Conforme");
  });

  it("todos Conforme → Conforme", () => {
    expect(
      ev("2.1", datos({ mediciones: [rs({ concepto: "Conforme" }), rs({ concepto: "Conforme" })] }))
    ).toStrictEqual("Conforme");
  });

  it("un solo No_conforme entre muchos Conforme → No_conforme", () => {
    expect(
      ev(
        "2.1",
        datos({
          mediciones: [
            rs({ concepto: "Conforme" }),
            rs({ concepto: "No_conforme" }),
            rs({ concepto: "Conforme" }),
          ],
        })
      )
    ).toStrictEqual("No_conforme");
  });
});

// ─── 2.2 — inspección + elementos de protección ───

describe("caracterización 2.2 — evaluar22 (inspección + elementos)", () => {
  it("sin nada → undefined", () => {
    expect(ev("2.2", datos())).toStrictEqual(undefined);
  });

  it("ítems sin concepto y sin elementos (no iniciada) → undefined", () => {
    expect(
      ev("2.2", datos({ inspeccion: [rs({ concepto: null }), rs({ concepto: undefined })] }))
    ).toStrictEqual(undefined);
  });

  it("solo elementos de protección (sin concepto) → Conforme: existir basta para iniciar", () => {
    expect(ev("2.2", datos({ elementos: [rs({ descripcion: "Delantal" })] }))).toStrictEqual(
      "Conforme"
    );
  });

  it("ítem contestado parcialmente (uno Conforme, otro sin concepto) → Conforme", () => {
    expect(
      ev("2.2", datos({ inspeccion: [rs({ concepto: "Conforme" }), rs({ concepto: null })] }))
    ).toStrictEqual("Conforme");
  });

  it("un ítem No_conforme → No_conforme", () => {
    expect(
      ev(
        "2.2",
        datos({ inspeccion: [rs({ concepto: "Conforme" }), rs({ concepto: "No_conforme" })] })
      )
    ).toStrictEqual("No_conforme");
  });

  it("un elemento No_conforme (inspección Conforme) → No_conforme", () => {
    expect(
      ev(
        "2.2",
        datos({
          inspeccion: [rs({ concepto: "Conforme" })],
          elementos: [rs({ concepto: "No_conforme" })],
        })
      )
    ).toStrictEqual("No_conforme");
  });

  it("ítem No_aplica cuenta como iniciada y no falla → Conforme", () => {
    expect(ev("2.2", datos({ inspeccion: [rs({ concepto: "No_aplica" })] }))).toStrictEqual(
      "Conforme"
    );
  });
});

// ─── conceptoEfectivoSeccion — precedencia de overrides (#120) ───

describe("caracterización conceptoEfectivoSeccion — 4 ramas de precedencia", () => {
  const conNc = datos({ mediciones: [rs({ concepto: "No_conforme" })] });

  it("rama 1: !incluida → No_aplica, aun con override y con datos", () => {
    expect(
      conceptoEfectivoSeccion(
        { incluida: false, concepto: "No_favorable_no_ejecutada", prueba_codigo: "2.1" },
        conNc
      )
    ).toStrictEqual("No_aplica");
    expect(
      conceptoEfectivoSeccion({ incluida: false, prueba_codigo: "2.1" }, undefined)
    ).toStrictEqual("No_aplica");
  });

  it("rama 2: override No_favorable_no_ejecutada gana al cálculo automático", () => {
    expect(
      conceptoEfectivoSeccion(
        { incluida: true, concepto: "No_favorable_no_ejecutada", prueba_codigo: "2.1" },
        datos({ mediciones: [rs({ concepto: "Conforme" })] })
      )
    ).toStrictEqual("No_favorable_no_ejecutada");
    // Sin datos también se respeta el override (se resuelve antes de mirar datos).
    expect(
      conceptoEfectivoSeccion(
        { incluida: true, concepto: "No_favorable_no_ejecutada", prueba_codigo: "2.1" },
        undefined
      )
    ).toStrictEqual("No_favorable_no_ejecutada");
  });

  it("rama 3: sin datos y sin override → undefined", () => {
    expect(
      conceptoEfectivoSeccion({ incluida: true, prueba_codigo: "2.1" }, undefined)
    ).toStrictEqual(undefined);
  });

  it("rama 4: sin override usa el veredicto automático (incluye concepto guardado ignorado)", () => {
    expect(conceptoEfectivoSeccion({ incluida: true, prueba_codigo: "2.1" }, conNc)).toStrictEqual(
      "No_conforme"
    );
    expect(
      conceptoEfectivoSeccion(
        { incluida: true, concepto: null, prueba_codigo: "2.1" },
        datos({ mediciones: [rs({ concepto: "Conforme" })] })
      )
    ).toStrictEqual("Conforme");
    // Un concepto guardado distinto del override NO pisa al cálculo automático.
    expect(
      conceptoEfectivoSeccion({ incluida: true, concepto: "Conforme", prueba_codigo: "2.1" }, conNc)
    ).toStrictEqual("No_conforme");
    expect(
      conceptoEfectivoSeccion(
        { incluida: true, concepto: "No_aplica", prueba_codigo: "2.1" },
        conNc
      )
    ).toStrictEqual("No_conforme");
  });

  it("2.8 (sin criterio) y código desconocido → undefined con datos", () => {
    expect(conceptoEfectivoSeccion({ incluida: true, prueba_codigo: "2.8" }, conNc)).toStrictEqual(
      undefined
    );
    expect(conceptoEfectivoSeccion({ incluida: true, prueba_codigo: "9.99" }, conNc)).toStrictEqual(
      undefined
    );
  });
});

// ─── calcularWUsado y convertirKerma ───

describe("caracterización calcularWUsado (#105)", () => {
  it("modo estimada → la estimada, aunque sea menor que la estándar", () => {
    expect(calcularWUsado(10, 160, "estimada")).toBe(10);
  });

  it("modo tipica → la estándar, aunque sea menor que la estimada", () => {
    expect(calcularWUsado(500, 160, "tipica")).toBe(160);
  });

  it("sin modo → el mayor de ambas (criterio conservador)", () => {
    expect(calcularWUsado(500, 160, undefined)).toBe(500);
    expect(calcularWUsado(10, 160, undefined)).toBe(160);
  });

  it("empate sin modo → ese valor; cero estimada → la estándar", () => {
    expect(calcularWUsado(160, 160, undefined)).toBe(160);
    expect(calcularWUsado(0, 160, undefined)).toBe(160);
  });
});

describe("caracterización convertirKerma — factores exactos a mGy", () => {
  it("sin unidad o mgy → identidad", () => {
    expect(convertirKerma(1.5, undefined)).toBe(1.5);
    expect(convertirKerma(1.5, "mgy")).toBe(1.5);
  });

  it("ugy → ×(1/1000)", () => {
    expect(convertirKerma(1500, "ugy")).toBe(1500 * (1 / 1000));
    expect(convertirKerma(1000, "ugy")).toBe(1);
  });

  it("cgy ×10, dgy ×100, gy ×1000", () => {
    expect(convertirKerma(2, "cgy")).toBe(20);
    expect(convertirKerma(2, "dgy")).toBe(200);
    expect(convertirKerma(2, "gy")).toBe(2000);
  });
});

// ─── RaySafe: 2.4 – 2.7 ───

let tomaSeq = 0;
/** Disparo RaySafe de tipo "principal" con los campos mínimos que leen los evaluadores. */
const disparo = (grupo: number | undefined, over: Record<string, unknown>) =>
  rs({ tipo_medicion: "principal", grupo_numero: grupo, toma_numero: ++tomaSeq, ...over });

const tiempos = (grupo: number, nominal: number, ...medidos: number[]) =>
  medidos.map((m) => disparo(grupo, { tiempo_nominal_s: nominal, tiempo_medido_s: m }));
const kvs = (grupo: number, nominal: number, ...medidos: number[]) =>
  medidos.map((m) => disparo(grupo, { kv_nominal: nominal, kv_medido: m }));
const chrs = (grupo: number, kv: number, ...medidos: number[]) =>
  medidos.map((m) => disparo(grupo, { kv_nominal: kv, chr_medido_mmal: m }));
/** Kerma de un grupo de linealidad/repetibilidad (toma_numero = orden de captura). */
const kermas = (grupo: number, kv: number, mas: number, ...dosis: number[]) =>
  dosis.map((d, i) =>
    disparo(grupo, { kv_nominal: kv, mas_nominal: mas, dosis_medida_mgy: d, toma_numero: i + 1 })
  );

describe("caracterización constantes de configuración RaySafe", () => {
  it("CHR_MIN: tabla TECDOC exacta", () => {
    expect(CHR_MIN).toStrictEqual({
      60: 1.8,
      70: 2.1,
      80: 2.3,
      90: 2.5,
      100: 2.7,
      110: 3.0,
      120: 3.2,
      130: 3.5,
    });
  });

  it("grupos que alimentan 2.4–2.6 y 2.7", () => {
    expect(GRUPOS_TIEMPO_KV_CHR).toStrictEqual(new Set([1, 2, 6]));
    expect(GRUPOS_LINEALIDAD_27).toStrictEqual(new Set([2, 3, 4, 5]));
  });

  it("motivo del No aplica de la exactitud del tiempo (#190)", () => {
    expect(MOTIVO_NO_APLICA_EXACTITUD_TIEMPO).toBe("el sistema no muestra tiempo nominal");
  });

  it("exactitudTiempoAplica: null/vacío asume los cuatro parámetros; sin tiempo no aplica", () => {
    expect(exactitudTiempoAplica(undefined)).toBe(true);
    expect(exactitudTiempoAplica(null)).toBe(true);
    expect(exactitudTiempoAplica([])).toBe(true);
    expect(exactitudTiempoAplica(["kv", "ma"])).toBe(false);
    expect(exactitudTiempoAplica(["tiempo"])).toBe(true);
  });

  it("chrMinimaParaKv: escalón más alto que no supera el kV (steps)", () => {
    expect(chrMinimaParaKv(55)).toBe(undefined);
    expect(chrMinimaParaKv(59.9)).toBe(undefined);
    expect(chrMinimaParaKv(60)).toBe(1.8);
    expect(chrMinimaParaKv(69.9)).toBe(1.8);
    expect(chrMinimaParaKv(70)).toBe(2.1);
    expect(chrMinimaParaKv(81)).toBe(2.3);
    expect(chrMinimaParaKv(99)).toBe(2.5);
    expect(chrMinimaParaKv(100)).toBe(2.7);
    expect(chrMinimaParaKv(129.9)).toBe(3.2);
    expect(chrMinimaParaKv(130)).toBe(3.5);
    expect(chrMinimaParaKv(500)).toBe(3.5);
  });
});

describe("caracterización calcularResultado24 — tiempo", () => {
  it("sin disparos → []", () => {
    expect(calcularResultado24([])).toStrictEqual([]);
  });

  it("ordena por tiempo nominal; 0.21/0.20/0.22 → desv 5 %, CV 4.76 %; grupo 2 con ruido de flotante", () => {
    expect(
      calcularResultado24([...tiempos(1, 0.2, 0.21, 0.2, 0.22), ...tiempos(2, 0.1, 0.1, 0.1, 0.1)])
    ).toStrictEqual([
      {
        grupoNumero: 2,
        tiempoNominal: 0.1,
        tiempoProm: 0.10000000000000002,
        desvPct: 1.3877787807814457e-14,
        std: 1.6996749443881478e-17,
        cvPct: 1.6996749443881475e-14,
        conformeExactitud: true,
        conformeRepetibilidad: true,
        conforme: true,
      },
      {
        grupoNumero: 1,
        tiempoNominal: 0.2,
        tiempoProm: 0.21,
        desvPct: 4.99999999999999,
        std: 0.009999999999999995,
        cvPct: 4.761904761904759,
        conformeExactitud: true,
        conformeRepetibilidad: true,
        conforme: true,
      },
    ]);
  });

  it("0.20/0.20/0.23 → CV 8.25 %: pasa con el límite de 10 %", () => {
    expect(calcularResultado24(tiempos(1, 0.2, 0.2, 0.2, 0.23))).toStrictEqual([
      {
        grupoNumero: 1,
        tiempoNominal: 0.2,
        tiempoProm: 0.21,
        desvPct: 4.99999999999999,
        std: 0.017320508075688773,
        cvPct: 8.247860988423225,
        conformeExactitud: true,
        conformeRepetibilidad: true,
        conforme: true,
      },
    ]);
  });

  it("CV 14.14 % → no repetible aunque la media coincida con el nominal", () => {
    expect(calcularResultado24(tiempos(1, 0.2, 0.22, 0.18))).toStrictEqual([
      {
        grupoNumero: 1,
        tiempoNominal: 0.2,
        tiempoProm: 0.2,
        desvPct: 0,
        std: 0.02828427124746191,
        cvPct: 14.142135623730953,
        conformeExactitud: true,
        conformeRepetibilidad: false,
        conforme: false,
      },
    ]);
  });

  it("frontera de exactitud: media 1.1 vs nominal 1 → desv 10.000000000000009 → conforme", () => {
    expect(calcularResultado24(tiempos(1, 1, 1.1, 1.1, 1.1))).toStrictEqual([
      {
        grupoNumero: 1,
        tiempoNominal: 1,
        tiempoProm: 1.1,
        desvPct: 10.000000000000009,
        std: 0,
        cvPct: 0,
        // #268: límite inclusivo con tolerancia de coma flotante (antes No_conforme por 10.000000000000009)
        conformeExactitud: true,
        conformeRepetibilidad: true,
        conforme: true,
      },
    ]);
  });

  it("fronteras del 10 %: desv 10 exacto pasa, 10.5 no; CV 10.000000000000004 flotante pasa, 10.5 no", () => {
    expect(calcularResultado24(tiempos(1, 10, 11, 11, 11))).toStrictEqual([
      {
        grupoNumero: 1,
        tiempoNominal: 10,
        tiempoProm: 11,
        desvPct: 10,
        std: 0,
        cvPct: 0,
        conformeExactitud: true,
        conformeRepetibilidad: true,
        conforme: true,
      },
    ]);
    expect(calcularResultado24(tiempos(1, 1, 1.105, 1.105, 1.105))).toStrictEqual([
      {
        grupoNumero: 1,
        tiempoNominal: 1,
        tiempoProm: 1.105,
        desvPct: 10.499999999999998,
        std: 0,
        cvPct: 0,
        conformeExactitud: false,
        conformeRepetibilidad: true,
        conforme: false,
      },
    ]);
    expect(calcularResultado24(tiempos(1, 0.2, 0.18, 0.2, 0.22))).toStrictEqual([
      {
        grupoNumero: 1,
        tiempoNominal: 0.2,
        tiempoProm: 0.19999999999999998,
        desvPct: 1.3877787807814457e-14,
        std: 0.020000000000000004,
        cvPct: 10.000000000000004,
        conformeExactitud: true,
        // #268: límite inclusivo con tolerancia de coma flotante (antes No_conforme por 10.000000000000004)
        conformeRepetibilidad: true,
        conforme: true,
      },
    ]);
    expect(calcularResultado24(tiempos(1, 0.2, 0.179, 0.2, 0.221))).toStrictEqual([
      {
        grupoNumero: 1,
        tiempoNominal: 0.2,
        tiempoProm: 0.19999999999999998,
        desvPct: 1.3877787807814457e-14,
        std: 0.021000000000000005,
        cvPct: 10.500000000000004,
        conformeExactitud: true,
        conformeRepetibilidad: false,
        conforme: false,
      },
    ]);
  });

  it("media 0 → CV 0 (no divide), desv 100 %", () => {
    expect(calcularResultado24(tiempos(1, 0.2, 0, 0, 0))).toStrictEqual([
      {
        grupoNumero: 1,
        tiempoNominal: 0.2,
        tiempoProm: 0,
        desvPct: 100,
        std: 0,
        cvPct: 0,
        conformeExactitud: false,
        conformeRepetibilidad: true,
        conforme: false,
      },
    ]);
  });

  it("#190 parametros_consola sin tiempo → exactitud null y decide solo la repetibilidad", () => {
    expect(calcularResultado24(tiempos(1, 0.2, 0.3, 0.3, 0.3), ["kv", "ma"])).toStrictEqual([
      {
        grupoNumero: 1,
        tiempoNominal: 0.2,
        tiempoProm: 0.3,
        desvPct: 49.999999999999986,
        std: 0,
        cvPct: 0,
        conformeExactitud: null,
        conformeRepetibilidad: true,
        conforme: true,
      },
    ]);
    expect(calcularResultado24(tiempos(1, 0.2, 0.2, 0.2, 0.4), ["kv"])).toStrictEqual([
      {
        grupoNumero: 1,
        tiempoNominal: 0.2,
        tiempoProm: 0.26666666666666666,
        desvPct: 33.33333333333333,
        std: 0.11547005383792516,
        cvPct: 43.30127018922194,
        conformeExactitud: null,
        conformeRepetibilidad: false,
        conforme: false,
      },
    ]);
  });

  it("#190 con tiempo en la consola, la misma data sí evalúa la exactitud", () => {
    expect(calcularResultado24(tiempos(1, 0.2, 0.3, 0.3, 0.3), ["tiempo"])).toStrictEqual([
      {
        grupoNumero: 1,
        tiempoNominal: 0.2,
        tiempoProm: 0.3,
        desvPct: 49.999999999999986,
        std: 0,
        cvPct: 0,
        conformeExactitud: false,
        conformeRepetibilidad: true,
        conforme: false,
      },
    ]);
  });

  it("ignora grupos fuera de {1,2,6}, no principales, grupo sin número y medidas nulas", () => {
    const ruido = [
      ...tiempos(3, 0.5, 9, 9, 9),
      ...tiempos(7, 0.5, 9, 9, 9),
      ...tiempos(undefined as unknown as number, 0.5, 9),
      rs({
        tipo_medicion: "con_rejilla",
        grupo_numero: 1,
        toma_numero: 90,
        tiempo_nominal_s: 0.2,
        tiempo_medido_s: 9,
      }),
      disparo(1, { tiempo_nominal_s: 0.2, tiempo_medido_s: undefined }),
      disparo(1, { tiempo_nominal_s: undefined, tiempo_medido_s: 0.2 }),
    ];
    expect(calcularResultado24([...ruido, ...tiempos(1, 0.2, 0.2, 0.2)])).toStrictEqual([
      {
        grupoNumero: 1,
        tiempoNominal: 0.2,
        tiempoProm: 0.2,
        desvPct: 0,
        std: 0,
        cvPct: 0,
        conformeExactitud: true,
        conformeRepetibilidad: true,
        conforme: true,
      },
    ]);
    expect(calcularResultado24(ruido)).toStrictEqual([]);
  });

  it("veredicto 2.4 vía evaluarConceptoPrueba: Conforme / No_conforme / #190 / undefined", () => {
    const mk = (
      raysafeMediciones: unknown[],
      parametros_consola?: DatosEvalConv["parametros_consola"]
    ) => datos({ raysafeMediciones: raysafeMediciones as never, parametros_consola });
    expect(ev("2.4", mk(tiempos(1, 0.2, 0.2, 0.2, 0.23)))).toStrictEqual("Conforme");
    expect(ev("2.4", mk(tiempos(1, 0.2, 0.22, 0.18)))).toStrictEqual("No_conforme");
    expect(ev("2.4", mk(tiempos(1, 0.2, 0.3, 0.3, 0.3), ["kv", "ma"]))).toStrictEqual("Conforme");
    expect(ev("2.4", mk(tiempos(1, 0.2, 0.3, 0.3, 0.3), null))).toStrictEqual("No_conforme");
    expect(ev("2.4", mk(tiempos(3, 0.2, 0.3, 0.3, 0.3)))).toStrictEqual(undefined);
  });
});

describe("caracterización calcularResultado25 — kV", () => {
  it("98/99/100 a 100 kV → desv 1 %, CV 1.0101 %; grupo 80 kV exacto ordenado primero", () => {
    expect(
      calcularResultado25([...kvs(1, 100, 98, 99, 100), ...kvs(2, 80, 80, 80, 80)])
    ).toStrictEqual([
      { grupoNumero: 2, kvNominal: 80, kvProm: 80, desvPct: 0, std: 0, cvPct: 0, conforme: true },
      {
        grupoNumero: 1,
        kvNominal: 100,
        kvProm: 99,
        desvPct: 1,
        std: 1,
        cvPct: 1.0101010101010102,
        conforme: true,
      },
    ]);
  });

  it("CV 6 % (> 5 %) → no conforme aunque la media sea exacta", () => {
    expect(calcularResultado25(kvs(1, 100, 94, 100, 106))).toStrictEqual([
      {
        grupoNumero: 1,
        kvNominal: 100,
        kvProm: 100,
        desvPct: 0,
        std: 6,
        cvPct: 6,
        conforme: false,
      },
    ]);
  });

  it("fronteras de exactitud: desv 11 % falla, desv 10 % exacto pasa", () => {
    expect(calcularResultado25(kvs(1, 100, 89, 89, 89))).toStrictEqual([
      {
        grupoNumero: 1,
        kvNominal: 100,
        kvProm: 89,
        desvPct: 11,
        std: 0,
        cvPct: 0,
        conforme: false,
      },
    ]);
    expect(calcularResultado25(kvs(1, 100, 110, 110, 110))).toStrictEqual([
      {
        grupoNumero: 1,
        kvNominal: 100,
        kvProm: 110,
        desvPct: 10,
        std: 0,
        cvPct: 0,
        conforme: true,
      },
    ]);
  });

  it("sin datos, grupos fuera de {1,2,6} o campos nulos → []", () => {
    expect(calcularResultado25([])).toStrictEqual([]);
    expect(calcularResultado25(kvs(3, 100, 100, 100))).toStrictEqual([]);
    expect(
      calcularResultado25([
        disparo(1, { kv_nominal: 100, kv_medido: undefined }),
        disparo(1, { kv_nominal: undefined, kv_medido: 100 }),
      ])
    ).toStrictEqual([]);
  });

  it("veredicto 2.5 vía evaluarConceptoPrueba", () => {
    expect(ev("2.5", datos({ raysafeMediciones: kvs(1, 100, 98, 99, 100) }))).toStrictEqual(
      "Conforme"
    );
    expect(ev("2.5", datos({ raysafeMediciones: kvs(1, 100, 94, 100, 106) }))).toStrictEqual(
      "No_conforme"
    );
    expect(ev("2.5", datos({ raysafeMediciones: kvs(4, 100, 94, 100, 106) }))).toStrictEqual(
      undefined
    );
  });
});

describe("caracterización calcularResultado26 — CHR (escalones CHR_MIN)", () => {
  it("kV 55 → chrMin undefined (no conforme); kV 81 → 2.3 (frontera conforme); kV 100 con 2.65 → no conforme", () => {
    expect(
      calcularResultado26([
        ...chrs(1, 55, 1.0, 1.1),
        ...chrs(2, 81, 2.3, 2.3),
        ...chrs(6, 100, 2.6, 2.7),
      ])
    ).toStrictEqual([
      { grupoNumero: 1, kvNominal: 55, chrProm: 1.05, chrMin: undefined, conforme: false },
      { grupoNumero: 2, kvNominal: 81, chrProm: 2.3, chrMin: 2.3, conforme: true },
      { grupoNumero: 6, kvNominal: 100, chrProm: 2.6500000000000004, chrMin: 2.7, conforme: false },
    ]);
  });

  it("kV 70 con promedio 2.1 → conforme exacto en el escalón", () => {
    expect(calcularResultado26(chrs(1, 70, 2.0, 2.2))).toStrictEqual([
      { grupoNumero: 1, kvNominal: 70, chrProm: 2.1, chrMin: 2.1, conforme: true },
    ]);
  });

  it("sin datos o grupo fuera de {1,2,6} → []", () => {
    expect(calcularResultado26([])).toStrictEqual([]);
    expect(calcularResultado26(chrs(3, 70, 2.1))).toStrictEqual([]);
  });

  it("veredicto 2.6: grupo sin escalón no cuenta; solo ese grupo → undefined", () => {
    expect(ev("2.6", datos({ raysafeMediciones: chrs(1, 55, 1.0) }))).toStrictEqual(undefined);
    expect(
      ev("2.6", datos({ raysafeMediciones: [...chrs(1, 55, 1.0), ...chrs(2, 81, 2.3)] }))
    ).toStrictEqual("Conforme");
    expect(
      ev("2.6", datos({ raysafeMediciones: [...chrs(1, 55, 1.0), ...chrs(2, 81, 2.2)] }))
    ).toStrictEqual("No_conforme");
  });
});

describe("caracterización rendimiento27 — normalización a 100 cm y 80 kV", () => {
  it("valores exactos", () => {
    expect(rendimiento27(1, 10, 100, 80)).toBe(100);
    expect(rendimiento27(1.5, 20, 120, 81)).toBe(105.34979423868312);
    expect(rendimiento27(2, 10, 80, 70)).toBe(167.18367346938777);
    expect(rendimiento27(0, 10, 100, 80)).toBe(0);
  });
});

describe("caracterización calcularResultado27 — rendimiento, linealidad y repetibilidad", () => {
  it("cuatro grupos de linealidad + repetibilidad grupo 3 (CV 5.000000000000004 → pasa: límite inclusivo)", () => {
    const r = calcularResultado27(
      [
        ...kermas(2, 80, 10, 1.0),
        ...kermas(3, 80, 20, 2.0, 2.1, 1.9),
        ...kermas(4, 80, 40, 4.1),
        ...kermas(5, 80, 80, 8.0),
      ],
      100,
      undefined
    );
    expect(r).toStrictEqual({
      linealidad: [
        { grupoNumero: 2, masNominal: 10, kermaProm: 1, rendimiento: 100, linealidadPct: null },
        { grupoNumero: 3, masNominal: 20, kermaProm: 2, rendimiento: 100, linealidadPct: 0 },
        {
          grupoNumero: 4,
          masNominal: 40,
          kermaProm: 4.1,
          rendimiento: 102.5,
          linealidadPct: 1.2345679012345678,
        },
        {
          grupoNumero: 5,
          masNominal: 80,
          kermaProm: 8,
          rendimiento: 100,
          linealidadPct: 1.2345679012345678,
        },
      ],
      linealidadMaxPct: 1.2345679012345678,
      conformeLin: true,
      repetibilidad: {
        kermasRep: [2, 2.1, 1.9],
        promRep: 2,
        stdRep: 0.10000000000000009,
        cvRep: 5.000000000000004,
      },
      // #268: límite inclusivo con tolerancia de coma flotante (antes No_conforme por 5.000000000000004)
      conformeRep: true,
    });
  });

  it("unidad_kerma ugy normaliza antes de calcular (mismos kermas ×1/1000 → CV 4.999999999999999 pasa)", () => {
    const r = calcularResultado27(
      [...kermas(2, 80, 10, 1000), ...kermas(3, 80, 20, 2000, 2100, 1900)],
      100,
      "ugy"
    );
    expect(r).toStrictEqual({
      linealidad: [
        { grupoNumero: 2, masNominal: 10, kermaProm: 1, rendimiento: 100, linealidadPct: null },
        { grupoNumero: 3, masNominal: 20, kermaProm: 2, rendimiento: 100, linealidadPct: 0 },
      ],
      linealidadMaxPct: 0,
      conformeLin: true,
      repetibilidad: {
        kermasRep: [2, 2.1, 1.9000000000000001],
        promRep: 2,
        stdRep: 0.09999999999999998,
        cvRep: 4.999999999999999,
      },
      conformeRep: true,
    });
  });

  it("repetibilidad CV 5.587 % con un único grupo de linealidad (el grupo 3 sirve a ambas)", () => {
    expect(calcularResultado27(kermas(3, 80, 20, 2.0, 2.0, 2.2), 100, undefined)).toStrictEqual({
      linealidad: [
        {
          grupoNumero: 3,
          masNominal: 20,
          kermaProm: 2.066666666666667,
          rendimiento: 103.33333333333334,
          linealidadPct: null,
        },
      ],
      linealidadMaxPct: 0,
      conformeLin: true,
      repetibilidad: {
        kermasRep: [2, 2, 2.2],
        promRep: 2.066666666666667,
        stdRep: 0.11547005383792526,
        cvRep: 5.587260669577028,
      },
      conformeRep: false,
    });
  });

  it("repetibilidad perfecta (2.0 ×3) sin otros grupos → una sola fila de linealidad, conforme", () => {
    expect(calcularResultado27(kermas(3, 80, 20, 2.0, 2.0, 2.0), 100, undefined)).toStrictEqual({
      linealidad: [
        { grupoNumero: 3, masNominal: 20, kermaProm: 2, rendimiento: 100, linealidadPct: null },
      ],
      linealidadMaxPct: 0,
      conformeLin: true,
      repetibilidad: { kermasRep: [2, 2, 2], promRep: 2, stdRep: 0, cvRep: 0 },
      conformeRep: true,
    });
  });

  it("sin grupo 3 → repetibilidad vacía y conformeRep true; linealidad 20 % entre grupos 2 y 4 → no conforme", () => {
    expect(
      calcularResultado27([...kermas(2, 80, 10, 1.0), ...kermas(4, 80, 20, 3.0)], 100, undefined)
    ).toStrictEqual({
      linealidad: [
        { grupoNumero: 2, masNominal: 10, kermaProm: 1, rendimiento: 100, linealidadPct: null },
        { grupoNumero: 4, masNominal: 20, kermaProm: 3, rendimiento: 150, linealidadPct: 20 },
      ],
      linealidadMaxPct: 20,
      conformeLin: false,
      repetibilidad: { kermasRep: [], promRep: 0, stdRep: 0, cvRep: 0 },
      conformeRep: true,
    });
  });

  it("kV 81 y distancia 120 cm normalizan el rendimiento (140.466… y 154.513…)", () => {
    expect(
      calcularResultado27([...kermas(2, 81, 10, 1.0), ...kermas(3, 81, 20, 2.2)], 120, undefined)
    ).toStrictEqual({
      linealidad: [
        {
          grupoNumero: 2,
          masNominal: 10,
          kermaProm: 1,
          rendimiento: 140.46639231824417,
          linealidadPct: null,
        },
        {
          grupoNumero: 3,
          masNominal: 20,
          kermaProm: 2.2,
          rendimiento: 154.51303155006858,
          linealidadPct: 4.761904761904756,
        },
      ],
      linealidadMaxPct: 4.761904761904756,
      conformeLin: true,
      repetibilidad: { kermasRep: [2.2], promRep: 2.2, stdRep: 0, cvRep: 0 },
      conformeRep: true,
    });
  });

  it("prevRend 0 (primer grupo con kerma 0) → linealidadPct null en el siguiente", () => {
    expect(
      calcularResultado27([...kermas(2, 80, 10, 0), ...kermas(3, 80, 20, 2.0)], 100, undefined)
    ).toStrictEqual({
      linealidad: [
        { grupoNumero: 2, masNominal: 10, kermaProm: 0, rendimiento: 0, linealidadPct: null },
        { grupoNumero: 3, masNominal: 20, kermaProm: 2, rendimiento: 100, linealidadPct: null },
      ],
      linealidadMaxPct: 0,
      conformeLin: true,
      repetibilidad: { kermasRep: [2], promRep: 2, stdRep: 0, cvRep: 0 },
      conformeRep: true,
    });
  });

  it("frontera de linealidad: 9 → 11 mGy da exactamente 10 % (conforme); 1 → 1.2346 da 10.4985 % (no)", () => {
    const lin = (a: number, b: number) => {
      const x = calcularResultado27(
        [...kermas(2, 80, 10, a), ...kermas(4, 80, 10, b)],
        100,
        undefined
      );
      return [x.linealidadMaxPct, x.conformeLin];
    };
    expect(lin(9, 11)).toStrictEqual([10, true]);
    expect(lin(1, 1.2346)).toStrictEqual([10.498523225633214, false]);
    expect(lin(1, 1.2)).toStrictEqual([9.090909090909092, true]);
  });

  it("grupos 1 y 6 no entran a linealidad; sin disparos → resultado vacío conforme", () => {
    const vacio = {
      linealidad: [],
      linealidadMaxPct: 0,
      conformeLin: true,
      repetibilidad: { kermasRep: [], promRep: 0, stdRep: 0, cvRep: 0 },
      conformeRep: true,
    };
    expect(
      calcularResultado27([...kermas(1, 80, 10, 1.0), ...kermas(6, 80, 20, 3.0)], 100, undefined)
    ).toStrictEqual(vacio);
    expect(calcularResultado27([], 100, undefined)).toStrictEqual(vacio);
  });

  it("ignora tipo_medicion distinto de principal (kerma, con_rejilla)", () => {
    const extra = rs({
      tipo_medicion: "kerma",
      grupo_numero: 3,
      toma_numero: 9,
      dosis_medida_mgy: 99,
      mas_nominal: 20,
      kv_nominal: 80,
    });
    expect(
      calcularResultado27([...kermas(3, 80, 20, 2.0, 2.0, 2.2), extra], 100, undefined)
    ).toStrictEqual(calcularResultado27(kermas(3, 80, 20, 2.0, 2.0, 2.2), 100, undefined));
  });

  it("veredicto 2.7 vía evaluarConceptoPrueba: distancia default 100, unidad_kerma del setup", () => {
    const base = [...kermas(2, 80, 10, 1.0), ...kermas(3, 80, 20, 2.0, 2.0, 2.0)];
    expect(ev("2.7", datos({ raysafeMediciones: base }))).toStrictEqual("Conforme");
    // Repetibilidad fuera de 5 % → No_conforme
    expect(ev("2.7", datos({ raysafeMediciones: kermas(3, 80, 20, 2.0, 2.0, 2.2) }))).toStrictEqual(
      "No_conforme"
    );
    // Linealidad 20 % → No_conforme
    expect(
      ev(
        "2.7",
        datos({ raysafeMediciones: [...kermas(2, 80, 10, 1.0), ...kermas(4, 80, 20, 3.0)] })
      )
    ).toStrictEqual("No_conforme");
    // unidad_kerma ugy del setup convierte antes de comparar → Conforme
    expect(
      ev(
        "2.7",
        datos({
          raysafeSetup: rs({ unidad_kerma: "ugy", distancia_foco_sensor_cm: 100 }),
          raysafeMediciones: [...kermas(2, 80, 10, 1000), ...kermas(3, 80, 20, 2000, 2100, 1900)],
        })
      )
    ).toStrictEqual("Conforme");
    // Sin disparos con dosis → pendiente
    expect(
      ev("2.7", datos({ raysafeMediciones: [disparo(2, { kv_nominal: 80, mas_nominal: 10 })] }))
    ).toStrictEqual(undefined);
  });
});

// ─── Dexie (fake-indexeddb): estado por grupo, módulos y concepto general ───

describe("caracterización estado por grupo y concepto general (Dexie)", () => {
  const ok = { sync_status: "synced", last_modified: "x" };
  const borrado = { deleted_at: "2026-01-01T00:00:00Z", ...ok };
  let visitaId: string;
  let equipoId: string;

  beforeEach(async () => {
    await resetTestDb();
    const g = await seedGraph();
    visitaId = g.visita!.id!;
    equipoId = g.equipo.id!;
  });

  const seccion = (codigo: string, over: { incluida?: boolean; concepto?: string | null } = {}) =>
    rs({
      id: `sec-${codigo}`,
      visita_id: visitaId,
      prueba_codigo: codigo,
      orden: 1,
      incluida: true,
      ...ok,
      ...over,
    });

  const medicion21 = (id: string, concepto: string, extra: Record<string, unknown> = {}) =>
    rs({
      id,
      visita_id: visitaId,
      punto_numero: 1,
      ubicacion_descripcion: "p",
      concepto,
      ...ok,
      ...extra,
    });

  const disparosRs = (filas: unknown[]) =>
    (filas as Array<Record<string, unknown>>).map((f, i) => ({
      id: `rs-${i}`,
      visita_id: visitaId,
      ...ok,
      ...f,
    }));

  describe("getEstadoPruebasPorGrupo", () => {
    it("visita vacía sin filas de pre-informe: los 21 códigos del catálogo, 2.8 no cuenta como pendiente", async () => {
      expect(await getEstadoPruebasPorGrupo(visitaId)).toStrictEqual({
        A: { total: 2, pendientes: 2 },
        B: { total: 6, pendientes: 5 },
        E: { total: 5, pendientes: 5 },
        D: { total: 4, pendientes: 4 },
        C: { total: 4, pendientes: 4 },
      });
    });

    it("portátil #187: sin filas de pre-informe el CAE (2.17–2.20) arranca No aplica → grupo C sin pendientes", async () => {
      await db.equipos.update(equipoId, { tipo_instalacion: "portatil" });
      expect(await getEstadoPruebasPorGrupo(visitaId)).toStrictEqual({
        A: { total: 2, pendientes: 2 },
        B: { total: 6, pendientes: 5 },
        E: { total: 5, pendientes: 5 },
        D: { total: 4, pendientes: 4 },
        C: { total: 4, pendientes: 0 },
      });
    });

    it("portátil con fila incluida=true para 2.17: el valor guardado gana al default", async () => {
      await db.equipos.update(equipoId, { tipo_instalacion: "portatil" });
      await db.conv_informe_secciones.add(seccion("2.17", { incluida: true }));
      expect((await getEstadoPruebasPorGrupo(visitaId)).C).toStrictEqual({
        total: 4,
        pendientes: 1,
      });
    });

    it("fijo con fila incluida=false para 2.17: excluida → no pendiente", async () => {
      await db.conv_informe_secciones.add(seccion("2.17", { incluida: false }));
      expect((await getEstadoPruebasPorGrupo(visitaId)).C).toStrictEqual({
        total: 4,
        pendientes: 3,
      });
    });

    it("incluida=false en 2.1 y 2.2 → grupo A sin pendientes (total intacto)", async () => {
      await db.conv_informe_secciones.bulkAdd([
        seccion("2.1", { incluida: false }),
        seccion("2.2", { incluida: false }),
      ]);
      expect((await getEstadoPruebasPorGrupo(visitaId)).A).toStrictEqual({
        total: 2,
        pendientes: 0,
      });
    });

    it("2.8 excluida o incluida no cambia el conteo (sin criterio)", async () => {
      await db.conv_informe_secciones.add(seccion("2.8", { incluida: false }));
      expect((await getEstadoPruebasPorGrupo(visitaId)).B).toStrictEqual({
        total: 6,
        pendientes: 5,
      });
    });

    it("datos de 2.1 y 2.2 resuelven el grupo A; la fila soft-deleted no resuelve", async () => {
      await db.conv_mediciones.add(medicion21("m1", "Conforme"));
      await db.conv_elementos_proteccion.add(
        rs({ id: "e1", visita_id: visitaId, descripcion: "Delantal", ...ok })
      );
      expect((await getEstadoPruebasPorGrupo(visitaId)).A).toStrictEqual({
        total: 2,
        pendientes: 0,
      });

      await resetTestDb();
      const g = await seedGraph();
      visitaId = g.visita!.id!;
      await db.conv_mediciones.add(
        medicion21("m2", "Conforme", { visita_id: visitaId, ...borrado })
      );
      expect((await getEstadoPruebasPorGrupo(visitaId)).A).toStrictEqual({
        total: 2,
        pendientes: 2,
      });
    });

    it("2.4 con datos de RaySafe resuelve su pendiente en el grupo B", async () => {
      await db.conv_raysafe_mediciones.bulkAdd(
        disparosRs(tiempos(1, 0.2, 0.2, 0.2, 0.23)) as never
      );
      expect((await getEstadoPruebasPorGrupo(visitaId)).B).toStrictEqual({
        total: 6,
        pendientes: 4,
      });
    });
  });

  describe("CONVENCIONAL_PACKAGE.estadoPruebasPorModulo", () => {
    it("renombra grupo A..E → grupo-a..grupo-e con el mismo estado", async () => {
      expect(await CONVENCIONAL_PACKAGE.estadoPruebasPorModulo!(visitaId)).toStrictEqual({
        "grupo-a": { total: 2, pendientes: 2 },
        "grupo-b": { total: 6, pendientes: 5 },
        "grupo-e": { total: 5, pendientes: 5 },
        "grupo-d": { total: 4, pendientes: 4 },
        "grupo-c": { total: 4, pendientes: 4 },
      });
    });

    it("refleja portátil (grupo-c sin pendientes) y datos capturados (grupo-a)", async () => {
      await db.equipos.update(equipoId, { tipo_instalacion: "portatil" });
      await db.conv_mediciones.add(medicion21("m1", "No_conforme"));
      const estado = await CONVENCIONAL_PACKAGE.estadoPruebasPorModulo!(visitaId);
      expect(estado["grupo-c"]).toStrictEqual({ total: 4, pendientes: 0 });
      expect(estado["grupo-a"]).toStrictEqual({ total: 2, pendientes: 1 });
    });

    it("#190: parametros_consola del equipo sin tiempo cambia el veredicto 2.4 (cargarTablasConv lo lee)", async () => {
      await db.conv_raysafe_mediciones.bulkAdd(disparosRs(tiempos(1, 0.2, 0.3, 0.3, 0.3)) as never);
      await db.conv_informe_secciones.add(seccion("2.4"));
      const sinChecklist = await CONVENCIONAL_PACKAGE.evaluarConceptoGeneral!(visitaId);
      expect(sinChecklist).toBe("NO_FAVORABLE");
      await db.equipos.update(equipoId, { parametros_consola: ["kv", "ma"] });
      expect(await CONVENCIONAL_PACKAGE.evaluarConceptoGeneral!(visitaId)).toBe("FAVORABLE");
    });
  });

  describe("evaluarConceptoGeneral", () => {
    it("sin filas de pre-informe → FAVORABLE (solo recorre conv_informe_secciones)", async () => {
      expect(await CONVENCIONAL_PACKAGE.evaluarConceptoGeneral!(visitaId)).toBe("FAVORABLE");
      await db.conv_mediciones.add(medicion21("m1", "No_conforme"));
      expect(await CONVENCIONAL_PACKAGE.evaluarConceptoGeneral!(visitaId)).toBe("FAVORABLE");
    });

    it("sección 2.1 con un punto No_conforme → NO_FAVORABLE", async () => {
      await db.conv_informe_secciones.add(seccion("2.1"));
      await db.conv_mediciones.bulkAdd([
        medicion21("m1", "Conforme"),
        { ...medicion21("m2", "No_conforme"), punto_numero: 2 },
      ]);
      expect(await CONVENCIONAL_PACKAGE.evaluarConceptoGeneral!(visitaId)).toBe("NO_FAVORABLE");
    });

    it("sección 2.1 todo Conforme, pendientes y No_aplica no fallan → FAVORABLE", async () => {
      await db.conv_informe_secciones.bulkAdd([
        seccion("2.1"),
        seccion("2.2"),
        seccion("2.12", { incluida: false }),
      ]);
      await db.conv_mediciones.add(medicion21("m1", "Conforme"));
      expect(await CONVENCIONAL_PACKAGE.evaluarConceptoGeneral!(visitaId)).toBe("FAVORABLE");
    });

    // #267 (decisión de física): la no ejecutada pasa de NO_FAVORABLE a CONDICIONADO.
    it("override No_favorable_no_ejecutada → CONDICIONADO aunque no haya datos", async () => {
      await db.conv_informe_secciones.add(
        seccion("2.5", { concepto: "No_favorable_no_ejecutada" })
      );
      expect(await CONVENCIONAL_PACKAGE.evaluarConceptoGeneral!(visitaId)).toBe("CONDICIONADO");
    });

    it("sección excluida (incluida=false) con datos No_conforme → FAVORABLE (No aplica)", async () => {
      await db.conv_informe_secciones.add(seccion("2.1", { incluida: false }));
      await db.conv_mediciones.add(medicion21("m1", "No_conforme"));
      expect(await CONVENCIONAL_PACKAGE.evaluarConceptoGeneral!(visitaId)).toBe("FAVORABLE");
    });

    it("la medición soft-deleted No_conforme no hace NO_FAVORABLE", async () => {
      await db.conv_informe_secciones.add(seccion("2.1"));
      await db.conv_mediciones.add(medicion21("m1", "No_conforme", borrado));
      expect(await CONVENCIONAL_PACKAGE.evaluarConceptoGeneral!(visitaId)).toBe("FAVORABLE");
    });

    it("RaySafe 2.5 fuera de tolerancia en una sección incluida → NO_FAVORABLE", async () => {
      await db.conv_informe_secciones.add(seccion("2.5"));
      await db.conv_raysafe_mediciones.bulkAdd(disparosRs(kvs(1, 100, 94, 100, 106)) as never);
      expect(await CONVENCIONAL_PACKAGE.evaluarConceptoGeneral!(visitaId)).toBe("NO_FAVORABLE");
    });
  });
});
