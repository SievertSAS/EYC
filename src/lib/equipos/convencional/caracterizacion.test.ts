import { describe, it, expect } from "vitest";
import {
  evaluarConceptoPrueba,
  conceptoEfectivoSeccion,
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
