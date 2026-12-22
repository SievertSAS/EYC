import { describe, it, expect } from "vitest";
import {
  evaluarConceptoPrueba,
  tieneCriterio,
  detalle213,
  conceptoEfectivoSeccion,
  esConceptoReferencia,
  motivoNoAplicaAutomatico,
  reglaNoAplicaAutomatica,
  seccionAplica,
  incluidaPorDefecto,
  rendimiento27,
  calcularResultado24,
  exactitudTiempoAplica,
  calcularResultado25,
  calcularResultado26,
  calcularResultado27,
  calcularResultado221,
  calcularResultado28,
} from "./evaluacion";
import type { DatosEvalConv } from "./evaluacion";

// evaluacion.ts es la ÚNICA fuente de verdad de "Conforme / No_conforme".
// Estos tests cubren los 20 evaluadores: pendiente (sin datos), un caso
// Conforme y uno No_conforme, y el hallazgo #13 (datos incompletos →
// "Conforme" falso). Los PIN marcados con BUG #13 fijan comportamiento que
// se revisa prueba por prueba en un issue aparte.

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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rs = (o: any) => o; // helper de tipado laxo para filas conv_*

describe("evaluacion — sin datos, todo pendiente (undefined)", () => {
  it("cada código con criterio devuelve undefined con DatosEvalConv vacío", () => {
    for (let i = 1; i <= 21; i++) {
      const c = `2.${i}`;
      if (!tieneCriterio(c)) continue;
      expect(ev(c, datos()), c).toBeUndefined();
    }
  });

  it("2.8 nunca tiene criterio", () => {
    expect(tieneCriterio("2.8")).toBe(false);
    expect(ev("2.8", datos())).toBeUndefined();
  });
});

// ─── 2.1 / 2.2 rollups ───

describe("2.1 — levantamiento (rollup de concepto por punto)", () => {
  it("todos Conforme → Conforme", () => {
    expect(ev("2.1", datos({ mediciones: [rs({ concepto: "Conforme" })] }))).toBe("Conforme");
  });
  it("un No_conforme → No_conforme", () => {
    expect(
      ev(
        "2.1",
        datos({ mediciones: [rs({ concepto: "Conforme" }), rs({ concepto: "No_conforme" })] })
      )
    ).toBe("No_conforme");
  });
});

describe("2.2 — inspección + elementos (rollup)", () => {
  it("sin nada iniciado → undefined", () => {
    expect(ev("2.2", datos({ inspeccion: [rs({ concepto: null })] }))).toBeUndefined();
  });
  it("inspección Conforme → Conforme", () => {
    expect(ev("2.2", datos({ inspeccion: [rs({ concepto: "Conforme" })] }))).toBe("Conforme");
  });
  it("un elemento No_conforme → No_conforme", () => {
    expect(ev("2.2", datos({ elementos: [rs({ concepto: "No_conforme" })] }))).toBe("No_conforme");
  });
});

// ─── 2.3 colimación ───

describe("2.3 — colimación", () => {
  it("dentro de tolerancia + esfera centrada → Conforme", () => {
    expect(
      ev(
        "2.3",
        datos({
          colimacion: rs({
            sid_cm: 100,
            anodo_nominal: 10,
            anodo_medido: 10,
            catodo_nominal: 10,
            catodo_medido: 10,
            izquierda_nominal: 10,
            izquierda_medido: 10,
            derecha_nominal: 10,
            derecha_medido: 10,
            posicion_esfera: "Centro",
          }),
        })
      )
    ).toBe("Conforme");
  });
  it("desviación grande → No_conforme", () => {
    expect(
      ev(
        "2.3",
        datos({
          colimacion: rs({
            sid_cm: 100,
            anodo_nominal: 10,
            anodo_medido: 20,
            posicion_esfera: "Centro",
          }),
        })
      )
    ).toBe("No_conforme");
  });
});

// ─── 2.4 / 2.5 RaySafe por grupo nominal ───

const shot = (over: Record<string, unknown>) =>
  rs({ tipo_medicion: "principal", grupo_numero: 1, ...over });

describe("2.4 — tiempo (desv ≤10%, CV ≤10%)", () => {
  it("2 disparos exactos → Conforme", () => {
    expect(
      ev(
        "2.4",
        datos({
          raysafeMediciones: [
            shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.1 }),
            shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.1 }),
          ],
        })
      )
    ).toBe("Conforme");
  });
  it("desviación >10% → No_conforme", () => {
    expect(
      ev(
        "2.4",
        datos({
          raysafeMediciones: [
            shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.2 }),
            shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.2 }),
          ],
        })
      )
    ).toBe("No_conforme");
  });

  it("PIN BUG #13 — un solo disparo por grupo: CV=0 pasa el criterio de repetibilidad", () => {
    // Con n=1 en el grupo, cvPct=0 <= 10 → el criterio de repetibilidad no
    // discrimina nada. Se revisa prueba por prueba (issue).
    expect(
      ev(
        "2.4",
        datos({ raysafeMediciones: [shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.1 })] })
      )
    ).toBe("Conforme");
  });

  // #190: sin tiempo nominal en la consola la exactitud "No aplica" y la
  // repetibilidad (CV) decide sola el concepto.
  const desviados = [
    shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.2 }),
    shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.2 }),
  ];
  const inestables = [
    shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.1 }),
    shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.2 }),
  ];

  it("consola con tiempo (o sin checklist) → la desviación sigue contando", () => {
    expect(ev("2.4", datos({ raysafeMediciones: desviados, parametros_consola: null }))).toBe(
      "No_conforme"
    );
    expect(
      ev("2.4", datos({ raysafeMediciones: desviados, parametros_consola: ["kv", "tiempo"] }))
    ).toBe("No_conforme");
  });

  it("consola sin tiempo: desviación >10% pero CV ≤10% → Conforme (exactitud no aplica)", () => {
    expect(
      ev("2.4", datos({ raysafeMediciones: desviados, parametros_consola: ["kv", "mas"] }))
    ).toBe("Conforme");
  });

  it("consola sin tiempo: CV >10% → No_conforme (la repetibilidad se evalúa normal)", () => {
    expect(
      ev("2.4", datos({ raysafeMediciones: inestables, parametros_consola: ["kv", "mas"] }))
    ).toBe("No_conforme");
  });
});

describe("2.5 — kV (desv ≤10%, CV ≤5%)", () => {
  it("2 disparos exactos → Conforme", () => {
    expect(
      ev(
        "2.5",
        datos({
          raysafeMediciones: [
            shot({ kv_nominal: 80, kv_medido: 80 }),
            shot({ kv_nominal: 80, kv_medido: 80 }),
          ],
        })
      )
    ).toBe("Conforme");
  });
});

// ─── 2.6 CHR ───

describe("2.6 — capa hemirreductora", () => {
  it("CHR promedio ≥ mínimo por kV → Conforme", () => {
    expect(
      ev("2.6", datos({ raysafeMediciones: [shot({ kv_nominal: 80, chr_medido_mmal: 3.0 })] }))
    ).toBe("Conforme");
  });
  it("CHR bajo el mínimo → No_conforme", () => {
    expect(
      ev("2.6", datos({ raysafeMediciones: [shot({ kv_nominal: 80, chr_medido_mmal: 1.0 })] }))
    ).toBe("No_conforme");
  });

  // La consola de campo rara vez programa un múltiplo exacto de 10kV (ver
  // retroalimentación física, visita CONV 1365): la tabla de referencia debe
  // aplicarse por el escalón inferior más cercano, no por coincidencia exacta.
  it("kv_nominal=81 (sin escalón exacto) usa el mínimo del escalón 80 → Conforme", () => {
    expect(
      ev("2.6", datos({ raysafeMediciones: [shot({ kv_nominal: 81, chr_medido_mmal: 3.2 })] }))
    ).toBe("Conforme");
  });
  it("kv_nominal=99 usa el mínimo del escalón 90, CHR insuficiente → No_conforme", () => {
    expect(
      ev("2.6", datos({ raysafeMediciones: [shot({ kv_nominal: 99, chr_medido_mmal: 2.4 })] }))
    ).toBe("No_conforme");
  });
  it("kv_nominal=120 (escalón agregado tras retroalimentación física) → Conforme", () => {
    expect(
      ev("2.6", datos({ raysafeMediciones: [shot({ kv_nominal: 120, chr_medido_mmal: 3.3 })] }))
    ).toBe("Conforme");
  });
  it("kv_nominal por debajo del escalón más bajo (sin referencia) → Pendiente", () => {
    expect(
      ev("2.6", datos({ raysafeMediciones: [shot({ kv_nominal: 50, chr_medido_mmal: 1.5 })] }))
    ).toBeUndefined();
  });
});

// ─── 2.7 Rendimiento, repetibilidad y linealidad ───
// Datos reales de la plantilla de referencia del físico (visita CONV 1365,
// CLIN SOMER RIONEGRO): la consola de campo no permite programar 80kV
// exacto, el valor más cercano fue 81kV. El rendimiento esperado (corregido
// por distancia y kV) fue verificado contra la hoja de cálculo del físico.

const shotRend27 = (grupo: number, mas: number, dosis: number) =>
  rs({
    tipo_medicion: "principal",
    grupo_numero: grupo,
    kv_nominal: 81,
    mas_nominal: mas,
    dosis_medida_mgy: dosis,
  });

describe("2.7 — rendimiento, repetibilidad y linealidad", () => {
  it("sin ninguna medición principal → Pendiente (undefined)", () => {
    expect(ev("2.7", datos({ raysafeMediciones: [] }))).toBeUndefined();
  });

  it("kV nominal 81 (no 80 exacto) con distancia 100cm → sí evalúa y da Conforme", () => {
    // Grupo 2 (mAs=5), grupo 3 (mAs=10, x3 tomas = repetibilidad), grupo 4
    // (mAs=12.5), grupo 5 (mAs=16) — valores de dosis promedio tomados de la
    // plantilla real del físico.
    expect(
      ev(
        "2.7",
        datos({
          raysafeSetup: rs({ distancia_foco_sensor_cm: 100 }),
          raysafeMediciones: [
            shotRend27(2, 5, 0.2638666667),
            shotRend27(3, 10, 0.53),
            shotRend27(3, 10, 0.5296),
            shotRend27(3, 10, 0.5299),
            shotRend27(4, 12.5, 0.6627333333),
            shotRend27(5, 16, 0.8477333333),
          ],
        })
      )
    ).toBe("Conforme");
  });

  it("filtro viejo (kv_nominal === 80 exacto) dejaba este mismo caso en Pendiente — regresión", () => {
    // Antes del fix, evaluar27 exigía kv_nominal === 80 exacto; con 81kV
    // (lo único que la consola permitía) el array quedaba vacío y la
    // prueba nunca se evaluaba, aunque hubiera datos válidos.
    const datosReales = datos({
      raysafeSetup: rs({ distancia_foco_sensor_cm: 100 }),
      raysafeMediciones: [
        shotRend27(2, 5, 0.2638666667),
        shotRend27(3, 10, 0.53),
        shotRend27(3, 10, 0.5296),
        shotRend27(3, 10, 0.5299),
      ],
    });
    expect(ev("2.7", datosReales)).not.toBeUndefined();
  });

  it("repetibilidad CV > 5% → No_conforme", () => {
    expect(
      ev(
        "2.7",
        datos({
          raysafeMediciones: [
            shotRend27(3, 10, 0.4),
            shotRend27(3, 10, 0.5),
            shotRend27(3, 10, 0.6),
          ],
        })
      )
    ).toBe("No_conforme");
  });

  it("linealidad entre grupos > 10% → No_conforme", () => {
    expect(
      ev(
        "2.7",
        datos({
          raysafeMediciones: [
            shotRend27(2, 5, 0.25),
            shotRend27(4, 12.5, 0.8), // rendimiento muy distinto al de grupo 2
          ],
        })
      )
    ).toBe("No_conforme");
  });
});

describe("calcularResultado24/25/26 — valores intermedios por grupo", () => {
  it("calcularResultado24 expone prom/desv%/std/cv% por grupo, no solo el veredicto", () => {
    const r = calcularResultado24([
      shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.1 }),
      shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.1 }),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ tiempoNominal: 0.1, tiempoProm: 0.1, desvPct: 0, conforme: true });
  });

  it("calcularResultado24 separa exactitud y repetibilidad por grupo (#190)", () => {
    const desviados = [
      shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.2 }),
      shot({ tiempo_nominal_s: 0.1, tiempo_medido_s: 0.2 }),
    ];
    // Con tiempo nominal visible: exactitud evaluada (y fallida).
    expect(calcularResultado24(desviados)[0]).toMatchObject({
      tiempoNominal: 0.1,
      conformeExactitud: false,
      conformeRepetibilidad: true,
      conforme: false,
    });
    // Sin tiempo en la consola: exactitud null (no aplica); el agrupamiento
    // por tiempo nominal y la desviación calculada se mantienen.
    const [g] = calcularResultado24(desviados, ["kv", "mas"]);
    expect(g.tiempoNominal).toBe(0.1);
    expect(g.desvPct).toBeCloseTo(100, 5);
    expect(g).toMatchObject({
      conformeExactitud: null,
      conformeRepetibilidad: true,
      conforme: true,
    });
  });

  it("exactitudTiempoAplica: solo false si la consola tiene checklist sin tiempo", () => {
    expect(exactitudTiempoAplica(null)).toBe(true);
    expect(exactitudTiempoAplica(undefined)).toBe(true);
    expect(exactitudTiempoAplica([])).toBe(true);
    expect(exactitudTiempoAplica(["tiempo"])).toBe(true);
    expect(exactitudTiempoAplica(["kv", "mas"])).toBe(false);
  });

  it("calcularResultado25 ídem para kV, No_conforme si la desviación supera el 10%", () => {
    const r = calcularResultado25([
      shot({ kv_nominal: 80, kv_medido: 89 }),
      shot({ kv_nominal: 80, kv_medido: 89 }),
    ]);
    expect(r).toHaveLength(1);
    expect(r[0].desvPct).toBeCloseTo(11.25, 2);
    expect(r[0].conforme).toBe(false);
  });

  it("calcularResultado26 usa chrMinimaParaKv por escalón, no coincidencia exacta", () => {
    const r = calcularResultado26([shot({ kv_nominal: 81, chr_medido_mmal: 3.2 })]);
    expect(r).toEqual([
      { grupoNumero: 1, kvNominal: 81, chrProm: 3.2, chrMin: 2.3, conforme: true },
    ]);
  });
});

describe("rendimiento27 — corrección por distancia y kV", () => {
  it("distancia distinta de 100cm escala el rendimiento por (distancia/100)²", () => {
    const a100 = rendimiento27(0.5, 10, 100, 80);
    const a90 = rendimiento27(0.5, 10, 90, 80);
    expect(a90 / a100).toBeCloseTo((90 / 100) ** 2, 6);
  });

  it("kV nominal distinto de 80 escala el rendimiento por (80/kV)²", () => {
    const a80 = rendimiento27(0.5, 10, 100, 80);
    const a60 = rendimiento27(0.5, 10, 100, 60);
    expect(a60 / a80).toBeCloseTo((80 / 60) ** 2, 6);
  });

  it("reproduce el valor de referencia de la plantilla del físico (grupo 2: mAs=5, kV=81)", () => {
    expect(rendimiento27(0.2638666667, 5, 100, 81)).toBeCloseTo(51.47833156, 2);
  });
});

describe("calcularResultado27 — normaliza por unidad_kerma antes de calcular (#113)", () => {
  // El instrumento puede reportar en una unidad distinta a mGy; si no se
  // normaliza, el rendimiento (y por lo tanto el veredicto de linealidad)
  // puede salir hasta 10x/1000x mal. cGy = 10x mGy.
  it("mismos valores físicos en cGy dan el mismo rendimiento que en mGy", () => {
    const enMgy = calcularResultado27(
      [shotRend27(2, 5, 0.2638666667), shotRend27(4, 12.5, 0.6627333333)],
      100,
      "mgy"
    );
    const enCgy = calcularResultado27(
      [shotRend27(2, 5, 0.02638666667), shotRend27(4, 12.5, 0.06627333333)],
      100,
      "cgy"
    );
    expect(enCgy.linealidad[0].rendimiento).toBeCloseTo(enMgy.linealidad[0].rendimiento, 6);
    expect(enCgy.linealidadMaxPct).toBeCloseTo(enMgy.linealidadMaxPct, 6);
  });

  it("la repetibilidad (CV%) también se normaliza por unidad", () => {
    const enMgy = calcularResultado27(
      [shotRend27(3, 10, 0.4), shotRend27(3, 10, 0.5), shotRend27(3, 10, 0.6)],
      100,
      "mgy"
    );
    const enCgy = calcularResultado27(
      [shotRend27(3, 10, 0.04), shotRend27(3, 10, 0.05), shotRend27(3, 10, 0.06)],
      100,
      "cgy"
    );
    expect(enCgy.repetibilidad.cvRep).toBeCloseTo(enMgy.repetibilidad.cvRep, 6);
    expect(enCgy.conformeRep).toBe(enMgy.conformeRep);
  });
});

describe("calcularResultado221/28 — valores intermedios", () => {
  it("calcularResultado221 expone diferencia y conforme por programa clínico", () => {
    const r = calcularResultado221(
      [
        rs({
          tipo_medicion: "sin_rejilla",
          programa_clinico: "Tórax AP",
          kv_nominal: 90,
          mas_nominal: 5,
          dosis_medida_mgy: 0.319,
          dosis_base_mgy: 0.319,
        }),
      ],
      rs({})
    );
    expect(r.hayBase).toBe(true);
    expect(r.filas).toEqual([
      expect.objectContaining({ programa: "Tórax AP", diferencia: 0, conforme: true }),
    ]);
  });

  it("calcularResultado28 no incluye campo conforme (2.8 no tiene criterio)", () => {
    const r = calcularResultado28(
      [
        rs({
          tipo_medicion: "kerma",
          toma_numero: 1,
          kv_nominal: 80,
          mas_nominal: 10,
          dosis_medida_mgy: 0.5,
          dap_nominal: 100,
          ancho_irradiacion_cm: 20,
          largo_irradiacion_cm: 20,
        }),
      ],
      rs({})
    );
    expect(r).toHaveLength(1);
    expect(r[0]).not.toHaveProperty("conforme");
    expect(r[0].factorCorreccion).not.toBeNull();
  });

  it("calcularResultado28 sin DAP del equipo (no aplica) → sin DAP nominal ni factor", () => {
    const r = calcularResultado28(
      [
        rs({
          tipo_medicion: "kerma",
          toma_numero: 1,
          kv_nominal: 80,
          mas_nominal: 10,
          dosis_medida_mgy: 0.5,
          dap_nominal: 100,
          ancho_irradiacion_cm: 20,
          largo_irradiacion_cm: 20,
        }),
      ],
      { visita_id: "v1", unidad_dap: "no_aplica" }
    );
    expect(r[0].dapNominal).toBeNull();
    expect(r[0].factorCorreccion).toBeNull();
  });

  it("calcularResultado28 con DAP del panel en dGy·cm² → factor cercano a 1, no ×10", () => {
    // Caso reportado en campo: 0,064 dGy·cm² = 6,4 mGy·cm². d1 = d2 para
    // aislar la conversión de unidades de la corrección por distancia.
    const r = calcularResultado28(
      [
        rs({
          tipo_medicion: "kerma",
          toma_numero: 27,
          dosis_medida_mgy: 0.02572,
          dap_nominal: 0.064,
          ancho_irradiacion_cm: 17,
          largo_irradiacion_cm: 13,
          distancia_foco_sensor_cm: 100,
          distancia_foco_detector_cm: 100,
        }),
      ],
      { visita_id: "v1", unidad_dap: "dgy_cm2", unidad_kerma: "mgy" }
    );
    expect(r[0].dapNominal).toBeCloseTo(6.4, 10);
    expect(r[0].dapEstimado).toBeCloseTo(5.68412, 5);
    expect(r[0].factorCorreccion).toBeCloseTo(0.888, 3);
  });
});

// ─── 2.9 / 2.10 DDI/EI ───

describe("2.9 — DDI/EI desviación vs base ≤ ±20%", () => {
  it("dentro de ±20% → Conforme", () => {
    expect(
      ev("2.9", datos({ ddiMediciones: [rs({ grupo: 1, toma_numero: 1, ei: 100, ei_base: 100 })] }))
    ).toBe("Conforme");
  });
  it(">20% → No_conforme", () => {
    expect(
      ev("2.9", datos({ ddiMediciones: [rs({ grupo: 1, toma_numero: 1, ei: 200, ei_base: 100 })] }))
    ).toBe("No_conforme");
  });
  it("#111: sin D.I./TEI (equipo no los reporta) → evalúa solo con EI, sin romperse", () => {
    expect(
      ev("2.9", datos({ ddiMediciones: [rs({ grupo: 1, toma_numero: 1, ei: 110, ei_base: 100 })] }))
    ).toBe("Conforme");
  });
});

describe("2.10 — DDI/EI CV ≤ 20% (necesita ≥2)", () => {
  it("una sola medición → undefined (no evalúa CV con n<2)", () => {
    expect(ev("2.10", datos({ ddiMediciones: [rs({ grupo: 1, ei: 100 })] }))).toBeUndefined();
  });
  it("2 mediciones iguales → Conforme", () => {
    expect(
      ev("2.10", datos({ ddiMediciones: [rs({ grupo: 1, ei: 100 }), rs({ grupo: 1, ei: 100 })] }))
    ).toBe("Conforme");
  });
});

// ─── 2.12 resolución, 2.13 bajo contraste ───

describe("2.12 — resolución ≥ 2.4 pl/mm", () => {
  it("2.5 → Conforme; 2.0 → No_conforme", () => {
    expect(ev("2.12", datos({ resolucion: rs({ pares_lineas_plmm: 2.5 }) }))).toBe("Conforme");
    expect(ev("2.12", datos({ resolucion: rs({ pares_lineas_plmm: 2.0 }) }))).toBe("No_conforme");
  });
});

describe("2.13 — bajo contraste (detalle213)", () => {
  it("detalle213 sin datos → undefined", () => {
    expect(detalle213({})).toBeUndefined();
  });
  it(">3 niveles visibles → Conforme", () => {
    const bc = rs({
      contraste_9_4: true,
      contraste_8_0: true,
      contraste_5_6: true,
      contraste_4_0: true,
    });
    expect(ev("2.13", datos({ bajoContraste: bc }))).toBe("Conforme");
    expect(detalle213({ bajoContraste: bc })?.visibles).toBe(4);
  });
  it("≤3 y sin alcanzar umbral bajo → No_conforme", () => {
    const bc = rs({ contraste_9_4: true, contraste_8_0: true });
    expect(ev("2.13", datos({ bajoContraste: bc }))).toBe("No_conforme");
  });
  it("masas: las 4 masas (8/6/4/2 mm) visibles → Conforme", () => {
    const bc = rs({ formato: "masas", masa_1: true, masa_2: true, masa_3: true, masa_4: true });
    expect(ev("2.13", datos({ bajoContraste: bc }))).toBe("Conforme");
    expect(detalle213({ bajoContraste: bc })?.visibles).toBe(4);
  });
  it("masas: 3 masas visibles (≥3) → Conforme", () => {
    const bc = rs({ formato: "masas", masa_1: true, masa_2: true, masa_3: true });
    expect(ev("2.13", datos({ bajoContraste: bc }))).toBe("Conforme");
  });
  it("masas: 2 masas visibles → No_conforme", () => {
    const bc = rs({ formato: "masas", masa_1: true, masa_2: true });
    expect(ev("2.13", datos({ bajoContraste: bc }))).toBe("No_conforme");
  });
  it("contraste: 3 niveles altos sin umbral bajo sigue siendo No_conforme (>3)", () => {
    const bc = rs({ contraste_9_4: true, contraste_8_0: true, contraste_5_6: true });
    expect(ev("2.13", datos({ bajoContraste: bc }))).toBe("No_conforme");
  });
  it("masas: ignora los slots legacy masa_5..masa_8 (placeholders sin masa real)", () => {
    const bc = rs({
      formato: "masas",
      masa_1: true,
      masa_2: true,
      masa_5: true,
      masa_6: true,
      masa_7: true,
      masa_8: true,
    });
    expect(detalle213({ bajoContraste: bc })?.visibles).toBe(2);
    expect(ev("2.13", datos({ bajoContraste: bc }))).toBe("No_conforme");
  });
});

// ─── 2.15 uniformidad CR ───

describe("2.15 — uniformidad IP CR: CV(EI) ≤ 10% (necesita ≥2)", () => {
  it("n<2 → undefined", () => {
    expect(ev("2.15", datos({ uniformidadCr: [rs({ ei: 100 })] }))).toBeUndefined();
  });
  it("2 EI iguales → Conforme", () => {
    expect(ev("2.15", datos({ uniformidadCr: [rs({ ei: 100 }), rs({ ei: 100 })] }))).toBe(
      "Conforme"
    );
  });
});

// ─── #116: sistema_adquisicion (DR/CR) → tolerancia 2.11 y aplicabilidad 2.14/2.15 ───

describe("#116 — sistema_adquisicion determina tolerancia 2.11 y aplicabilidad 2.14/2.15", () => {
  const detector11 = (over: Record<string, unknown> = {}) =>
    rs({ roi_0_vmp_ac: 100, roi_1_vmp_ac: 106, ...over });

  it("Digital (DR): tolerancia 2.11 = 5% -- 6% de desviación es No_conforme", () => {
    expect(
      ev(
        "2.11",
        datos({
          uniformidadDetector: [detector11()],
          sistema_adquisicion: "Digital",
        })
      )
    ).toBe("No_conforme");
  });

  it("Digitalizado (CR): tolerancia 2.11 = 10% -- 6% de desviación es Conforme", () => {
    expect(
      ev(
        "2.11",
        datos({
          uniformidadDetector: [detector11()],
          sistema_adquisicion: "Digitalizado",
        })
      )
    ).toBe("Conforme");
  });

  it("sistema_adquisicion no reconocido u undefined: mantiene el default de 15%", () => {
    expect(
      ev(
        "2.11",
        datos({
          uniformidadDetector: [detector11()],
          sistema_adquisicion: "Análogo: Revelado manual",
        })
      )
    ).toBe("Conforme");
    expect(ev("2.11", datos({ uniformidadDetector: [detector11()] }))).toBe("Conforme");
  });

  it("tolerancia_pct manual siempre gana sobre el default por sistema", () => {
    expect(
      ev(
        "2.11",
        datos({
          uniformidadDetector: [detector11({ tolerancia_pct: 3 })],
          sistema_adquisicion: "Digitalizado",
        })
      )
    ).toBe("No_conforme");
  });

  it("2.14 con sistema Digital (DR) → No_aplica, aunque haya datos de cassettes", () => {
    expect(
      ev(
        "2.14",
        datos({
          cassettes: [rs({ concepto: "No_conforme" })],
          sistema_adquisicion: "Digital",
        })
      )
    ).toBe("No_aplica");
  });

  it("2.14 con sistema Digitalizado (CR) → evalúa normalmente", () => {
    expect(
      ev(
        "2.14",
        datos({
          cassettes: [rs({ concepto: "Conforme" })],
          sistema_adquisicion: "Digitalizado",
        })
      )
    ).toBe("Conforme");
  });

  it("2.15 con sistema Digital (DR) → No_aplica, aunque haya datos de uniformidad", () => {
    expect(
      ev(
        "2.15",
        datos({
          uniformidadCr: [rs({ ei: 100 }), rs({ ei: 100 })],
          sistema_adquisicion: "Digital",
        })
      )
    ).toBe("No_aplica");
  });

  it("2.15 con sistema_adquisicion no reconocido → evalúa normalmente (comportamiento actual)", () => {
    expect(
      ev(
        "2.15",
        datos({
          uniformidadCr: [rs({ ei: 100 }), rs({ ei: 100 })],
          sistema_adquisicion: "No Aplica",
        })
      )
    ).toBe("Conforme");
  });
});

// ─── #13: 2.16-2.21 con setup/base pero SIN mediciones → undefined (fix) ───

describe("#13 — base/setup presente pero mediciones incompletas → undefined (no 'Conforme')", () => {
  it("2.16 MTF: base pero sin desviación comparable → undefined", () => {
    expect(
      ev("2.16", datos({ mtf: rs({ mtf50_horizontal: 5, mtf50_base_vertical: 5 }) }))
    ).toBeUndefined();
  });

  it("2.17 CAE sensibilidad: base pero toma 9 sin valores → undefined", () => {
    expect(
      ev(
        "2.17",
        datos({
          caeSetup: rs({ mas_base_217: 10 }),
          caeMediciones: [rs({ toma_numero: 9, carga_mas: null, ei: null, di: null })],
        })
      )
    ).toBeUndefined();
  });

  it("2.18 CAE consistencia: tomas presentes pero sin valores → undefined", () => {
    expect(
      ev("2.18", datos({ caeMediciones: [rs({ toma_numero: 2, carga_mas: null, ei: null })] }))
    ).toBeUndefined();
  });

  it("2.19 CAE repetibilidad: ≥2 tomas pero sin valores → undefined", () => {
    expect(
      ev(
        "2.19",
        datos({
          caeMediciones: [
            rs({ toma_numero: 9, carga_mas: null, ei: null }),
            rs({ toma_numero: 10, carga_mas: null, ei: null }),
          ],
        })
      )
    ).toBeUndefined();
  });

  it("2.20 CAE compensación: base pero sin tomas comparables → undefined", () => {
    expect(ev("2.20", datos({ caeSetup: rs({ mas_base_60kv: 10 }) }))).toBeUndefined();
  });

  it("2.21 dosis: base pero sin dosis medida → undefined", () => {
    expect(
      ev(
        "2.21",
        datos({
          raysafeMediciones: [
            rs({ tipo_medicion: "sin_rejilla", dosis_base_mgy: 0.5, dosis_medida_mgy: null }),
          ],
        })
      )
    ).toBeUndefined();
  });
});

// ─── PIN: "primera medición = línea base" (semántica a revisar, issue) ───

describe("PIN — sin línea base previa (a revisar prueba por prueba, issue)", () => {
  it("2.16 MTF sin base → 'Conforme' (comportamiento actual)", () => {
    expect(ev("2.16", datos({ mtf: rs({ mtf50_horizontal: 5 }) }))).toBe("Conforme");
  });
});

// ─── #113: conversión de unidad de Kerma en 2.21 (umbral absoluto, no razón) ───

describe("2.21 — normaliza dosis_medida_mgy con unidad_kerma antes de comparar contra la base", () => {
  it("unidad_kerma=ugy: 5000 µGy (= 5 mGy) vs base 5 mGy → Conforme tras normalizar", () => {
    expect(
      ev(
        "2.21",
        datos({
          raysafeSetup: rs({ unidad_kerma: "ugy" }),
          raysafeMediciones: [
            rs({ tipo_medicion: "sin_rejilla", dosis_medida_mgy: 5000, dosis_base_mgy: 5 }),
          ],
        })
      )
    ).toBe("Conforme");
  });

  it("sin normalizar, el mismo caso daría 'No_conforme' — confirma que la conversión es necesaria", () => {
    expect(
      ev(
        "2.21",
        datos({
          raysafeMediciones: [
            rs({ tipo_medicion: "sin_rejilla", dosis_medida_mgy: 5000, dosis_base_mgy: 5 }),
          ],
        })
      )
    ).toBe("No_conforme");
  });

  it("sin unidad_kerma configurada (mgy por defecto) → comportamiento actual sin cambios", () => {
    expect(
      ev(
        "2.21",
        datos({
          raysafeMediciones: [
            rs({ tipo_medicion: "sin_rejilla", dosis_medida_mgy: 5, dosis_base_mgy: 5 }),
          ],
        })
      )
    ).toBe("Conforme");
  });
});

// ─── corrección geométrica (d1/d2)² — no (d2/d1)² (regresión) ───
// Datos reales de la plantilla de referencia (SURA São Paulo, 2.21 Columna
// AP): d1=99cm (foco-sensor), d2=100cm (foco-detector), dosis medida
// 0,6865 mGy, base 0,673 mGy. Con (d1/d2)² la dosis al receptor da 0,6728 —
// diff 0,0002, Conforme. Con (d2/d1)² (bug) daba 0,7004 — diff 0,0274,
// No_conforme: la fórmula invertida cambiaba el veredicto.
describe("2.21 — corrección geométrica es (d1/d2)², no (d2/d1)²", () => {
  it("d1 < d2 (sensor más cerca del foco que el receptor) → dosis al receptor MENOR que la medida", () => {
    expect(
      ev(
        "2.21",
        datos({
          raysafeSetup: rs({
            distancia_foco_sensor_d1_cm: 99,
            distancia_foco_detector_d2_cm: 100,
          }),
          raysafeMediciones: [
            rs({ tipo_medicion: "sin_rejilla", dosis_medida_mgy: 0.6865, dosis_base_mgy: 0.673 }),
          ],
        })
      )
    ).toBe("Conforme");
  });

  it("con (d2/d1)² (bug) el mismo caso daría No_conforme — confirma que la dirección importa", () => {
    const corrGeomBuggy = (100 / 99) ** 2;
    const corrGeomCorrecta = (99 / 100) ** 2;
    const dosisConBug = 0.6865 * corrGeomBuggy;
    const dosisCorrecta = 0.6865 * corrGeomCorrecta;
    expect(Math.abs(dosisConBug - 0.673)).toBeGreaterThan(0.01);
    expect(Math.abs(dosisCorrecta - 0.673)).toBeLessThan(0.01);
  });
});

describe("conceptoEfectivoSeccion — precedencia de overrides manuales (#120)", () => {
  it("incluida=false → 'No_aplica' sin importar el resto (precedencia máxima)", () => {
    const seccion = { incluida: false, concepto: undefined, prueba_codigo: "2.1" };
    const d = datos({
      mediciones: [rs({ id: "m1", concepto: "Conforme" })],
    });
    expect(conceptoEfectivoSeccion(seccion, d)).toBe("No_aplica");
  });

  it("incluida=true + concepto='No_favorable_no_ejecutada' → gana sobre el veredicto automático", () => {
    const seccion = {
      incluida: true,
      concepto: "No_favorable_no_ejecutada" as const,
      prueba_codigo: "2.1",
    };
    const d = datos({
      mediciones: [rs({ id: "m1", concepto: "Conforme" })],
    });
    expect(conceptoEfectivoSeccion(seccion, d)).toBe("No_favorable_no_ejecutada");
  });

  it("incluida=true sin override → delega en evaluarConceptoPrueba (comportamiento normal)", () => {
    const seccion = { incluida: true, concepto: undefined, prueba_codigo: "2.1" };
    const d = datos({
      mediciones: [rs({ id: "m1", concepto: "No_conforme" })],
    });
    expect(conceptoEfectivoSeccion(seccion, d)).toBe("No_conforme");
  });

  it("incluida=true sin override y sin datos → undefined (pendiente)", () => {
    const seccion = { incluida: true, concepto: undefined, prueba_codigo: "2.1" };
    expect(conceptoEfectivoSeccion(seccion, undefined)).toBeUndefined();
  });
});

describe("esConceptoReferencia — 2.8 aplicada lleva concepto 'Referencia'", () => {
  const conDap = datos({ raysafeSetup: rs({ unidad_dap: "mgy_cm2" }) });
  const sinDap = datos({ raysafeSetup: rs({ unidad_dap: "no_aplica" }) });

  it("2.8 con el switch encendido → Referencia (aunque no haya datos)", () => {
    expect(esConceptoReferencia({ incluida: true, prueba_codigo: "2.8" }, conDap)).toBe(true);
    expect(esConceptoReferencia({ incluida: true, prueba_codigo: "2.8" }, undefined)).toBe(true);
  });

  it("2.8 con el switch apagado → no (es No aplica)", () => {
    expect(esConceptoReferencia({ incluida: false, prueba_codigo: "2.8" }, conDap)).toBe(false);
  });

  it("2.8 en no aplica automático (equipo sin DAP) → no", () => {
    expect(esConceptoReferencia({ incluida: true, prueba_codigo: "2.8" }, sinDap)).toBe(false);
  });

  it("2.8 marcada 'no se pudo ejecutar' → no (gana el override)", () => {
    expect(
      esConceptoReferencia(
        { incluida: true, concepto: "No_favorable_no_ejecutada", prueba_codigo: "2.8" },
        conDap
      )
    ).toBe(false);
  });

  it("ninguna otra prueba es de referencia", () => {
    for (let i = 1; i <= 21; i++) {
      const c = `2.${i}`;
      if (c === "2.8") continue;
      expect(esConceptoReferencia({ incluida: true, prueba_codigo: c }, conDap), c).toBe(false);
    }
  });

  it("no altera el concepto efectivo de la 2.8 (el concepto general no cambia)", () => {
    expect(
      conceptoEfectivoSeccion({ incluida: true, prueba_codigo: "2.8" }, conDap)
    ).toBeUndefined();
  });
});

describe("motivoNoAplicaAutomatico — reglas automáticas de 'no aplica' (#116)", () => {
  const MOTIVO_DR =
    "NO APLICA, toda vez que la prueba solo aplica a sistemas CR (cassettes y pantallas de fósforo fotoestimulable) y el equipo evaluado es un sistema DR (flat panel).";

  it("2.14 y 2.15 con sistema 'Digital' (DR) → motivo de no aplica", () => {
    for (const codigo of ["2.14", "2.15"]) {
      expect(motivoNoAplicaAutomatico(codigo, { sistema_adquisicion: "Digital" })).toBe(MOTIVO_DR);
    }
  });

  it("2.14 y 2.15 con sistema 'Digitalizado' (CR) → undefined", () => {
    for (const codigo of ["2.14", "2.15"]) {
      expect(
        motivoNoAplicaAutomatico(codigo, { sistema_adquisicion: "Digitalizado" })
      ).toBeUndefined();
    }
  });

  it("2.14 y 2.15 sin sistema de adquisición (vacío o sin datos) → undefined", () => {
    for (const codigo of ["2.14", "2.15"]) {
      expect(motivoNoAplicaAutomatico(codigo, { sistema_adquisicion: "" })).toBeUndefined();
      expect(motivoNoAplicaAutomatico(codigo, {})).toBeUndefined();
      expect(motivoNoAplicaAutomatico(codigo, undefined)).toBeUndefined();
    }
  });

  it("cualquier otra prueba con sistema 'Digital' → undefined", () => {
    for (let i = 1; i <= 21; i++) {
      const codigo = `2.${i}`;
      if (codigo === "2.14" || codigo === "2.15") continue;
      expect(
        motivoNoAplicaAutomatico(codigo, { sistema_adquisicion: "Digital" }),
        codigo
      ).toBeUndefined();
    }
  });

  it("2.8 con unidad DAP del equipo 'no_aplica' → motivo de no aplica", () => {
    const regla = reglaNoAplicaAutomatica("2.8", { raysafeSetup: { unidad_dap: "no_aplica" } });
    expect(regla?.motivo).toMatch(/^NO APLICA/);
    expect(regla?.nota).toMatch(/no reporta DAP/);
  });

  it("2.8 con una unidad DAP real o sin configurar → undefined", () => {
    expect(
      reglaNoAplicaAutomatica("2.8", { raysafeSetup: { unidad_dap: "mgy_cm2" } })
    ).toBeUndefined();
    expect(reglaNoAplicaAutomatica("2.8", {})).toBeUndefined();
  });

  it("reglaNoAplicaAutomatica entrega el mismo motivo y la leyenda para el editor", () => {
    const regla = reglaNoAplicaAutomatica("2.14", { sistema_adquisicion: "Digital" });
    expect(regla?.motivo).toBe(MOTIVO_DR);
    expect(regla?.nota).toBe(
      "No aplica automáticamente: el equipo es un sistema Digital (DR). Se cambia en la información del equipo."
    );
    expect(
      reglaNoAplicaAutomatica("2.14", { sistema_adquisicion: "Digitalizado" })
    ).toBeUndefined();
  });
});

describe("seccionAplica — switch del pre-informe + reglas automáticas", () => {
  const DR = { sistema_adquisicion: "Digital" };
  const CR = { sistema_adquisicion: "Digitalizado" };

  it("switch apagado → no aplica, con o sin regla automática", () => {
    expect(seccionAplica({ incluida: false, prueba_codigo: "2.1" }, CR)).toBe(false);
    expect(seccionAplica({ incluida: false, prueba_codigo: "2.14" }, DR)).toBe(false);
    expect(seccionAplica({ incluida: false, prueba_codigo: "2.14" }, undefined)).toBe(false);
  });

  it("switch encendido + regla automática → no aplica", () => {
    expect(seccionAplica({ incluida: true, prueba_codigo: "2.14" }, DR)).toBe(false);
    expect(seccionAplica({ incluida: true, prueba_codigo: "2.15" }, DR)).toBe(false);
  });

  it("switch encendido sin regla automática → aplica", () => {
    expect(seccionAplica({ incluida: true, prueba_codigo: "2.14" }, CR)).toBe(true);
    expect(seccionAplica({ incluida: true, prueba_codigo: "2.15" }, {})).toBe(true);
    expect(seccionAplica({ incluida: true, prueba_codigo: "2.14" }, undefined)).toBe(true);
    expect(seccionAplica({ incluida: true, prueba_codigo: "2.1" }, DR)).toBe(true);
  });

  it("acepta los datos completos del evaluador (DatosEvalConv)", () => {
    const seccion = { incluida: true, prueba_codigo: "2.15" };
    expect(seccionAplica(seccion, datos({ sistema_adquisicion: "Digital" }))).toBe(false);
    expect(seccionAplica(seccion, datos({ sistema_adquisicion: "Digitalizado" }))).toBe(true);
  });
});

describe("incluidaPorDefecto — valor inicial del switch 'aplica' (#187)", () => {
  const CAE = ["2.17", "2.18", "2.19", "2.20"];

  it("portátil: las pruebas del CAE arrancan en 'No aplica'; el resto aplica", () => {
    const port = { tipo_instalacion: "portatil" as const };
    for (const codigo of CAE) expect(incluidaPorDefecto(codigo, port), codigo).toBe(false);
    for (let i = 1; i <= 16; i++) expect(incluidaPorDefecto(`2.${i}`, port)).toBe(true);
    expect(incluidaPorDefecto("2.21", port)).toBe(true);
  });

  it("fijo o sin tipo de instalación: todas aplican (comportamiento previo)", () => {
    for (const codigo of CAE) {
      expect(incluidaPorDefecto(codigo, { tipo_instalacion: "fijo" })).toBe(true);
      expect(incluidaPorDefecto(codigo, {})).toBe(true);
      expect(incluidaPorDefecto(codigo, undefined)).toBe(true);
    }
  });

  it("es solo un valor inicial: no es una regla automática (el ingeniero puede reactivarla)", () => {
    const port = datos({ tipo_instalacion: "portatil" });
    expect(reglaNoAplicaAutomatica("2.17", port)).toBeUndefined();
    expect(seccionAplica({ incluida: true, prueba_codigo: "2.17" }, port)).toBe(true);
  });
});

// #268: los límites se comparan con tolerancia de coma flotante (pruebas/comparar):
// un valor que es exactamente el límite pero se calcula con un artefacto IEEE-754
// (5.000000000000004 frente a <= 5) cumple los inclusivos y no cumple los estrictos.
describe("#268 — límites con tolerancia de coma flotante (end-to-end por el evaluador)", () => {
  const raysafe = (o: Record<string, unknown>) => rs({ tipo_medicion: "principal", ...o });

  it("2.7 repetibilidad: CV exactamente 5 % (calculado 5.000000000000004) → Conforme", () => {
    const meds = [2.0, 2.1, 1.9].map((d, i) =>
      raysafe({
        grupo_numero: 3,
        toma_numero: i + 1,
        kv_nominal: 80,
        mas_nominal: 20,
        dosis_medida_mgy: d,
      })
    );
    const r = calcularResultado27(meds, 100, undefined);
    expect(r.repetibilidad.cvRep).toBe(5.000000000000004);
    expect(r.conformeRep).toBe(true);
    expect(ev("2.7", datos({ raysafeMediciones: meds }))).toBe("Conforme");
  });

  it("2.7 sin redondeo a lo mostrado: CV 5.587 % sigue No conforme", () => {
    const meds = [2.0, 2.2, 1.98].map((d, i) =>
      raysafe({
        grupo_numero: 3,
        toma_numero: i + 1,
        kv_nominal: 80,
        mas_nominal: 20,
        dosis_medida_mgy: d,
      })
    );
    expect(calcularResultado27(meds, 100, undefined).conformeRep).toBe(false);
  });

  it("2.7 linealidad exactamente 10 % (calculada con artefacto) → Conforme", () => {
    const meds = [
      raysafe({
        grupo_numero: 2,
        toma_numero: 1,
        kv_nominal: 80,
        mas_nominal: 10,
        dosis_medida_mgy: 0.9,
      }),
      raysafe({
        grupo_numero: 4,
        toma_numero: 2,
        kv_nominal: 80,
        mas_nominal: 10,
        dosis_medida_mgy: 1.1,
      }),
    ];
    const r = calcularResultado27(meds, 100, undefined);
    expect(r.linealidadMaxPct).toBeGreaterThan(10);
    expect(r.linealidadMaxPct).toBeCloseTo(10, 12);
    expect(r.conformeLin).toBe(true);
  });

  it("2.4 exactitud: desviación exactamente 10 % (calculada 10.000000000000009) → Conforme", () => {
    const meds = [1.1, 1.1].map((t, i) =>
      raysafe({ grupo_numero: 1, toma_numero: i + 1, tiempo_nominal_s: 1, tiempo_medido_s: t })
    );
    expect(calcularResultado24(meds)[0].desvPct).toBe(10.000000000000009);
    expect(ev("2.4", datos({ raysafeMediciones: meds }))).toBe("Conforme");
  });

  it("2.9 desviación EI exactamente 20 % (0.20000000000000004) → Conforme", () => {
    expect(
      ev("2.9", datos({ ddiMediciones: [rs({ grupo: 1, toma_numero: 1, ei: 3.6, ei_base: 3 })] }))
    ).toBe("Conforme");
  });

  it("2.10 CV EI exactamente 20 % (0.20000000000000004) → Conforme", () => {
    const ddi = [2.4, 3, 3.6].map((ei) => rs({ grupo: 1, ei }));
    expect(ev("2.10", datos({ ddiMediciones: ddi }))).toBe("Conforme");
  });

  it("2.11 uniformidad exactamente en la tolerancia (10.000000000000002 %) → Conforme", () => {
    const det = rs({ roi_0_vmp_ac: 7, roi_1_vmp_ac: 7.7, tolerancia_pct: 10 });
    expect(ev("2.11", datos({ uniformidadDetector: [det] }))).toBe("Conforme");
  });

  it("2.12 resolución exactamente 2.4 pl/mm con artefacto (2.3999999999999995) → Conforme", () => {
    expect(ev("2.12", datos({ resolucion: rs({ pares_lineas_plmm: 2.3999999999999995 }) }))).toBe(
      "Conforme"
    );
  });

  it("2.15 CV(EI) exactamente 10 % (10.000000000000002) → Conforme", () => {
    const cr = [6.3, 7, 7.7].map((ei) => rs({ ei }));
    expect(ev("2.15", datos({ uniformidadCr: cr }))).toBe("Conforme");
  });

  it("2.16 MTF exactamente 10 % vs base (10.000000000000009) → Conforme", () => {
    expect(
      ev("2.16", datos({ mtf: rs({ mtf50_horizontal: 0.55, mtf50_base_horizontal: 0.5 }) }))
    ).toBe("Conforme");
  });

  it("2.17 variación exactamente 50 % (0.5000000000000001) → Conforme", () => {
    expect(
      ev(
        "2.17",
        datos({
          caeSetup: rs({ mas_base_217: 0.7 }),
          caeMediciones: [rs({ toma_numero: 9, carga_mas: 1.05 })],
        })
      )
    ).toBe("Conforme");
  });

  it("2.18 rango exactamente 30 % (0.3000000000000001) → Conforme", () => {
    const cae = [2.55, 3, 3.45].map((m, i) => rs({ toma_numero: i + 2, carga_mas: m }));
    expect(ev("2.18", datos({ caeMediciones: cae }))).toBe("Conforme");
  });

  it("2.19 CV exactamente 10 % (0.10000000000000002) → Conforme", () => {
    const cae = [6.3, 7, 7.7].map((m, i) => rs({ toma_numero: [3, 9, 10][i], carga_mas: m }));
    expect(ev("2.19", datos({ caeMediciones: cae }))).toBe("Conforme");
  });

  it("2.20 variación exactamente 30 % (0.3000000000000001) → Conforme", () => {
    expect(
      ev(
        "2.20",
        datos({
          caeSetup: rs({ mas_base_60kv: 0.7 }),
          caeMediciones: [rs({ toma_numero: 1, carga_mas: 0.91 })],
        })
      )
    ).toBe("Conforme");
  });

  it("2.3 límite estricto: un borde exactamente en 2 % (1.999999999999999) → No conforme", () => {
    const col = rs({
      sid_cm: 120,
      anodo_nominal: 20,
      anodo_medido: 22.4,
      catodo_nominal: 20,
      catodo_medido: 20,
      izquierda_nominal: 20,
      izquierda_medido: 20,
      derecha_nominal: 20,
      derecha_medido: 20,
      posicion_esfera: "Centro",
    });
    expect(ev("2.3", datos({ colimacion: col }))).toBe("No_conforme");
  });

  it("2.21 límite estricto: diferencia exactamente 0.01 mGy (0.009999999999999995) → No conforme", () => {
    const meds = [
      rs({
        tipo_medicion: "sin_rejilla",
        toma_numero: 1,
        dosis_medida_mgy: 0.11,
        dosis_base_mgy: 0.1,
      }),
    ];
    const r = calcularResultado221(meds, undefined);
    expect(r.filas[0].diferencia).toBe(0.009999999999999995);
    expect(r.filas[0].conforme).toBe(false);
    expect(ev("2.21", datos({ raysafeMediciones: meds }))).toBe("No_conforme");
  });
});
