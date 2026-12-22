import { describe, it, expect, beforeEach, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import {
  recopilarDatosConv,
  renderResultadosSeccion,
  renderEvidenciaGrafica,
  renderDiagramaRadiometrico,
  renderTablaBaseRef29,
  renderTablaBaseRef216,
  renderTablaBaseRef221,
  renderTablaChrRef,
  conAnalisisPersonalizado,
  textoAnalisisPredeterminado,
  inyectarDatosEquipo,
  analisisPredeterminadoDeVisita,
  textoUbicacionFisica,
  adaptarMetodologia,
  parrafosConcepto24,
  type DatosConvencional,
  type InformeCtx,
} from "./secciones-convencional";
import { CATALOGO_SECCIONES } from "@/lib/equipos/convencional/informe-secciones";
import {
  calcularResultado24,
  evaluarConceptoPrueba,
  type DatosEvalConv,
} from "@/lib/equipos/convencional/evaluacion";

// Las filas conv_* tienen muchos campos obligatorios que no importan acá;
// `row()` afloja el tipado para armar fixtures mínimos.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const row = <T>(o: Partial<T> & Record<string, unknown>) => o as any;

// recopilarDatosConv es el CONTRATO DE DATOS del PDF convencional: qué
// tablas conv_* lee y cómo. Los render*() dibujan sobre eso.

beforeEach(async () => {
  await resetTestDb();
});

const V = "visita-test";
const del = { deleted_at: "2026-01-01T00:00:00Z", sync_status: "synced", last_modified: "x" };
const ok = { sync_status: "synced", last_modified: "x" };

describe("recopilarDatosConv — carga de tablas", () => {
  it("visita vacía → estructura con arrays vacíos y catálogo de secciones por defecto", async () => {
    const d = await recopilarDatosConv(V);
    expect(d.mediciones).toEqual([]);
    expect(d.raysafeMediciones).toEqual([]);
    expect(d.caeMediciones).toEqual([]);
    expect(d.secciones).toHaveLength(21);
    expect(d.secciones.every((s) => s.incluida)).toBe(true);
  });

  it("usa conv_informe_secciones cuando existen (respeta el toggle 'incluida')", async () => {
    await db.conv_informe_secciones.bulkAdd([
      row({ id: "s1", visita_id: V, prueba_codigo: "2.1", orden: 1, incluida: true }),
      row({ id: "s2", visita_id: V, prueba_codigo: "2.2", orden: 2, incluida: false }),
    ]);
    const d = await recopilarDatosConv(V);
    expect(d.secciones).toHaveLength(2);
    expect(d.secciones.find((s) => s.prueba_codigo === "2.2")?.incluida).toBe(false);
  });

  it("[visita_id+seccion+item_numero] es único desde v22 — el segundo insert con la misma clave se rechaza, el PDF no ve duplicados", async () => {
    await db.conv_inspeccion_items.add(
      row({ id: "i1", visita_id: V, seccion: "equipo", item_numero: 1 })
    );
    await expect(
      db.conv_inspeccion_items.add(
        row({ id: "i2", visita_id: V, seccion: "equipo", item_numero: 1, concepto: "Conforme" })
      )
    ).rejects.toThrow();
    const d = await recopilarDatosConv(V);
    expect(d.inspeccion).toHaveLength(1);
  });
});

describe("recopilarDatosConv — filtra deleted_at en TODAS las lecturas conv_* (#51)", () => {
  it("conv_mediciones filtra deleted_at", async () => {
    await db.conv_mediciones.bulkAdd([
      row({ id: "m1", visita_id: V, punto_numero: 1, ...ok }),
      row({ id: "m2", visita_id: V, punto_numero: 2, ...del }),
    ]);
    const d = await recopilarDatosConv(V);
    expect(d.mediciones.map((m) => m.id)).toEqual(["m1"]);
  });

  it("conv_raysafe_mediciones filtra deleted_at (la fila borrada NO llega al PDF)", async () => {
    await db.conv_raysafe_mediciones.bulkAdd([
      row({ id: "r1", visita_id: V, toma_numero: 1, ...ok }),
      row({ id: "r2", visita_id: V, toma_numero: 2, ...del }),
    ]);
    const d = await recopilarDatosConv(V);
    expect(d.raysafeMediciones.map((r) => r.id)).toEqual(["r1"]);
  });

  it("conv_cae_mediciones y conv_ddi_mediciones filtran deleted_at", async () => {
    await db.conv_cae_mediciones.bulkAdd([
      row({ id: "c0", visita_id: V, toma_numero: 0, ...ok }),
      row({ id: "c1", visita_id: V, toma_numero: 1, ...del }),
    ]);
    await db.conv_ddi_mediciones.bulkAdd([
      row({ id: "dd0", visita_id: V, grupo: 1, toma_numero: 0, ...ok }),
      row({ id: "dd1", visita_id: V, grupo: 1, toma_numero: 1, ...del }),
    ]);
    const d = await recopilarDatosConv(V);
    expect(d.caeMediciones.map((m) => m.id)).toEqual(["c0"]);
    expect(d.ddiMediciones.map((m) => m.id)).toEqual(["dd0"]);
  });

  it("conv_inspeccion_items filtra deleted_at", async () => {
    await db.conv_inspeccion_items.bulkAdd([
      row({
        id: "i1",
        visita_id: V,
        seccion: "equipo",
        item_numero: 1,
        concepto: "Conforme",
        ...ok,
      }),
      row({
        id: "i2",
        visita_id: V,
        seccion: "equipo",
        item_numero: 2,
        concepto: "Conforme",
        ...del,
      }),
    ]);
    const d = await recopilarDatosConv(V);
    expect(d.inspeccion.map((i) => i.id)).toEqual(["i1"]);
  });
});

// ─── #111: reporta_di/reporta_tei ocultan columnas en 2.9/2.10/2.15 ───

const visitaFixture = row({ id: V, estado_visita: "asignada" });

interface TablaCapturada {
  head: unknown[];
  body: unknown[][];
  opts: Record<string, unknown>;
}

/** Ctx real (jsPDF + autoTable) que además captura head/body de cada tabla dibujada. */
async function ctxConTablasCapturadas(): Promise<{ ctx: InformeCtx; tablas: TablaCapturada[] }> {
  const [{ jsPDF }, { default: autoTableReal }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF();
  const tablas: TablaCapturada[] = [];
  const autoTable: typeof autoTableReal = (d, opts) => {
    tablas.push({
      head: (opts.head?.[0] as unknown[]) ?? [],
      body: (opts.body as unknown[][]) ?? [],
      opts: opts as Record<string, unknown>,
    });
    return autoTableReal(d, opts);
  };
  let y = 20;
  const ctx: InformeCtx = {
    doc,
    autoTable,
    get y() {
      return y;
    },
    set y(v: number) {
      y = v;
    },
    checkPage: () => {},
    addParagraph: () => {},
    addSubsectionTitle: () => {},
  };
  return { ctx, tablas };
}

describe("2.9/2.10/2.15 — columnas D.I./TEI ocultas según reporta_di/reporta_tei del equipo (#111)", () => {
  it("2.9: reporta_di=false → la tabla de análisis (Tabla 2.9.2) no incluye la fila D.I.", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.reporta_di = false;
    conv.ddiMediciones = [
      row({ id: "dd0", visita_id: V, grupo: 1, toma_numero: 1, ei: 100, ei_base: 100 }),
    ];
    renderResultadosSeccion(ctx, "2.9", visitaFixture, conv, undefined);
    const tabla292 = tablas.find((t) => t.head.includes("Parámetro"));
    expect(tabla292).toBeDefined();
    expect(tabla292!.body.map((f) => f[0])).toEqual(["EI"]);
  });

  it("2.9: sin flag (default true) → la tabla de análisis incluye EI y D.I.", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.ddiMediciones = [
      row({ id: "dd0", visita_id: V, grupo: 1, toma_numero: 1, ei: 100, ei_base: 100 }),
    ];
    renderResultadosSeccion(ctx, "2.9", visitaFixture, conv, undefined);
    const tabla292 = tablas.find((t) => t.head.includes("Parámetro"));
    expect(tabla292!.body.map((f) => f[0])).toEqual(["EI", "D.I."]);
  });

  it("2.15: reporta_di=false y reporta_tei=false → el header de la tabla no incluye esas columnas", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.reporta_di = false;
    conv.reporta_tei = false;
    conv.uniformidadCr = [row({ id: "u1", visita_id: V, ei: 100, serie_cassette: "S1" })];
    renderResultadosSeccion(ctx, "2.15", visitaFixture, conv, undefined);
    const tablaUniformidad = tablas.find((t) => t.head.includes("Serie cassette"));
    expect(tablaUniformidad).toBeDefined();
    expect(tablaUniformidad!.head).not.toContain("D.I.");
    expect(tablaUniformidad!.head).not.toContain("TEI");
  });

  it("2.15: sin flags (default true) → el header incluye D.I. y TEI", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.uniformidadCr = [row({ id: "u1", visita_id: V, ei: 100, serie_cassette: "S1" })];
    renderResultadosSeccion(ctx, "2.15", visitaFixture, conv, undefined);
    const tablaUniformidad = tablas.find((t) => t.head.includes("Serie cassette"));
    expect(tablaUniformidad!.head).toContain("D.I.");
    expect(tablaUniformidad!.head).toContain("TEI");
  });

  it("2.9: reporta_di=false → la Tabla 2.9.1 (medición) no incluye la columna D.I. (#112)", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.reporta_di = false;
    conv.ddiMediciones = [
      row({ id: "dd0", visita_id: V, grupo: 1, toma_numero: 1, kv_nominal: 70, ei: 100, di: 4.5 }),
    ];
    renderResultadosSeccion(ctx, "2.9", visitaFixture, conv, undefined);
    const tabla291 = tablas.find((t) => t.head.includes("Tensión (kVp)"));
    expect(tabla291).toBeDefined();
    expect(tabla291!.head).toEqual(["Tensión (kVp)", "Carga (mAs)", "EI"]);
  });

  it("2.9: sin flag (default true) → la Tabla 2.9.1 incluye D.I. (#112)", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.ddiMediciones = [
      row({ id: "dd0", visita_id: V, grupo: 1, toma_numero: 1, kv_nominal: 70, ei: 100, di: 4.5 }),
    ];
    renderResultadosSeccion(ctx, "2.9", visitaFixture, conv, undefined);
    const tabla291 = tablas.find((t) => t.head.includes("Tensión (kVp)"));
    expect(tabla291!.head).toEqual(["Tensión (kVp)", "Carga (mAs)", "EI", "D.I."]);
    // D.I. capturado: se muestra tal cual, sin relleno de ceros (#199).
    expect(tabla291!.body[0]).toEqual(["70", "—", "100", "4,5"]);
  });
});

// ─── #113: conversión de unidad DAP/Kerma en 2.7/2.8/2.21 ───

describe("2.7/2.8/2.21 — conversión de unidad según unidad_dap/unidad_kerma del setup (#113)", () => {
  it("2.7: unidad_kerma=ugy → el kerma promedio y el rendimiento se normalizan a mGy", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeSetup = row({ id: "s1", visita_id: V, unidad_kerma: "ugy" });
    // 5000 µGy == 5 mGy — equivalente a haber ingresado "5" directo en mGy.
    conv.raysafeMediciones = [
      row({
        id: "m1",
        visita_id: V,
        tipo_medicion: "principal",
        kv_nominal: 80,
        grupo_numero: 2,
        mas_nominal: 10,
        toma_numero: 1,
        dosis_medida_mgy: 5000,
      }),
    ];
    renderResultadosSeccion(ctx, "2.7", visitaFixture, conv, undefined);
    const tabla271 = tablas.find((t) => t.head.includes("Kerma en aire promedio (mGy)"));
    expect(tabla271).toBeDefined();
    // kermaProm = 5 mGy; rendimiento = (5/10)*1000 = 500 µGy/mAs
    expect(tabla271!.body[0][1]).toBe("5,000");
    expect(tabla271!.body[0][2]).toBe("500,0");
  });

  it("2.8: unidad_dap=ugy_cm2 y unidad_kerma=ugy → factor de corrección correcto tras normalizar ambos", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeSetup = row({
      id: "s1",
      visita_id: V,
      unidad_dap: "ugy_cm2",
      unidad_kerma: "ugy",
    });
    conv.raysafeMediciones = [
      row({
        id: "m1",
        visita_id: V,
        tipo_medicion: "kerma",
        toma_numero: 1,
        kv_nominal: 70,
        mas_nominal: 10,
        // 500 µGy == 0,5 mGy; distancias por defecto (d1=d2=100) → factorDist=1
        dosis_medida_mgy: 500,
        ancho_irradiacion_cm: 10,
        largo_irradiacion_cm: 10,
        // dapEst = 0,5 mGy * 100 cm² = 50 mGy·cm²; 50 000 µGy·cm² == 50 mGy·cm²
        dap_nominal: 50000,
      }),
    ];
    renderResultadosSeccion(ctx, "2.8", visitaFixture, conv, undefined);
    const tabla281 = tablas.find((t) => t.head.includes("Factor de corrección"));
    expect(tabla281).toBeDefined();
    const [, , dapNom, dapEst, fc] = tabla281!.body[0];
    // DAP nominal capturado → exacto; DAP estimado y factor calculados → precisión fija (#199).
    expect(dapNom).toBe("50");
    expect(dapEst).toBe("50,00");
    expect(fc).toBe("1,00");
  });

  it("2.8: sin unidad configurada → mismo resultado que antes (comportamiento actual)", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = [
      row({
        id: "m1",
        visita_id: V,
        tipo_medicion: "kerma",
        toma_numero: 1,
        kv_nominal: 70,
        mas_nominal: 10,
        dosis_medida_mgy: 0.5,
        ancho_irradiacion_cm: 10,
        largo_irradiacion_cm: 10,
        dap_nominal: 50,
      }),
    ];
    renderResultadosSeccion(ctx, "2.8", visitaFixture, conv, undefined);
    const tabla281 = tablas.find((t) => t.head.includes("Factor de corrección"));
    const [, , dapNom, dapEst, fc] = tabla281!.body[0];
    // DAP nominal capturado → exacto; DAP estimado y factor calculados → precisión fija (#199).
    expect(dapNom).toBe("50");
    expect(dapEst).toBe("50,00");
    expect(fc).toBe("1,00");
  });
});

// ─── 2.7: corrección por distancia y kV (retroalimentación física) ───

describe("2.7 — kV nominal distinto de 80 (consola de campo sin paso exacto) y corrección por distancia", () => {
  const shots = () => [
    row({
      id: "g2",
      visita_id: V,
      tipo_medicion: "principal",
      grupo_numero: 2,
      kv_nominal: 81,
      mas_nominal: 5,
      toma_numero: 1,
      dosis_medida_mgy: 0.2638666667,
    }),
    row({
      id: "g3a",
      visita_id: V,
      tipo_medicion: "principal",
      grupo_numero: 3,
      kv_nominal: 81,
      mas_nominal: 10,
      toma_numero: 1,
      dosis_medida_mgy: 0.53,
    }),
    row({
      id: "g3b",
      visita_id: V,
      tipo_medicion: "principal",
      grupo_numero: 3,
      kv_nominal: 81,
      mas_nominal: 10,
      toma_numero: 2,
      dosis_medida_mgy: 0.5296,
    }),
    row({
      id: "g3c",
      visita_id: V,
      tipo_medicion: "principal",
      grupo_numero: 3,
      kv_nominal: 81,
      mas_nominal: 10,
      toma_numero: 3,
      dosis_medida_mgy: 0.5299,
    }),
  ];

  it("kv_nominal=81 (no 80 exacto) → antes quedaba 'sin datos'; ahora sí muestra Tabla 2.7.1 y 2.7.2", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeSetup = row({ id: "s1", visita_id: V, distancia_foco_sensor_cm: 100 });
    conv.raysafeMediciones = shots();
    renderResultadosSeccion(ctx, "2.7", visitaFixture, conv, undefined);
    const tabla271 = tablas.find((t) => t.head.includes("Rendimiento (µGy/mAs)"));
    const tabla272 = tablas.find((t) => t.head.includes("Medición"));
    expect(tabla271).toBeDefined();
    expect(tabla272).toBeDefined();
    // Rendimiento del grupo 2 (mAs=5), corregido por kV 81→80: ≈51,5 µGy/mAs
    // (valor de referencia de la plantilla real del físico).
    expect(tabla271!.body[0][2]).toBe("51,5");
  });

  const parseDecimalEs = (s: unknown) => Number(String(s).replace(",", "."));

  it("distancia_foco_sensor_cm=90 (en vez de 100) cambia el rendimiento mostrado, proporcional a (90/100)²", async () => {
    const { ctx: ctx100, tablas: tablas100 } = await ctxConTablasCapturadas();
    const conv100: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv100.raysafeSetup = row({ id: "s1", visita_id: V, distancia_foco_sensor_cm: 100 });
    conv100.raysafeMediciones = shots();
    renderResultadosSeccion(ctx100, "2.7", visitaFixture, conv100, undefined);
    const rend100 = parseDecimalEs(
      tablas100.find((t) => t.head.includes("Rendimiento (µGy/mAs)"))!.body[0][2]
    );

    const { ctx: ctx90, tablas: tablas90 } = await ctxConTablasCapturadas();
    const conv90: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv90.raysafeSetup = row({ id: "s1", visita_id: V, distancia_foco_sensor_cm: 90 });
    conv90.raysafeMediciones = shots();
    renderResultadosSeccion(ctx90, "2.7", visitaFixture, conv90, undefined);
    const rend90 = parseDecimalEs(
      tablas90.find((t) => t.head.includes("Rendimiento (µGy/mAs)"))!.body[0][2]
    );

    expect(rend90 / rend100).toBeCloseTo((90 / 100) ** 2, 2);
  });
});

describe("2.6 — tabla de referencia CHR completa (60-130kV) y escalón por kV de campo", () => {
  const shots = () => [
    row({
      id: "c1",
      visita_id: V,
      tipo_medicion: "principal",
      grupo_numero: 2,
      kv_nominal: 81,
      toma_numero: 1,
      chr_medido_mmal: 3.2,
    }),
    row({
      id: "c2",
      visita_id: V,
      tipo_medicion: "principal",
      grupo_numero: 6,
      kv_nominal: 120,
      toma_numero: 2,
      chr_medido_mmal: 3.3,
    }),
  ];

  it("kv_nominal=81/120 (sin paso exacto en la tabla) resuelven al escalón inferior más cercano → Conforme", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = shots();
    renderResultadosSeccion(ctx, "2.6", visitaFixture, conv, undefined);
    const tabla261 = tablas.find((t) => t.head.includes("CHR mínima (mm Al)"));
    expect(tabla261).toBeDefined();
    const filaKv81 = tabla261!.body.find((r) => r[0] === "81");
    const filaKv120 = tabla261!.body.find((r) => r[0] === "120");
    expect(filaKv81).toEqual(["81", "3,2", "2,3", "Conforme"]);
    expect(filaKv120).toEqual(["120", "3,3", "3,2", "Conforme"]);
  });

  it("renderTablaChrRef incluye los 8 escalones (60 a 130kV), no solo 60-90", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    renderTablaChrRef(ctx);
    const tabla = tablas[0];
    expect(tabla.body.map((r) => r[0])).toEqual([
      "60",
      "70",
      "80",
      "90",
      "100",
      "110",
      "120",
      "130",
    ]);
    expect(tabla.body[tabla.body.length - 1]).toEqual(["130", "3,5"]);
  });
});

describe("2.21 — encabezado 'Cumple', tabla de valores base y 'Análisis' editable", () => {
  const shots = () => [
    row({
      id: "r1",
      visita_id: V,
      tipo_medicion: "sin_rejilla",
      programa_clinico: "Tórax AP",
      kv_nominal: 90,
      mas_nominal: 5,
      dosis_medida_mgy: 0.3258,
      dosis_base_mgy: 0.319,
    }),
  ];

  it("Tabla 2.21.2 usa el encabezado 'Cumple', no 'Concepto'", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = shots();
    renderResultadosSeccion(ctx, "2.21", visitaFixture, conv, undefined);
    const tabla2212 = tablas.find((t) => t.head.includes("Diferencia (mGy)"));
    expect(tabla2212).toBeDefined();
    expect(tabla2212!.head).toContain("Cumple");
    expect(tabla2212!.head).not.toContain("Concepto");
  });

  it("renderTablaBaseRef221 arma Programa/Tensión/Carga/Dosis base a partir de la medición sin_rejilla", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = shots();
    renderTablaBaseRef221(ctx, conv);
    const tabla = tablas[0];
    expect(tabla.head).toEqual([
      "Programa",
      "Tensión (kV)",
      "Carga (mAs)",
      "Dosis al receptor base (mGy)",
    ]);
    // Valores base capturados: sin relleno de ceros (#199).
    expect(tabla.body).toEqual([["Tórax AP", "90", "5", "0,319"]]);
  });

  async function ctxConTextoCapturado(): Promise<{ ctx: InformeCtx; parrafos: string[] }> {
    const [{ jsPDF }, { default: autoTableReal }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    const doc = new jsPDF();
    const parrafos: string[] = [];
    let y = 20;
    const ctx: InformeCtx = {
      doc,
      autoTable: autoTableReal,
      get y() {
        return y;
      },
      set y(v: number) {
        y = v;
      },
      checkPage: () => {},
      addParagraph: (texto: string) => {
        parrafos.push(texto);
      },
      addSubsectionTitle: () => {},
    };
    return { ctx, parrafos };
  }

  it("conAnalisisPersonalizado reemplaza el párrafo de conclusión de 2.21.5", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = shots();
    const { ctx, parrafos } = await ctxConTextoCapturado();
    const personalizado = conAnalisisPersonalizado(
      ctx,
      "Texto de análisis editado a mano por el físico."
    );
    renderResultadosSeccion(personalizado.ctx, "2.21", visitaFixture, conv, undefined);
    personalizado.flush();
    expect(parrafos).toContain("Texto de análisis editado a mano por el físico.");
    expect(parrafos.join(" ")).not.toContain("evidenciando estabilidad");
  });

  it("sin texto personalizado mantiene el párrafo calculado automático (regresión)", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = shots();
    const { ctx, parrafos } = await ctxConTextoCapturado();
    renderResultadosSeccion(ctx, "2.21", visitaFixture, conv, undefined);
    expect(parrafos.join(" ")).toContain("evidenciando estabilidad");
  });
});

// ─── #117: montaje/patrón de 2.3 reutilizados en 2.12/2.13 ───

describe("recopilarDatosConv — fotos212/fotos213 propias, con 2.3 de respaldo (#117)", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 10, height: 10, close: () => {} })
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(["x"], { type: "image/jpeg" }),
      })
    );
  });

  it("montaje_colimacion de 2.3 aparece también en fotos212", async () => {
    await db.conv_evidencias.add(
      row({
        id: "ev-montaje",
        visita_id: V,
        prueba_codigo: "2.3",
        slot: "montaje_colimacion",
        url_storage: "https://example.com/montaje.jpg",
        ...ok,
      })
    );
    const d = await recopilarDatosConv(V);
    expect(d.fotos212?.some((f) => f.label === "Foto montaje experimental")).toBe(true);
  });

  it("patron_colimacion de 2.3 aparece también en fotos213", async () => {
    await db.conv_evidencias.add(
      row({
        id: "ev-patron",
        visita_id: V,
        prueba_codigo: "2.3",
        slot: "patron_colimacion",
        url_storage: "https://example.com/patron.jpg",
        ...ok,
      })
    );
    const d = await recopilarDatosConv(V);
    expect(d.fotos213?.some((f) => f.label === "Patrón de bajo contraste")).toBe(true);
  });

  it("montaje_colimacion de 2.3 también aparece en fotos213, antes del patrón (igual que en fotos212)", async () => {
    await db.conv_evidencias.bulkAdd([
      row({
        id: "ev-montaje-213",
        visita_id: V,
        prueba_codigo: "2.3",
        slot: "montaje_colimacion",
        url_storage: "https://example.com/montaje.jpg",
        ...ok,
      }),
      row({
        id: "ev-patron-213",
        visita_id: V,
        prueba_codigo: "2.3",
        slot: "patron_colimacion",
        url_storage: "https://example.com/patron.jpg",
        ...ok,
      }),
    ]);
    const d = await recopilarDatosConv(V);
    expect(d.fotos213?.map((f) => f.label)).toEqual([
      "Foto montaje experimental",
      "Patrón de bajo contraste",
    ]);
  });

  it("sin foto en 2.3 → fotos212/fotos213 quedan vacías (no hay fallback a slots viejos)", async () => {
    const d = await recopilarDatosConv(V);
    expect(d.fotos212).toEqual([]);
    expect(d.fotos213).toEqual([]);
  });

  // Las fotos propias de 2.12/2.13 vuelven a cargarse; la 2.3 queda solo de
  // respaldo para visitas hechas mientras se replicaban.
  function evidencia(id: string, prueba: string, slot: string) {
    return row({
      id,
      visita_id: V,
      prueba_codigo: prueba,
      slot,
      url_storage: `https://example.com/${id}.jpg`,
      ...ok,
    });
  }

  /** fetch que devuelve como contenido la URL pedida, para saber qué foto terminó en el PDF. */
  function fetchQueIdentificaLaFoto() {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => ({
        ok: true,
        blob: async () => new Blob([url], { type: "image/jpeg" }),
      }))
    );
  }

  const deFoto = (id: string) => btoa(`https://example.com/${id}.jpg`);

  it("2.12: la foto de montaje propia reemplaza a la de 2.3", async () => {
    fetchQueIdentificaLaFoto();
    await db.conv_evidencias.bulkAdd([
      evidencia("ev-23", "2.3", "montaje_colimacion"),
      evidencia("ev-212", "2.12", "montaje_resolucion"),
    ]);
    const d = await recopilarDatosConv(V);
    const montaje = d.fotos212?.find((f) => f.label === "Foto montaje experimental");
    expect(montaje?.dataUrl).toContain(deFoto("ev-212"));
  });

  it("2.13: montaje y patrón propios reemplazan a los de 2.3", async () => {
    fetchQueIdentificaLaFoto();
    await db.conv_evidencias.bulkAdd([
      evidencia("ev-23-montaje", "2.3", "montaje_colimacion"),
      evidencia("ev-23-patron", "2.3", "patron_colimacion"),
      evidencia("ev-213-montaje", "2.13", "montaje_experimental_bajo_contraste"),
      evidencia("ev-213-patron", "2.13", "montaje_bajo_contraste"),
    ]);
    const d = await recopilarDatosConv(V);
    expect(d.fotos213?.map((f) => f.label)).toEqual([
      "Foto montaje experimental",
      "Patrón de bajo contraste",
    ]);
    expect(d.fotos213?.[0].dataUrl).toContain(deFoto("ev-213-montaje"));
    expect(d.fotos213?.[1].dataUrl).toContain(deFoto("ev-213-patron"));
  });
});

describe("#121 — contrato cruzado: el % de CV del texto de 2.15 coincide con el concepto de evaluacion.ts", () => {
  async function ctxConTextoCapturado(): Promise<{ ctx: InformeCtx; parrafos: string[] }> {
    const [{ jsPDF }, { default: autoTableReal }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    const doc = new jsPDF();
    const parrafos: string[] = [];
    let y = 20;
    const ctx: InformeCtx = {
      doc,
      autoTable: autoTableReal,
      get y() {
        return y;
      },
      set y(v: number) {
        y = v;
      },
      checkPage: () => {},
      addParagraph: (texto: string) => {
        parrafos.push(texto);
      },
      addSubsectionTitle: () => {},
    };
    return { ctx, parrafos };
  }

  it("CV<=10% → concepto 'Conforme' y el texto muestra el mismo % (dentro del criterio)", async () => {
    const eiValues = [98, 99, 100, 101, 102]; // CV ≈ 1.58 %, dentro de tolerancia
    const filas = eiValues.map((ei, i) => row({ id: `u${i}`, visita_id: V, ei }));

    const { ctx, parrafos } = await ctxConTextoCapturado();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.uniformidadCr = filas;
    renderResultadosSeccion(ctx, "2.15", visitaFixture, conv, undefined);

    const texto = parrafos.join(" ");
    const match = texto.match(/coeficiente de variación de ([\d,.]+) %/);
    expect(match).not.toBeNull();
    const cvTexto = parseFloat(match![1].replace(",", "."));

    const datosEval: DatosEvalConv = {
      mediciones: [],
      inspeccion: [],
      elementos: [],
      raysafeMediciones: [],
      ddiMediciones: [],
      uniformidadDetector: [],
      cassettes: [],
      uniformidadCr: filas,
      caeMediciones: [],
    };
    const concepto = evaluarConceptoPrueba("2.15", datosEval);

    expect(concepto).toBe("Conforme");
    expect(cvTexto).toBeLessThanOrEqual(10);
    expect(texto).toContain("dentro del criterio de aceptación");
  });

  it("CV>10% → concepto 'No_conforme' y el texto muestra el mismo % (supera el criterio)", async () => {
    const eiValues = [80, 100, 120, 90, 110]; // CV bien por encima de 10%
    const filas = eiValues.map((ei, i) => row({ id: `u${i}`, visita_id: V, ei }));

    const { ctx, parrafos } = await ctxConTextoCapturado();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.uniformidadCr = filas;
    renderResultadosSeccion(ctx, "2.15", visitaFixture, conv, undefined);

    const texto = parrafos.join(" ");
    const match = texto.match(/coeficiente de variación de ([\d,.]+) %/);
    expect(match).not.toBeNull();
    const cvTexto = parseFloat(match![1].replace(",", "."));

    const datosEval: DatosEvalConv = {
      mediciones: [],
      inspeccion: [],
      elementos: [],
      raysafeMediciones: [],
      ddiMediciones: [],
      uniformidadDetector: [],
      cassettes: [],
      uniformidadCr: filas,
      caeMediciones: [],
    };
    const concepto = evaluarConceptoPrueba("2.15", datosEval);

    expect(concepto).toBe("No_conforme");
    expect(cvTexto).toBeGreaterThan(10);
    expect(texto).toContain("supera el criterio de aceptación");
  });
});

describe("recopilarDatosConv — fotos216 (curvas MTF + objeto borde) (#118)", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 10, height: 10, close: () => {} })
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(["x"], { type: "image/jpeg" }),
      })
    );
  });

  it("arma fotos216 en orden: MTF Horizontal, Objeto borde, MTF vertical", async () => {
    await db.conv_evidencias.bulkAdd([
      row({
        id: "ev-curva-v",
        visita_id: V,
        prueba_codigo: "2.16",
        slot: "curva_mtf_vertical",
        url_storage: "https://example.com/curva-v.jpg",
        ...ok,
      }),
      row({
        id: "ev-dicom",
        visita_id: V,
        prueba_codigo: "2.16",
        slot: "dicom_mtf",
        url_storage: "https://example.com/dicom.jpg",
        ...ok,
      }),
      row({
        id: "ev-curva-h",
        visita_id: V,
        prueba_codigo: "2.16",
        slot: "curva_mtf_horizontal",
        url_storage: "https://example.com/curva-h.jpg",
        ...ok,
      }),
    ]);
    const d = await recopilarDatosConv(V);
    expect(d.fotos216?.map((f) => f.label)).toEqual([
      "MTF Horizontal",
      "Objeto borde",
      "MTF vertical",
    ]);
  });

  it("sin ninguna evidencia → fotos216 queda vacío", async () => {
    const d = await recopilarDatosConv(V);
    expect(d.fotos216).toEqual([]);
  });
});

describe("recopilarDatosConv — fotos221 (montaje RaySafe, no el montaje CAE de 2.17)", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 10, height: 10, close: () => {} })
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(["x"], { type: "image/jpeg" }),
      })
    );
  });

  it("2.21.7 usa la foto de montaje_raysafe de 2.4, no la de montaje_cae de 2.17", async () => {
    await db.conv_evidencias.bulkAdd([
      row({
        id: "ev-raysafe",
        visita_id: V,
        prueba_codigo: "2.4",
        slot: "montaje_raysafe",
        url_storage: "https://example.com/raysafe.jpg",
        ...ok,
      }),
      row({
        id: "ev-cae",
        visita_id: V,
        prueba_codigo: "2.17",
        slot: "montaje_cae",
        url_storage: "https://example.com/cae.jpg",
        ...ok,
      }),
    ]);
    const d = await recopilarDatosConv(V);
    expect(d.fotos221).toHaveLength(1);
    expect(d.fotos221?.[0].label).toBe("Implementación de instrumentación en la prueba");
    expect(d.fotos221?.[0].label).not.toContain("CAE");
  });

  it("sin evidencia de montaje_raysafe → fotos221 queda vacío", async () => {
    const d = await recopilarDatosConv(V);
    expect(d.fotos221).toEqual([]);
  });
});

describe("2.16 — Análisis (texto fijo) y tabla de valores base de referencia MTF", () => {
  const mtfBase = {
    sid_cm: 100,
    kv_referencia: 70,
    pixel_size_mm: 0.14,
    nyquist_lpmm: 3.57,
    mtf50_horizontal: 1.2,
    mtf20_horizontal: 2.1,
    mtf50_vertical: 1.15,
    mtf20_vertical: 2.05,
  };

  it("el 'Análisis' es texto fijo, igual con o sin valores base de referencia", async () => {
    const [{ jsPDF }, { default: autoTableReal }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    const doc = new jsPDF();
    const parrafos: string[] = [];
    let y = 20;
    const ctx: InformeCtx = {
      doc,
      autoTable: autoTableReal,
      get y() {
        return y;
      },
      set y(v: number) {
        y = v;
      },
      checkPage: () => {},
      addParagraph: (texto: string) => {
        parrafos.push(texto);
      },
      addSubsectionTitle: () => {},
    };

    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.mtf = row({ ...mtfBase });
    renderResultadosSeccion(ctx, "2.16", visitaFixture, conv, undefined);
    const textoSinBase = parrafos.join(" ");

    parrafos.length = 0;
    conv.mtf = row({
      ...mtfBase,
      mtf50_base_horizontal: 1.3,
      mtf20_base_horizontal: 2.2,
      mtf50_base_vertical: 1.25,
      mtf20_base_vertical: 2.15,
    });
    renderResultadosSeccion(ctx, "2.16", visitaFixture, conv, undefined);
    const textoConBase = parrafos.join(" ");

    const textoEsperado =
      "Las curvas de MTF obtenidas presentan un comportamiento decreciente con el aumento de la frecuencia espacial, lo cual es característico de los sistemas de radiografía digital. " +
      "Las frecuencias espaciales correspondientes a MTF50 y MTF20 permiten caracterizar la capacidad del detector para reproducir detalles espaciales en las direcciones horizontal y vertical. " +
      "Los valores obtenidos son consistentes con el desempeño esperado para detectores digitales de radiografía general.";

    expect(textoSinBase).toContain(textoEsperado);
    expect(textoConBase).toContain(textoEsperado);
    expect(textoConBase).not.toMatch(/variación máxima/);
  });

  it("las condiciones de medición incluyen la técnica completa (mA, t, mAs) cuando está cargada", async () => {
    const [{ jsPDF }, { default: autoTableReal }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    const parrafos: string[] = [];
    let y = 20;
    const ctx: InformeCtx = {
      doc: new jsPDF(),
      autoTable: autoTableReal,
      get y() {
        return y;
      },
      set y(v: number) {
        y = v;
      },
      checkPage: () => {},
      addParagraph: (texto: string) => {
        parrafos.push(texto);
      },
      addSubsectionTitle: () => {},
    };
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;

    conv.mtf = row({
      ...mtfBase,
      tecnica_kv: 70,
      tecnica_ma: 200,
      tecnica_tiempo_s: 0.1,
      tecnica_mas: 20,
    });
    renderResultadosSeccion(ctx, "2.16", visitaFixture, conv, undefined);
    expect(parrafos.join(" ")).toContain(
      "tensión de referencia 70 kVp, corriente 200 mA, tiempo 0,1 s, exposición 20 mAs,"
    );

    parrafos.length = 0;
    conv.mtf = row({ ...mtfBase, tecnica_kv: 70 });
    renderResultadosSeccion(ctx, "2.16", visitaFixture, conv, undefined);
    const sinTecnica = parrafos.join(" ");
    expect(sinTecnica).toContain("tensión de referencia 70 kVp, tamaño de píxel");
    expect(sinTecnica).not.toMatch(/corriente|exposición \d/);
  });

  it("renderTablaBaseRef216 muestra los valores base reales cuando existen", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();

    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.mtf = row({
      ...mtfBase,
      mtf50_base_horizontal: 1.3,
      mtf20_base_horizontal: 2.2,
      mtf50_base_vertical: 1.25,
      mtf20_base_vertical: 2.15,
    });
    renderTablaBaseRef216(ctx, conv);

    const tablaBase = tablas.find((t) => t.head.includes("MTF50 (lp/mm)"));
    expect(tablaBase).toBeDefined();
    expect(tablaBase!.body).toEqual([
      // MTF base capturada: exacta, igual que la MTF medida (#199).
      ["Horizontal", "1,3", "2,2"],
      ["Vertical", "1,25", "2,15"],
    ]);
  });

  it("renderTablaBaseRef216 muestra '—' cuando no hay valores base", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();

    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.mtf = row({ ...mtfBase });
    renderTablaBaseRef216(ctx, conv);

    const tablaBase = tablas.find((t) => t.head.includes("MTF50 (lp/mm)"));
    expect(tablaBase!.body).toEqual([
      ["Horizontal", "—", "—"],
      ["Vertical", "—", "—"],
    ]);
  });
});

describe("2.17-2.21 — 'Análisis' del CAE cita el veredicto real, no un texto fijo de 'conforme'", () => {
  async function ctxConTextoCapturado(): Promise<{ ctx: InformeCtx; parrafos: string[] }> {
    const [{ jsPDF }, { default: autoTableReal }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    const doc = new jsPDF();
    const parrafos: string[] = [];
    let y = 20;
    const ctx: InformeCtx = {
      doc,
      autoTable: autoTableReal,
      get y() {
        return y;
      },
      set y(v: number) {
        y = v;
      },
      checkPage: () => {},
      addParagraph: (texto: string) => {
        parrafos.push(texto);
      },
      addSubsectionTitle: () => {},
    };
    return { ctx, parrafos };
  }

  it("2.17: variación > 50 % vs base → el párrafo dice 'No conforme', no 'respuesta estable'", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.caeSetup = row({ id: "s1", visita_id: V, mas_base_217: 4, ei_base_217: 100 });
    conv.caeMediciones = [row({ id: "m9", visita_id: V, toma_numero: 9, carga_mas: 10, ei: 100 })];

    const { ctx, parrafos } = await ctxConTextoCapturado();
    renderResultadosSeccion(ctx, "2.17", visitaFixture, conv, undefined);
    const texto = parrafos.join(" ");

    expect(texto).toContain("superan la tolerancia del 50 %");
    expect(texto).not.toContain("respuesta estable");
  });

  it("2.18: rango > 30 % entre sensores → el párrafo dice inconsistencia, no 'consistencia'", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.caeMediciones = [2, 3, 4, 5, 6, 7, 8].map((toma_numero, i) =>
      row({
        id: `m${i}`,
        visita_id: V,
        toma_numero,
        carga_mas: toma_numero === 8 ? 20 : 4,
      })
    );

    const { ctx, parrafos } = await ctxConTextoCapturado();
    renderResultadosSeccion(ctx, "2.18", visitaFixture, conv, undefined);
    const texto = parrafos.join(" ");

    expect(texto).toContain("evidencia inconsistencia");
    expect(texto).not.toContain("Lo anterior evidencia consistencia");
  });

  it("2.19: CV > 10 % entre repeticiones → el párrafo dice 'poco repetible', no 'repetible'", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.caeMediciones = [3, 9, 10, 11, 12].map((toma_numero, i) =>
      row({
        id: `m${i}`,
        visita_id: V,
        toma_numero,
        carga_mas: toma_numero === 12 ? 20 : 4,
      })
    );

    const { ctx, parrafos } = await ctxConTextoCapturado();
    renderResultadosSeccion(ctx, "2.19", visitaFixture, conv, undefined);
    const texto = parrafos.join(" ");

    expect(texto).toContain("una respuesta poco repetible");
    expect(texto).not.toContain("una respuesta repetible del sistema");
  });

  it("2.20: variación > 30 % vs base (kVp/espesor) → el párrafo dice compensación inadecuada", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.caeSetup = row({ id: "s1", visita_id: V, mas_base_60kv: 4 });
    conv.caeMediciones = [row({ id: "m1", visita_id: V, toma_numero: 1, carga_mas: 10 })];

    const { ctx, parrafos } = await ctxConTextoCapturado();
    renderResultadosSeccion(ctx, "2.20", visitaFixture, conv, undefined);
    const texto = parrafos.join(" ");

    expect(texto).toContain("compensación inadecuada");
    expect(texto).not.toContain("adecuada compensación");
  });

  it("2.21: diferencia ≥ 0,01 mGy vs base → el párrafo dice variación significativa, no estabilidad", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = [
      row({
        id: "m1",
        visita_id: V,
        tipo_medicion: "sin_rejilla",
        programa_clinico: "Tórax",
        kv_nominal: 70,
        mas_nominal: 4,
        dosis_medida_mgy: 0.5,
        dosis_base_mgy: 0.1,
      }),
    ];

    const { ctx, parrafos } = await ctxConTextoCapturado();
    renderResultadosSeccion(ctx, "2.21", visitaFixture, conv, undefined);
    const texto = parrafos.join(" ");

    expect(texto).toContain("variación significativa");
    expect(texto).not.toContain("evidenciando estabilidad");
  });
});

describe("#122 — 'Análisis' de 2.3/2.4/2.5 cita la desviación/CV real, no re-parsea texto formateado", () => {
  async function ctxConTextoCapturado(): Promise<{ ctx: InformeCtx; parrafos: string[] }> {
    const [{ jsPDF }, { default: autoTableReal }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    const doc = new jsPDF();
    const parrafos: string[] = [];
    let y = 20;
    const ctx: InformeCtx = {
      doc,
      autoTable: autoTableReal,
      get y() {
        return y;
      },
      set y(v: number) {
        y = v;
      },
      checkPage: () => {},
      addParagraph: (texto: string) => {
        parrafos.push(texto);
      },
      addSubsectionTitle: () => {},
    };
    return { ctx, parrafos };
  }

  // `formatDecimal` usa coma decimal ("0,67 %"); `parseFloat` corta ahí y
  // siempre devuelve 0 — por eso el informe mostraba "0,00 %" sin importar
  // los datos reales. Este test reproduce exactamente ese escenario.
  it("2.4: cita la desviación y CV reales (no 0,00 %) cuando es Conforme", async () => {
    const medidos = [0.79, 0.795, 0.8]; // nominal 0,8 s, promedio 0,795 -> desviación y CV > 0
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = medidos.map((tiempo_medido_s, i) =>
      row({
        id: `m${i}`,
        visita_id: V,
        tipo_medicion: "principal",
        grupo_numero: 1,
        toma_numero: i + 1,
        tiempo_nominal_s: 0.8,
        tiempo_medido_s,
      })
    );

    const { ctx, parrafos } = await ctxConTextoCapturado();
    renderResultadosSeccion(ctx, "2.4", visitaFixture, conv, undefined);

    const texto = parrafos.join(" ");
    expect(texto).not.toContain("0,00 %");

    const prom = medidos.reduce((s, v) => s + v, 0) / medidos.length;
    const desvEsperada = (Math.abs(prom - 0.8) / 0.8) * 100;
    const std = Math.sqrt(medidos.reduce((s, v) => s + (v - prom) ** 2, 0) / (medidos.length - 1));
    const cvEsperado = (std / prom) * 100;

    const matchDv = texto.match(/desviaciones máximas de hasta ([\d,.]+) %/);
    const matchCv = texto.match(/coeficientes de variación máximos de ([\d,.]+) %/);
    expect(matchDv).not.toBeNull();
    expect(matchCv).not.toBeNull();
    expect(parseFloat(matchDv![1].replace(",", "."))).toBeCloseTo(desvEsperada, 1);
    expect(parseFloat(matchCv![1].replace(",", "."))).toBeCloseTo(cvEsperado, 1);
  });

  it("2.4: cuando es No conforme, el párrafo también cita la desviación/CV real que hizo fallar la prueba", async () => {
    const medidos = [0.4, 0.42, 0.44]; // nominal 0,8 s — desviación ~47 %, muy por encima del 10 %
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = medidos.map((tiempo_medido_s, i) =>
      row({
        id: `m${i}`,
        visita_id: V,
        tipo_medicion: "principal",
        grupo_numero: 1,
        toma_numero: i + 1,
        tiempo_nominal_s: 0.8,
        tiempo_medido_s,
      })
    );

    const { ctx, parrafos } = await ctxConTextoCapturado();
    renderResultadosSeccion(ctx, "2.4", visitaFixture, conv, undefined);

    const texto = parrafos.join(" ");
    expect(texto).not.toContain("0,00 %");
    // #190: exactitud y repetibilidad van en párrafos separados; la exactitud
    // (la que falla) cita la desviación real y la repetibilidad su CV real.
    expect(texto).toMatch(/desviaciones de hasta \d+,\d+ %/);
    expect(texto).toMatch(/coeficientes de variación máximos de \d+,\d+ %/);
  });

  it("2.5: cita la desviación y CV reales (no 0,00 %) cuando es Conforme", async () => {
    const medidos = [79, 79.5, 80]; // nominal 80 kV, promedio 79,5 -> desviación y CV > 0
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = medidos.map((kv_medido, i) =>
      row({
        id: `m${i}`,
        visita_id: V,
        tipo_medicion: "principal",
        grupo_numero: 1,
        toma_numero: i + 1,
        kv_nominal: 80,
        kv_medido,
      })
    );

    const { ctx, parrafos } = await ctxConTextoCapturado();
    renderResultadosSeccion(ctx, "2.5", visitaFixture, conv, undefined);

    const texto = parrafos.join(" ");
    expect(texto).not.toContain("0,00 %");
    expect(texto).toMatch(/desviaciones máximas de hasta \d+,\d+ %/);
  });

  it("2.3: la desviación total citada en el análisis es la suma real, no la truncada por parseFloat", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    // 4 bordes con 0,5 % de desviación cada uno: individualmente Conforme
    // (< 2 %) y la suma real (2,0 %) también es Conforme (< 4 %). Con el
    // bug, cada "0,5 %" se truncaba a 0 en `parseFloat` y la suma total
    // citada en el texto daba 0 en vez de 2.
    conv.colimacion = row({
      id: "c1",
      visita_id: V,
      sid_cm: 100,
      anodo_nominal: 10,
      anodo_medido: 10.5,
      catodo_nominal: 10,
      catodo_medido: 10.5,
      izquierda_nominal: 10,
      izquierda_medido: 10.5,
      derecha_nominal: 10,
      derecha_medido: 10.5,
      posicion_esfera: "Centro",
    });

    const { ctx, parrafos } = await ctxConTextoCapturado();
    renderResultadosSeccion(ctx, "2.3", visitaFixture, conv, undefined);

    const texto = parrafos.join(" ");
    expect(texto).toContain("cumple con los criterios de aceptación establecidos");
    const match = texto.match(/desviación total fue de ([\d,.]+) %/);
    expect(match).not.toBeNull();
    expect(parseFloat(match![1].replace(",", "."))).toBeCloseTo(2, 0);
  });
});

// ─── Análisis editable en las 21 pruebas ───

type EventoRender =
  | { tipo: "titulo"; texto: string }
  | { tipo: "parrafo"; texto: string }
  | { tipo: "tabla"; head: unknown[] };

/** Ctx real (jsPDF + autoTable) que registra, en orden, títulos, párrafos y tablas. */
async function ctxConRegistro(): Promise<{ ctx: InformeCtx; eventos: EventoRender[] }> {
  const [{ jsPDF }, { default: autoTableReal }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF();
  const eventos: EventoRender[] = [];
  const autoTable: typeof autoTableReal = (d, opts) => {
    eventos.push({ tipo: "tabla", head: (opts.head?.[0] as unknown[]) ?? [] });
    return autoTableReal(d, opts);
  };
  let y = 20;
  const ctx: InformeCtx = {
    doc,
    autoTable,
    get y() {
      return y;
    },
    set y(v: number) {
      y = v;
    },
    checkPage: () => {},
    addParagraph: (texto: string) => {
      eventos.push({ tipo: "parrafo", texto });
    },
    addSubsectionTitle: (_numero: string, titulo: string) => {
      eventos.push({ tipo: "titulo", texto: titulo });
    },
  };
  return { ctx, eventos };
}

const parrafosDe = (eventos: EventoRender[]): string[] =>
  eventos.flatMap((e) => (e.tipo === "parrafo" ? [e.texto] : []));

/** Eventos emitidos después del título "Análisis". */
const trasAnalisis = (eventos: EventoRender[]): EventoRender[] =>
  eventos.slice(eventos.findIndex((e) => e.tipo === "titulo" && e.texto === "Análisis") + 1);

const tiempos24 = (medidos: number[]) =>
  medidos.map((tiempo_medido_s, i) =>
    row({
      id: `m${i}`,
      visita_id: V,
      tipo_medicion: "principal",
      grupo_numero: 1,
      toma_numero: i + 1,
      tiempo_nominal_s: 0.8,
      tiempo_medido_s,
    })
  );

const mtf216 = () =>
  row({
    sid_cm: 100,
    kv_referencia: 70,
    pixel_size_mm: 0.14,
    nyquist_lpmm: 3.57,
    mtf50_horizontal: 1.2,
    mtf20_horizontal: 2.1,
    mtf50_vertical: 1.15,
    mtf20_vertical: 2.05,
  });

const shot221 = (extra: Record<string, unknown> = {}) =>
  row({
    id: "r1",
    visita_id: V,
    tipo_medicion: "sin_rejilla",
    programa_clinico: "Tórax AP",
    kv_nominal: 90,
    mas_nominal: 5,
    dosis_medida_mgy: 0.3258,
    ...extra,
  });

const EDITADO = "Texto de análisis editado a mano por el físico.";

describe("textoAnalisisPredeterminado — texto automático del 'Análisis' de cada prueba", () => {
  it("2.4 conforme: dos párrafos (exactitud y repetibilidad), sin los párrafos de Resultados", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = tiempos24([0.79, 0.795, 0.8]);
    const texto = await textoAnalisisPredeterminado("2.4", visitaFixture, conv, undefined);
    const partes = texto!.split("\n\n");
    expect(partes).toHaveLength(2);
    expect(partes[0]).toMatch(
      /^Los resultados obtenidos evidencian que el tiempo de exposición medido/
    );
    expect(partes[0]).not.toContain("coeficiente");
    expect(partes[1]).toMatch(/^En cuanto a la repetibilidad/);
    expect(partes[1]).toContain("adecuada estabilidad del sistema de temporización");
    expect(partes[1]).not.toContain("desviaci");
    expect(texto).not.toContain("La prueba se llevó a cabo");
  });

  it("2.4 no conforme por exactitud: el párrafo de exactitud cita el incumplimiento y el de repetibilidad no", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = tiempos24([0.4, 0.42, 0.44]);
    const texto = await textoAnalisisPredeterminado("2.4", visitaFixture, conv, undefined);
    const [exactitud, repetibilidad] = texto!.split("\n\n");
    expect(exactitud).toContain("superiores al criterio de aceptación establecido");
    expect(exactitud).toContain("se considera no conforme");
    expect(repetibilidad).toContain("adecuada estabilidad");
  });

  it("2.16: une los tres párrafos con una línea en blanco", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.mtf = mtf216();
    const texto = await textoAnalisisPredeterminado("2.16", visitaFixture, conv, undefined);
    const partes = texto!.split("\n\n");
    expect(partes).toHaveLength(3);
    expect(partes[0]).toMatch(/^Las curvas de MTF obtenidas/);
    expect(partes[2]).toMatch(/^Los valores obtenidos son consistentes/);
  });

  it("coincide con lo que imprime el PDF después del título 'Análisis'", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = [shot221({ dosis_base_mgy: 0.319 })];
    const { ctx, eventos } = await ctxConRegistro();
    renderResultadosSeccion(ctx, "2.21", visitaFixture, conv, undefined);
    const texto = await textoAnalisisPredeterminado("2.21", visitaFixture, conv, undefined);
    expect(texto).toBe(parrafosDe(trasAnalisis(eventos)).join("\n\n"));
  });

  it("sin datos (la prueba no llega a emitir 'Análisis') → null", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    expect(await textoAnalisisPredeterminado("2.4", visitaFixture, conv, undefined)).toBeNull();
  });

  it("2.2: su Análisis lo imprime el generador desde el catálogo → null", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    expect(await textoAnalisisPredeterminado("2.2", visitaFixture, conv, undefined)).toBeNull();
  });
});

describe("conAnalisisPersonalizado — reemplaza el texto del 'Análisis' y conserva las tablas", () => {
  it("2.21 con valores base: reemplaza el párrafo y mantiene la Tabla 2.21.2", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = [shot221({ dosis_base_mgy: 0.319 })];
    const { ctx, eventos } = await ctxConRegistro();
    const personalizado = conAnalisisPersonalizado(ctx, EDITADO);
    renderResultadosSeccion(personalizado.ctx, "2.21", visitaFixture, conv, undefined);
    personalizado.flush();

    const analisis = trasAnalisis(eventos);
    expect(parrafosDe(analisis)).toEqual([EDITADO]);
    expect(analisis.some((e) => e.tipo === "tabla" && e.head.includes("Cumple"))).toBe(true);
  });

  it("2.21 sin valores base: la edición también se aplica", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = [shot221()];
    const { ctx, eventos } = await ctxConRegistro();
    const personalizado = conAnalisisPersonalizado(ctx, EDITADO);
    renderResultadosSeccion(personalizado.ctx, "2.21", visitaFixture, conv, undefined);
    personalizado.flush();

    expect(parrafosDe(trasAnalisis(eventos))).toEqual([EDITADO]);
    expect(parrafosDe(eventos).join(" ")).not.toContain("No se dispone de valores de referencia");
  });

  it("2.16: imprime el texto una sola vez y suprime los párrafos automáticos restantes", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.mtf = mtf216();
    const { ctx, eventos } = await ctxConRegistro();
    const personalizado = conAnalisisPersonalizado(ctx, EDITADO);
    renderResultadosSeccion(personalizado.ctx, "2.16", visitaFixture, conv, undefined);
    personalizado.flush();

    expect(parrafosDe(trasAnalisis(eventos))).toEqual([EDITADO]);
  });

  it("los párrafos anteriores al título 'Análisis' pasan intactos", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = tiempos24([0.79, 0.795, 0.8]);
    const { ctx: ctxBase, eventos: sinEditar } = await ctxConRegistro();
    renderResultadosSeccion(ctxBase, "2.4", visitaFixture, conv, undefined);

    const { ctx, eventos } = await ctxConRegistro();
    const personalizado = conAnalisisPersonalizado(ctx, EDITADO);
    renderResultadosSeccion(personalizado.ctx, "2.4", visitaFixture, conv, undefined);
    personalizado.flush();

    const antes = (evs: EventoRender[]) =>
      evs.slice(
        0,
        evs.findIndex((e) => e.tipo === "titulo" && e.texto === "Análisis")
      );
    expect(antes(eventos)).toEqual(antes(sinEditar));
    expect(parrafosDe(antes(eventos)).length).toBeGreaterThan(0);
    expect(parrafosDe(trasAnalisis(eventos))).toEqual([EDITADO]);
  });

  it("2.20 (párrafos y tablas intercalados): un solo texto y las dos tablas de análisis", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    const { ctx, eventos } = await ctxConRegistro();
    const personalizado = conAnalisisPersonalizado(ctx, EDITADO);
    renderResultadosSeccion(personalizado.ctx, "2.20", visitaFixture, conv, undefined);
    personalizado.flush();

    const analisis = trasAnalisis(eventos);
    expect(parrafosDe(analisis)).toEqual([EDITADO]);
    expect(analisis.filter((e) => e.tipo === "tabla")).toHaveLength(2);
    expect(analisis[0]).toEqual({ tipo: "parrafo", texto: EDITADO });
  });

  it("flush imprime el texto cuando el bloque 'Análisis' no emitió ningún párrafo (solo tabla)", async () => {
    const { ctx, eventos } = await ctxConRegistro();
    const personalizado = conAnalisisPersonalizado(ctx, EDITADO);
    personalizado.ctx.addSubsectionTitle("9.9.5.", "Análisis");
    personalizado.ctx.autoTable(personalizado.ctx.doc, {
      head: [["Parámetro"]],
      body: [["x"]],
      startY: personalizado.ctx.y,
    });
    expect(parrafosDe(eventos)).toEqual([]);
    personalizado.flush();
    personalizado.flush();
    expect(eventos.map((e) => e.tipo)).toEqual(["titulo", "tabla", "parrafo"]);
    expect(parrafosDe(eventos)).toEqual([EDITADO]);
  });

  it("si la prueba nunca emite el título 'Análisis', no imprime nada adicional", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    const { ctx, eventos } = await ctxConRegistro();
    const personalizado = conAnalisisPersonalizado(ctx, EDITADO);
    renderResultadosSeccion(personalizado.ctx, "2.4", visitaFixture, conv, undefined);
    personalizado.flush();
    expect(parrafosDe(eventos)).not.toContain(EDITADO);
  });

  it("un título posterior al 'Análisis' cierra el bloque: sus párrafos no se suprimen", async () => {
    const { ctx, eventos } = await ctxConRegistro();
    const personalizado = conAnalisisPersonalizado(ctx, EDITADO);
    personalizado.ctx.addSubsectionTitle("9.9.5.", "Análisis");
    personalizado.ctx.addSubsectionTitle("9.9.6.", "Criterio de aceptación");
    personalizado.ctx.addParagraph("Texto del criterio.");
    personalizado.flush();
    expect(eventos).toEqual([
      { tipo: "titulo", texto: "Análisis" },
      { tipo: "parrafo", texto: EDITADO },
      { tipo: "titulo", texto: "Criterio de aceptación" },
      { tipo: "parrafo", texto: "Texto del criterio." },
    ]);
  });

  it("el cursor `y` del ctx decorado lee y escribe sobre el ctx original", async () => {
    const { ctx } = await ctxConRegistro();
    const personalizado = conAnalisisPersonalizado(ctx, EDITADO);
    personalizado.ctx.y = 123;
    expect(ctx.y).toBe(123);
    ctx.y = 45;
    expect(personalizado.ctx.y).toBe(45);
  });
});

describe("recopilarDatosConv({ sinImagenes }) e inyectarDatosEquipo — carga liviana para el editor", () => {
  it("sinImagenes: no descarga evidencias y deja las fotos vacías, con el resto de datos intacto", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await db.conv_evidencias.add(
      row({
        id: "ev-montaje",
        visita_id: V,
        prueba_codigo: "2.3",
        slot: "montaje_colimacion",
        url_storage: "https://example.com/montaje.jpg",
        ...ok,
      })
    );
    await db.conv_mediciones.add(row({ id: "m1", visita_id: V, punto_numero: 1, ...ok }));

    const d = await recopilarDatosConv(V, { sinImagenes: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(d.fotos23).toEqual([]);
    expect(d.fotos212).toEqual([]);
    expect(d.planoRadiometrico).toBeUndefined();
    expect(d.mediciones.map((m) => m.id)).toEqual(["m1"]);
    expect(d.secciones).toHaveLength(21);
    vi.unstubAllGlobals();
  });

  it("inyectarDatosEquipo copia sistema_adquisicion y aplica true por defecto a reporta_di/reporta_tei", async () => {
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    inyectarDatosEquipo(conv, row({ sistema_adquisicion: "Digital (DR)", reporta_di: false }));
    expect(conv.sistema_adquisicion).toBe("Digital (DR)");
    expect(conv.reporta_di).toBe(false);
    expect(conv.reporta_tei).toBe(true);

    inyectarDatosEquipo(conv, undefined);
    expect(conv.sistema_adquisicion).toBeUndefined();
    expect(conv.reporta_di).toBe(true);
    expect(conv.reporta_tei).toBe(true);
  });
});

describe("inyectarDatosEquipo — tipo de instalación (#187)", () => {
  it("copia tipo_instalacion; sin marcar → fijo", async () => {
    const conv = (await recopilarDatosConv(V)) as DatosConvencional;
    inyectarDatosEquipo(conv, row({ tipo_instalacion: "portatil" }));
    expect(conv.tipo_instalacion).toBe("portatil");
    inyectarDatosEquipo(conv, row({}));
    expect(conv.tipo_instalacion).toBe("fijo");
  });

  it("portátil sin secciones guardadas: el CAE arranca en 'No aplica', el resto aplica", async () => {
    const conv = (await recopilarDatosConv(V)) as DatosConvencional;
    inyectarDatosEquipo(conv, row({ tipo_instalacion: "portatil" }));
    const apagadas = conv.secciones.filter((s) => !s.incluida).map((s) => s.prueba_codigo);
    expect(apagadas).toEqual(["2.17", "2.18", "2.19", "2.20"]);
  });

  it("portátil con secciones guardadas: respeta el switch del ingeniero", async () => {
    await db.conv_informe_secciones.add(
      row({ id: "s17", visita_id: V, prueba_codigo: "2.17", orden: 17, incluida: true, ...ok })
    );
    const conv = (await recopilarDatosConv(V)) as DatosConvencional;
    inyectarDatosEquipo(conv, row({ tipo_instalacion: "portatil" }));
    expect(conv.secciones.find((s) => s.prueba_codigo === "2.17")?.incluida).toBe(true);
  });
});

describe("analisisPredeterminadoDeVisita — predeterminado del editor leído de la base local", () => {
  it("arma el texto con las mediciones guardadas de la visita", async () => {
    await db.visitas.add(row({ id: V, estado_visita: "en_progreso" }));
    await db.conv_raysafe_mediciones.bulkAdd(
      [0.4, 0.42, 0.44].map((tiempo_medido_s, i) =>
        row({
          id: `m${i}`,
          visita_id: V,
          tipo_medicion: "principal",
          grupo_numero: 1,
          toma_numero: i + 1,
          tiempo_nominal_s: 0.8,
          tiempo_medido_s,
          ...ok,
        })
      )
    );
    const texto = await analisisPredeterminadoDeVisita(V, "2.4");
    expect(texto).toContain("superiores al criterio de aceptación establecido");
  });

  it("toma reporta_di del equipo de la visita (2.9 sin D.I.)", async () => {
    await db.equipos.add(row({ id: "eq-1", reporta_di: false }));
    await db.visitas.add(row({ id: V, equipo_id: "eq-1", estado_visita: "en_progreso" }));
    await db.conv_ddi_mediciones.add(
      row({ id: "dd0", visita_id: V, grupo: 1, toma_numero: 1, ei: 100, ei_base: 100, ...ok })
    );
    const texto = await analisisPredeterminadoDeVisita(V, "2.9");
    expect(texto).toMatch(/^El valor del indicador de exposición \(EI\) presenta variación/);
  });

  it("visita inexistente o prueba sin datos → null", async () => {
    expect(await analisisPredeterminadoDeVisita("no-existe", "2.4")).toBeNull();
    await db.visitas.add(row({ id: V, estado_visita: "en_progreso" }));
    expect(await analisisPredeterminadoDeVisita(V, "2.4")).toBeNull();
  });
});

describe("Estándar de documentación — tablas, rótulos y figuras", () => {
  const PNG_1X1 =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

  function tamanoAntesDe(text: string, marca: string): number | undefined {
    const i = text.indexOf(marca);
    if (i < 0) return undefined;
    const tfs = [...text.slice(0, i).matchAll(/\/F\d+ ([\d.]+) Tf/g)];
    return tfs.length ? Number(tfs[tfs.length - 1][1]) : undefined;
  }

  async function convConDatos(): Promise<DatosConvencional> {
    const conv = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.mediciones = [
      row({ id: "m1", visita_id: V, punto_numero: 1, ubicacion_descripcion: "Puerta" }),
    ];
    conv.ddiMediciones = [
      row({ id: "dd0", visita_id: V, grupo: 1, toma_numero: 1, ei: 100, ei_base: 100 }),
    ];
    conv.uniformidadCr = [row({ id: "u1", visita_id: V, ei: 100, serie_cassette: "S1" })];
    return conv;
  }

  it("todas las tablas de las 21 pruebas usan los márgenes de página y fuente ≥ 7,5 pt", async () => {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const conv = await convConDatos();
    for (let i = 1; i <= 21; i++) {
      renderResultadosSeccion(ctx, `2.${i}`, visitaFixture, conv, undefined);
    }
    expect(tablas.length).toBeGreaterThan(10);
    for (const t of tablas) {
      const margin = t.opts.margin as Record<string, number>;
      expect(margin.top, JSON.stringify(t.head)).toBe(22.5);
      expect(margin.bottom, JSON.stringify(t.head)).toBe(18);
      expect(margin.right, JSON.stringify(t.head)).toBe(20);
      expect(margin.left, JSON.stringify(t.head)).toBeGreaterThanOrEqual(21);
      const head = t.opts.headStyles as { fontSize?: number } | undefined;
      const body = t.opts.bodyStyles as { fontSize?: number } | undefined;
      const styles = t.opts.styles as { fontSize?: number } | undefined;
      const tam = [head?.fontSize, body?.fontSize, styles?.fontSize].filter(
        (v): v is number => v != null
      );
      expect(tam.length, JSON.stringify(t.head)).toBeGreaterThan(0);
      for (const v of tam) expect(v, JSON.stringify(t.head)).toBeGreaterThanOrEqual(7.5);
    }
  });

  it("rótulo de tabla a 8,5 pt", async () => {
    const { ctx } = await ctxConTablasCapturadas();
    renderResultadosSeccion(ctx, "2.1", visitaFixture, await convConDatos(), undefined);
    expect(tamanoAntesDe(ctx.doc.output(), "(Tabla 2.1.1.")).toBe(8.5);
  });

  it("pie de figura a 8,5 pt", async () => {
    const { ctx } = await ctxConTablasCapturadas();
    const conv = await convConDatos();
    conv.fotos24 = [{ label: "Montaje", dataUrl: PNG_1X1, width: 100, height: 100 }];
    renderEvidenciaGrafica(ctx, conv, "2.4");
    expect(tamanoAntesDe(ctx.doc.output(), "(Fig. 2.4.1.")).toBe(8.5);
  });

  it("diagrama radiométrico lleva pie de figura Fig. 2.1.1 a 8,5 pt", async () => {
    const { ctx } = await ctxConTablasCapturadas();
    const conv = await convConDatos();
    conv.planoRadiometrico = { dataUrl: PNG_1X1, width: 100, height: 100 };
    renderDiagramaRadiometrico(ctx, conv, 7);
    const pdf = ctx.doc.output();
    expect(pdf).toContain("(Fig. 2.1.1. Diagrama Radiom\xe9trico)");
    expect(tamanoAntesDe(pdf, "(Fig. 2.1.1.")).toBe(8.5);
  });

  it("diagrama radiométrico reserva título + imagen + pie como un bloque (sin título huérfano)", async () => {
    const { ctx } = await ctxConTablasCapturadas();
    const conv = await convConDatos();
    conv.planoRadiometrico = { dataUrl: PNG_1X1, width: 100, height: 100 };
    const keeps: (number | undefined)[] = [];
    ctx.addSubsectionTitle = (_n, _t, keepWithMm) => keeps.push(keepWithMm);
    const yAntes = ctx.y;
    renderDiagramaRadiometrico(ctx, conv, 7);
    // El bloque reservado con el título cubre todo lo que se dibuja después.
    expect(keeps).toHaveLength(1);
    expect(keeps[0]).toBeGreaterThanOrEqual(ctx.y - yAntes);
  });
});

describe("2.2.4 — párrafo de ubicación física (#197)", () => {
  it("usa el texto del ingeniero tal cual, sin el prefijo fijo 'El equipo se encuentra ubicado en el'", () => {
    const texto = "El equipo de rayos X es de uso exclusivo en la sala de rayos X.";
    expect(textoUbicacionFisica(texto)).toBe(texto);
  });

  it("no duplica el punto final cuando el texto ya termina en punto", () => {
    expect(textoUbicacionFisica("Sala de rayos X del primer piso.")).toBe(
      "Sala de rayos X del primer piso."
    );
  });

  it("no agrega puntuación: el texto termina como lo escribió el ingeniero", () => {
    expect(textoUbicacionFisica("Sala de rayos X del primer piso")).toBe(
      "Sala de rayos X del primer piso"
    );
    expect(textoUbicacionFisica("Las descripciones de las barreras son las siguientes:")).toBe(
      "Las descripciones de las barreras son las siguientes:"
    );
  });

  it("recorta espacios y no devuelve párrafo cuando el texto está vacío", () => {
    expect(textoUbicacionFisica("  Sala 1  ")).toBe("Sala 1");
    expect(textoUbicacionFisica("   ")).toBeUndefined();
    expect(textoUbicacionFisica(undefined)).toBeUndefined();
  });
});

// ─── #199: valores capturados se muestran exactos; calculados con precisión coherente ───

describe("#199 — el informe muestra los valores capturados exactos, sin redondear", () => {
  async function ctxTablasYTexto(): Promise<{
    ctx: InformeCtx;
    tablas: TablaCapturada[];
    parrafos: string[];
  }> {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const parrafos: string[] = [];
    ctx.addParagraph = (texto: string) => {
      parrafos.push(texto);
    };
    return { ctx, tablas, parrafos };
  }

  const colimacion = (extra: Record<string, unknown> = {}) =>
    row({
      id: "c1",
      visita_id: V,
      sid_cm: 100,
      tecnica_kv: 70,
      tecnica_mas: 2.25,
      anodo_nominal: 9.0,
      anodo_medido: 8.5,
      catodo_nominal: 7.0,
      catodo_medido: 6.5,
      izquierda_nominal: 10,
      izquierda_medido: 10.3,
      derecha_nominal: 10,
      derecha_medido: 10.3,
      posicion_esfera: "Centro",
      ...extra,
    });

  it("2.1: la técnica muestra kV, mA, mAs y tiempo tal cual se capturaron", async () => {
    const { ctx, tablas } = await ctxTablasYTexto();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.setup = row({
      id: "s1",
      visita_id: V,
      tecnica_kv: 81.5,
      tecnica_ma: 12.5,
      tecnica_mas: 2.5,
      tecnica_tiempo_s: 0.125,
    });
    renderResultadosSeccion(ctx, "2.1", visitaFixture, conv, undefined);

    const tecnica = tablas.find((t) => t.body[0]?.[0] === "Tensión (kV)");
    expect(tecnica).toBeDefined();
    expect(tecnica!.body[0]).toEqual(["Tensión (kV)", "81,5", "Tiempo (s)", "0,125"]);
    expect(tecnica!.body[1]).toEqual(["Corriente (mA)", "12,5", "Exposición (mAs)", "2,5"]);

    const carga = tablas.find((t) => t.head.includes("Parámetro"));
    const filaI = carga!.body.find((f) => String(f[0]).startsWith("Corriente utilizada"));
    expect(filaI![1]).toBe("12,5");
  });

  it("2.1: la lectura de tasa de dosis no se rellena con ceros", async () => {
    const { ctx, tablas } = await ctxTablasYTexto();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.mediciones = [row({ id: "m1", visita_id: V, punto_numero: 1, tasa_dosis_msv_h: 0.0025 })];
    renderResultadosSeccion(ctx, "2.1", visitaFixture, conv, undefined);
    const tabla211 = tablas.find((t) => t.head.includes("Lectura (mSv/h)"));
    expect(tabla211!.body[0][2]).toBe("0,0025");
  });

  it("2.3: campo luminoso 9,0 / radiación 8,5 → '9' | '8,5' (no '9' | '9')", async () => {
    const { ctx, tablas } = await ctxTablasYTexto();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.colimacion = colimacion();
    renderResultadosSeccion(ctx, "2.3", visitaFixture, conv, undefined);

    const tabla = tablas.find((t) => t.body.some((f) => f[0] === "Ánodo (cabeza)"));
    expect(tabla).toBeDefined();
    const anodo = tabla!.body.find((f) => f[0] === "Ánodo (cabeza)")!;
    const catodo = tabla!.body.find((f) => f[0] === "Cátodo (pies)")!;
    expect(anodo.slice(1, 4)).toEqual(["9", "8,5", "0,5"]);
    expect(catodo.slice(1, 4)).toEqual(["7", "6,5", "0,5"]);
  });

  it("2.3: la técnica (kV, mAs, SID) se muestra exacta", async () => {
    const { ctx, tablas } = await ctxTablasYTexto();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.colimacion = colimacion({ tecnica_kv: 81.5, sid_cm: 100.5 });
    renderResultadosSeccion(ctx, "2.3", visitaFixture, conv, undefined);
    const tecnica = tablas.find((t) => t.body[0]?.[0] === "Tensión (kV)");
    expect(tecnica!.body[0]).toEqual([
      "Tensión (kV)",
      "81,5",
      "Exposición (mAs)",
      "2,25",
      "Distancia foco-receptor, SID (cm)",
      "100,5",
    ]);
  });

  it("2.3: el análisis cita la variación total con 1 decimal (1,6 %, no 2 %)", async () => {
    const { ctx, parrafos } = await ctxTablasYTexto();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.colimacion = colimacion();
    renderResultadosSeccion(ctx, "2.3", visitaFixture, conv, undefined);
    const texto = parrafos.join(" ");
    expect(texto).toContain("la desviación total fue de 1,6 %");
  });

  it("2.17: carga 0,25 mAs se muestra '0,25' en el registro y en el análisis", async () => {
    const { ctx, tablas } = await ctxTablasYTexto();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.caeSetup = row({ id: "s1", visita_id: V, mas_base_217: 0.25, ei_base_217: 100 });
    conv.caeMediciones = [
      row({ id: "m9", visita_id: V, toma_numero: 9, kv_nominal: 70, carga_mas: 0.25, ei: 100 }),
    ];
    renderResultadosSeccion(ctx, "2.17", visitaFixture, conv, undefined);

    const registro = tablas.find((t) => t.head.includes("Posición Sensor CAE"));
    expect(registro!.body[0][4]).toBe("0,25");
    const analisis = tablas.find((t) => t.head.includes("% Variación"));
    expect(analisis!.body[0].slice(1, 4)).toEqual(["0,25", "0,25", "0,0 %"]);
  });

  it("2.19: promedio y desviación de mAs con la misma precisión (3 decimales); CV con 1", async () => {
    const { ctx, tablas } = await ctxTablasYTexto();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.caeMediciones = [3, 9, 10, 11, 12].map((toma, i) =>
      row({
        id: `m${toma}`,
        visita_id: V,
        toma_numero: toma,
        carga_mas: [2.5, 2.5, 2.5, 2.5, 2.6][i],
        ei: 100,
      })
    );
    renderResultadosSeccion(ctx, "2.19", visitaFixture, conv, undefined);
    const analisis = tablas.find((t) => t.head.includes("Desviación estándar"));
    const [, prom, desv, cv] = analisis!.body[0];
    expect(prom).toBe("2,520");
    expect(desv).toBe("0,045");
    expect(cv).toBe("1,8 %");
  });

  it("2.18: el promedio de EI usa 1 decimal, igual que 2.19", async () => {
    const { ctx, tablas } = await ctxTablasYTexto();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.caeMediciones = [2, 3].map((toma, i) =>
      row({ id: `m${toma}`, visita_id: V, toma_numero: toma, carga_mas: 2.5, ei: [100, 101][i] })
    );
    renderResultadosSeccion(ctx, "2.18", visitaFixture, conv, undefined);
    const analisis = tablas.find((t) => t.head.includes("Valor promedio"));
    expect(analisis!.body[0][1]).toBe("2,500");
    expect(analisis!.body[1][1]).toBe("100,5");
  });

  it("2.17: EI y D.I. capturados se muestran con coma decimal, no con punto", async () => {
    const { ctx, tablas } = await ctxTablasYTexto();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.caeMediciones = [
      row({
        id: "m9",
        visita_id: V,
        toma_numero: 9,
        kv_nominal: 70,
        carga_mas: 2.5,
        ei: 250.5,
        di: 0.12,
      }),
    ];
    renderResultadosSeccion(ctx, "2.17", visitaFixture, conv, undefined);

    const registro = tablas.find((t) => t.head.includes("Posición Sensor CAE"));
    expect(registro!.body[0]).toContain("250,5");
    expect(registro!.body[0]).toContain("0,12");
    expect(registro!.body[0]).not.toContain("250.5");
  });

  it("2.16: SID, kV, píxel y Nyquist de las condiciones de medición usan coma decimal", async () => {
    const { ctx, parrafos } = await ctxTablasYTexto();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.mtf = row({
      id: "mtf1",
      visita_id: V,
      distancia_foco_sensor_cm: 100.5,
      tecnica_kv: 70.5,
      pixel_size_mm: 0.143,
      mtf50_horizontal: 1.2,
    });
    renderResultadosSeccion(ctx, "2.16", visitaFixture, conv, undefined);

    const condiciones = parrafos.find((p) => p.includes("frecuencia de Nyquist"));
    expect(condiciones).toContain("100,5 cm");
    expect(condiciones).toContain("70,5 kVp");
    expect(condiciones).toContain("0,143 mm");
    expect(condiciones).toContain("3,5 lp/mm");
  });

  it("2.21: las distancias d1 y d2 usan coma decimal", async () => {
    const { ctx, parrafos } = await ctxTablasYTexto();
    const conv: DatosConvencional = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeSetup = row({
      id: "rs1",
      visita_id: V,
      distancia_foco_sensor_d1_cm: 90.5,
      distancia_foco_detector_d2_cm: 100,
    });
    renderResultadosSeccion(ctx, "2.21", visitaFixture, conv, undefined);

    expect(parrafos).toContain("Distancia foco-sensor d1 (cm): 90,5");
    expect(parrafos).toContain("Distancia foco-detector de imagen d2 (cm): 100");
  });
});

// ─── #189: el informe muestra solo los parámetros nominales que muestra la consola ───

describe("#189 — el informe solo muestra los parámetros que muestra la consola", () => {
  async function ctxCaptura() {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const parrafos: string[] = [];
    ctx.addParagraph = (texto: string) => {
      parrafos.push(texto);
    };
    return { ctx, tablas, parrafos };
  }

  /** Texto de una celda de autoTable (string, número o `{ content }`). */
  const celda = (c: unknown): string =>
    c != null && typeof c === "object" && "content" in c
      ? String((c as { content: unknown }).content)
      : String(c);

  /** Todo el texto de las tablas y párrafos capturados, para buscar rótulos. */
  function textoCompleto(tablas: TablaCapturada[], parrafos: string[]): string {
    const deTablas = tablas.flatMap((t) => [
      ...t.head.map(celda),
      ...t.body.flatMap((fila) => fila.map(celda)),
    ]);
    return [...deTablas, ...parrafos].join("\n");
  }

  async function convCon(
    parametros: DatosConvencional["parametros_consola"]
  ): Promise<DatosConvencional> {
    const conv = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.parametros_consola = parametros;
    return conv;
  }

  const KV_MAS = ["kv", "mas"] as const;

  it("inyectarDatosEquipo copia parametros_consola del equipo (sin dato → null)", async () => {
    const conv = (await recopilarDatosConv(V)) as DatosConvencional;
    inyectarDatosEquipo(conv, row({ parametros_consola: ["kv", "mas"] }));
    expect(conv.parametros_consola).toEqual(["kv", "mas"]);
    inyectarDatosEquipo(conv, row({}));
    expect(conv.parametros_consola).toBeNull();
  });

  // ── 2.1 ──
  const setup21 = () =>
    row({
      id: "s1",
      visita_id: V,
      tecnica_kv: 81.5,
      tecnica_ma: 12.5,
      tecnica_mas: 2.5,
      tecnica_tiempo_s: 0.125,
      fondo_natural_usv_h: 100,
    });

  it("2.1: null → técnica 2x2 y 'Corriente utilizada' como hoy", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon(null);
    conv.setup = setup21();
    renderResultadosSeccion(ctx, "2.1", visitaFixture, conv, undefined);
    const tecnica = tablas.find((t) => t.body[0]?.[0] === "Tensión (kV)")!;
    expect(tecnica.body[0]).toEqual(["Tensión (kV)", "81,5", "Tiempo (s)", "0,125"]);
    expect(tecnica.body[1]).toEqual(["Corriente (mA)", "12,5", "Exposición (mAs)", "2,5"]);
    expect(celda(tecnica.body[2][0])).toBe("Fondo natural (mSv/h)");
    const carga = tablas.find((t) => t.head.includes("Parámetro"))!;
    const filas = carga.body.map((f) => celda(f[0]));
    expect(filas).toContain("Corriente utilizada en la prueba I (mA)");
    expect(filas).not.toContain("Exposición utilizada en la prueba (mAs)");
  });

  it("2.1: [kv, mas] → la técnica se reacomoda sin huecos y sin mA ni tiempo", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon([...KV_MAS]);
    conv.setup = setup21();
    renderResultadosSeccion(ctx, "2.1", visitaFixture, conv, undefined);
    const tecnica = tablas.find((t) => t.body[0]?.[0] === "Tensión (kV)")!;
    expect(tecnica.body[0]).toEqual(["Tensión (kV)", "81,5", "Exposición (mAs)", "2,5"]);
    expect(celda(tecnica.body[1][0])).toBe("Fondo natural (mSv/h)");
    expect(tecnica.body).toHaveLength(2);
    const texto = textoCompleto([tecnica], []);
    expect(texto).not.toContain("Corriente (mA)");
    expect(texto).not.toContain("Tiempo (s)");
  });

  it("2.1: cantidad impar de parámetros → el último ocupa la fila completa", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon(["kv", "ma", "mas"]);
    conv.setup = setup21();
    renderResultadosSeccion(ctx, "2.1", visitaFixture, conv, undefined);
    const tecnica = tablas.find((t) => t.body[0]?.[0] === "Tensión (kV)")!;
    expect(tecnica.body[0]).toEqual(["Tensión (kV)", "81,5", "Corriente (mA)", "12,5"]);
    expect(tecnica.body[1][0]).toBe("Exposición (mAs)");
    expect(celda(tecnica.body[1][1])).toBe("2,5");
    expect((tecnica.body[1][1] as { colSpan?: number }).colSpan).toBe(3);
    expect(tecnica.body[1]).toHaveLength(2);
  });

  it("2.1: sin 'ma' → la carga de trabajo cita la exposición (mAs) de la prueba", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon([...KV_MAS]);
    conv.setup = setup21();
    renderResultadosSeccion(ctx, "2.1", visitaFixture, conv, undefined);
    const carga = tablas.find((t) => t.head.includes("Parámetro"))!;
    const fila = carga.body.find((f) => celda(f[0]) === "Exposición utilizada en la prueba (mAs)");
    expect(fila).toBeDefined();
    expect(fila![1]).toBe("2,5");
    expect(carga.body.some((f) => celda(f[0]).startsWith("Corriente utilizada"))).toBe(false);
  });

  // ── 2.3 ──
  const colim = () =>
    row({ id: "c1", visita_id: V, sid_cm: 100, tecnica_kv: 70, tecnica_mas: 2.25 });

  /** Suma de anchos de columna de la tabla de condiciones de la 2.3. */
  function anchoTotal(t: TablaCapturada): number {
    const cols = t.opts.columnStyles as Record<string, { cellWidth: number }>;
    return Object.values(cols).reduce((a, c) => a + c.cellWidth, 0);
  }

  it("2.3: null → Tensión/Exposición/SID en 6 columnas de 169 mm, como hoy", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon(null);
    conv.colimacion = colim();
    renderResultadosSeccion(ctx, "2.3", visitaFixture, conv, undefined);
    const cond = tablas.find((t) => celda(t.body[0]?.[0]) === "Tensión (kV)")!;
    expect(cond.body[0]).toHaveLength(6);
    const cols = cond.opts.columnStyles as Record<string, { cellWidth: number }>;
    expect(Object.values(cols).map((c) => c.cellWidth)).toEqual([28, 20, 32, 20, 51, 18]);
  });

  it("2.3: sin 'mas' → se quita el par Exposición y el resto sigue llenando 169 mm", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon(["kv", "ma"]);
    conv.colimacion = colim();
    renderResultadosSeccion(ctx, "2.3", visitaFixture, conv, undefined);
    const cond = tablas.find((t) => celda(t.body[0]?.[0]) === "Tensión (kV)")!;
    expect(cond.body[0].map(celda)).toEqual([
      "Tensión (kV)",
      "70",
      "Distancia foco-receptor, SID (cm)",
      "100",
    ]);
    expect(Object.keys(cond.opts.columnStyles as object)).toHaveLength(4);
    expect(anchoTotal(cond)).toBeCloseTo(169, 6);
  });

  it("2.3: sin 'kv' → la fila arranca en Exposición y llena 169 mm", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon(["mas"]);
    conv.colimacion = colim();
    renderResultadosSeccion(ctx, "2.3", visitaFixture, conv, undefined);
    const cond = tablas.find((t) => celda(t.body[0]?.[0]) === "Exposición (mAs)")!;
    expect(cond.body[0]).toHaveLength(4);
    expect(textoCompleto([cond], [])).not.toContain("Tensión");
    expect(anchoTotal(cond)).toBeCloseTo(169, 6);
  });

  // ── 2.7 ──
  const shots27 = () => [
    row({
      id: "m1",
      visita_id: V,
      tipo_medicion: "principal",
      kv_nominal: 80,
      grupo_numero: 2,
      mas_nominal: 10,
      toma_numero: 1,
      dosis_medida_mgy: 0.5,
    }),
  ];

  it("2.7: null → tensión programada, columna de mAs nominal y '80 kV y aproximadamente 10 mAs'", async () => {
    const { ctx, tablas, parrafos } = await ctxCaptura();
    const conv = await convCon(null);
    conv.raysafeMediciones = shots27();
    renderResultadosSeccion(ctx, "2.7", visitaFixture, conv, undefined);
    const texto = textoCompleto(tablas, parrafos);
    expect(texto).toContain("Tensión programada: 80 kVp");
    expect(texto).toContain("Exposición nominal (mAs)");
    expect(texto).toContain("(80 kV y aproximadamente 10 mAs)");
    const t271 = tablas.find((t) => t.head.includes("Rendimiento (µGy/mAs)"))!;
    expect(t271.opts.columnStyles).toEqual({ 0: { cellWidth: 38 } });
  });

  it("2.7: solo ['ma', 'tiempo'] → sin tensión programada; el mAs nominal se muestra siempre (la linealidad es respecto al mAs)", async () => {
    const { ctx, tablas, parrafos } = await ctxCaptura();
    const conv = await convCon(["ma", "tiempo"]);
    conv.raysafeMediciones = shots27();
    renderResultadosSeccion(ctx, "2.7", visitaFixture, conv, undefined);
    const texto = textoCompleto(tablas, parrafos);
    expect(texto).not.toContain("Tensión programada");
    expect(texto).toContain("Exposición nominal (mAs)");
    expect(texto).not.toContain("80 kV y aproximadamente");
    expect(texto).not.toContain("evaluados a 80 kV");
    expect(texto).toContain("condiciones de irradiación (aproximadamente 10 mAs).");
    expect(texto).toContain("Rendimiento (µGy/mAs)");
    const t271 = tablas.find((t) => t.head.includes("Rendimiento (µGy/mAs)"))!;
    expect(t271.head).toHaveLength(4);
    expect(t271.body[0]).toHaveLength(4);
  });

  it("2.7: [kv, mas] → conserva tensión y mAs (sin cambios respecto a hoy)", async () => {
    const { ctx, tablas, parrafos } = await ctxCaptura();
    const conv = await convCon([...KV_MAS]);
    conv.raysafeMediciones = shots27();
    renderResultadosSeccion(ctx, "2.7", visitaFixture, conv, undefined);
    const texto = textoCompleto(tablas, parrafos);
    expect(texto).toContain("Tensión programada: 80 kVp");
    expect(texto).toContain("Exposición nominal (mAs)");
    expect(texto).toContain("(80 kV y aproximadamente 10 mAs)");
  });

  it("2.7: [kv, ma] → la carga se cita igual: '(80 kV y aproximadamente 10 mAs)'", async () => {
    const { ctx, parrafos } = await ctxCaptura();
    const conv = await convCon(["kv", "ma"]);
    conv.raysafeMediciones = shots27();
    renderResultadosSeccion(ctx, "2.7", visitaFixture, conv, undefined);
    expect(parrafos.join("\n")).toContain(
      "condiciones de irradiación (80 kV y aproximadamente 10 mAs)."
    );
  });

  // ── 2.8 ──
  const shots28 = () => [
    row({
      id: "m1",
      visita_id: V,
      tipo_medicion: "kerma",
      toma_numero: 1,
      kv_nominal: 70,
      mas_nominal: 10,
      dosis_medida_mgy: 0.5,
      ancho_irradiacion_cm: 10,
      largo_irradiacion_cm: 10,
      dap_nominal: 50,
    }),
  ];

  it("2.8: null → Tensión y Carga como hoy", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon(null);
    conv.raysafeMediciones = shots28();
    renderResultadosSeccion(ctx, "2.8", visitaFixture, conv, undefined);
    const t = tablas.find((x) => x.head.includes("Factor de corrección"))!;
    expect(t.head.slice(0, 2)).toEqual(["Tensión (kV)", "Carga (mAs)"]);
    expect(t.opts.columnStyles).toEqual({ 4: { cellWidth: 32 } });
  });

  it("2.8: solo 'mas' → sin columna de tensión; el ancho fijo sigue en 'Factor de corrección'", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon(["mas"]);
    conv.raysafeMediciones = shots28();
    renderResultadosSeccion(ctx, "2.8", visitaFixture, conv, undefined);
    const t = tablas.find((x) => x.head.includes("Factor de corrección"))!;
    expect(t.head).not.toContain("Tensión (kV)");
    expect(t.head[0]).toBe("Carga (mAs)");
    expect(t.body[0][0]).toBe("10");
    expect(t.body[0]).toHaveLength(4);
    expect(t.opts.columnStyles).toEqual({ 3: { cellWidth: 32 } });
  });

  // ── 2.9 ──
  const ddi = () => [
    row({
      id: "d1",
      visita_id: V,
      grupo: 1,
      toma_numero: 1,
      kv_nominal: 70,
      carga_mas: 5,
      ei: 300,
      di: 0.1,
      ei_base: 310,
      di_base: 0.2,
    }),
  ];

  it("2.9 y su tabla base: null → Tensión y Carga como hoy", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon(null);
    conv.ddiMediciones = ddi();
    renderTablaBaseRef29(ctx, conv);
    renderResultadosSeccion(ctx, "2.9", visitaFixture, conv, undefined);
    const conTension = tablas.filter((t) => t.head.includes("Tensión (kVp)"));
    expect(conTension).toHaveLength(2);
    for (const t of conTension) expect(t.head).toContain("Carga (mAs)");
  });

  it("2.9 y su tabla base: solo 'kv' → sin columna de carga", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon(["kv"]);
    conv.ddiMediciones = ddi();
    renderTablaBaseRef29(ctx, conv);
    renderResultadosSeccion(ctx, "2.9", visitaFixture, conv, undefined);
    const conEi = tablas.filter((t) => t.head[0] === "Tensión (kVp)");
    expect(conEi).toHaveLength(2);
    for (const t of conEi) {
      expect(t.head).toEqual(["Tensión (kVp)", "EI", "D.I."]);
      expect(t.body[0]).toHaveLength(3);
    }
  });

  it("2.9 y su tabla base: solo 'mas' → sin columna de tensión", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon(["mas"]);
    conv.ddiMediciones = ddi();
    renderTablaBaseRef29(ctx, conv);
    renderResultadosSeccion(ctx, "2.9", visitaFixture, conv, undefined);
    const conEi = tablas.filter((t) => t.head[0] === "Carga (mAs)");
    expect(conEi).toHaveLength(2);
    for (const t of conEi) expect(t.body[0][0]).toBe("5");
    expect(textoCompleto(tablas, [])).not.toContain("Tensión (kVp)");
  });

  // ── 2.12 / 2.13 ──
  it("2.12 y 2.13: null → muestran 'Tensión (kVp):'; sin 'kv' → solo la SID", async () => {
    for (const [codigo, campo] of [
      ["2.12", "resolucion"],
      ["2.13", "bajoContraste"],
    ] as const) {
      const hoy = await ctxCaptura();
      const convHoy = await convCon(null);
      convHoy[campo] = row({ id: "x", visita_id: V, sid_cm: 100, tecnica_kv: 70 });
      renderResultadosSeccion(hoy.ctx, codigo, visitaFixture, convHoy, undefined);
      const condHoy = hoy.tablas.find((t) => String(t.body[0]?.[0]).startsWith("Distancia"))!;
      expect(condHoy.body[0]).toEqual([
        "Distancia foco-receptor, SID (cm):",
        "100",
        "Tensión (kVp):",
        "70",
      ]);

      const sin = await ctxCaptura();
      const convSin = await convCon(["mas"]);
      convSin[campo] = row({ id: "x", visita_id: V, sid_cm: 100, tecnica_kv: 70 });
      renderResultadosSeccion(sin.ctx, codigo, visitaFixture, convSin, undefined);
      const condSin = sin.tablas.find((t) => String(t.body[0]?.[0]).startsWith("Distancia"))!;
      expect(condSin.body[0]).toEqual(["Distancia foco-receptor, SID (cm):", "100"]);
    }
  });

  // ── 2.16 ──
  const mtf = () =>
    row({
      id: "mtf1",
      visita_id: V,
      distancia_foco_sensor_cm: 150,
      tecnica_kv: 70,
      tecnica_ma: 200,
      tecnica_tiempo_s: 0.05,
      tecnica_mas: 10,
      pixel_size_mm: 0.1,
    });

  it("2.16: null → cita tensión, corriente, tiempo y exposición como hoy", async () => {
    const { ctx, parrafos } = await ctxCaptura();
    const conv = await convCon(null);
    conv.mtf = mtf();
    renderResultadosSeccion(ctx, "2.16", visitaFixture, conv, undefined);
    expect(parrafos[0]).toContain(
      "tensión de referencia 70 kVp, corriente 200 mA, tiempo 0,05 s, exposición 10 mAs, tamaño de píxel"
    );
  });

  it("2.16: [kv, mas] → omite corriente y tiempo", async () => {
    const { ctx, parrafos } = await ctxCaptura();
    const conv = await convCon([...KV_MAS]);
    conv.mtf = mtf();
    renderResultadosSeccion(ctx, "2.16", visitaFixture, conv, undefined);
    expect(parrafos[0]).toContain(
      "tensión de referencia 70 kVp, exposición 10 mAs, tamaño de píxel"
    );
    expect(parrafos[0]).not.toContain("corriente");
    expect(parrafos[0]).not.toContain("tiempo");
  });

  it("2.16: sin 'kv' → omite la tensión de referencia", async () => {
    const { ctx, parrafos } = await ctxCaptura();
    const conv = await convCon(["ma", "tiempo"]);
    conv.mtf = mtf();
    renderResultadosSeccion(ctx, "2.16", visitaFixture, conv, undefined);
    expect(parrafos[0]).toContain(
      "distancia foco-sensor 150 cm, corriente 200 mA, tiempo 0,05 s, tamaño de píxel"
    );
    expect(parrafos[0]).not.toContain("tensión");
    expect(parrafos[0]).not.toContain("exposición");
  });

  // ── 2.21 ──
  const shots221 = () => [
    row({
      id: "r1",
      visita_id: V,
      tipo_medicion: "sin_rejilla",
      programa_clinico: "Tórax AP",
      kv_nominal: 90,
      mas_nominal: 5,
      dosis_medida_mgy: 0.3258,
      dosis_base_mgy: 0.319,
    }),
  ];

  it("2.21 y su tabla base: null → Tensión y Carga como hoy", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon(null);
    conv.raysafeMediciones = shots221();
    renderTablaBaseRef221(ctx, conv);
    renderResultadosSeccion(ctx, "2.21", visitaFixture, conv, undefined);
    const base = tablas.find((t) => t.head.includes("Dosis al receptor base (mGy)"))!;
    expect(base.head).toEqual([
      "Programa",
      "Tensión (kV)",
      "Carga (mAs)",
      "Dosis al receptor base (mGy)",
    ]);
    const t2211 = tablas.find((t) => t.head.includes("TPR"))!;
    expect(t2211.head.slice(1, 3)).toEqual(["Tensión (kVp)", "Carga (mAs)"]);
  });

  it("2.21 y su tabla base: solo 'kv' → sin columna de carga (también en la fila vacía)", async () => {
    const { ctx, tablas } = await ctxCaptura();
    const conv = await convCon(["kv"]);
    conv.raysafeMediciones = shots221();
    renderTablaBaseRef221(ctx, conv);
    renderResultadosSeccion(ctx, "2.21", visitaFixture, conv, undefined);
    const base = tablas.find((t) => t.head.includes("Dosis al receptor base (mGy)"))!;
    expect(base.head).toEqual(["Programa", "Tensión (kV)", "Dosis al receptor base (mGy)"]);
    expect(base.body[0]).toEqual(["Tórax AP", "90", "0,319"]);
    const t2211 = tablas.find((t) => t.head.includes("TPR"))!;
    expect(t2211.head).not.toContain("Carga (mAs)");
    expect(t2211.body[0]).toHaveLength(t2211.head.length);

    const vacio = await ctxCaptura();
    const convVacio = await convCon(["kv"]);
    renderTablaBaseRef221(vacio.ctx, convVacio);
    renderResultadosSeccion(vacio.ctx, "2.21", visitaFixture, convVacio, undefined);
    for (const t of vacio.tablas) expect(t.body[0]).toHaveLength(t.head.length);
  });

  // ── 2.4 metodología ──
  describe("adaptarMetodologia (2.4)", () => {
    const cat24 = CATALOGO_SECCIONES.find((c) => c.codigo === "2.4")!.metodologia;

    it("null o con 'ma' → el texto del catálogo queda igual", () => {
      expect(adaptarMetodologia("2.4", cat24, null)).toBe(cat24);
      expect(adaptarMetodologia("2.4", cat24, ["kv", "ma"])).toBe(cat24);
    });

    it("sin 'ma' pero con 'mas' → 'tensión y exposición'", () => {
      const out = adaptarMetodologia("2.4", cat24, ["kv", "mas"]);
      expect(out).toContain("combinación representativa de tensión y exposición del generador");
      expect(out).not.toContain("corriente");
    });

    it("sin 'kv' ni 'ma' → solo la exposición; sin ninguno de los tres → 'parámetros de irradiación'", () => {
      expect(adaptarMetodologia("2.4", cat24, ["mas"])).toContain(
        "combinación representativa de exposición del generador"
      );
      expect(adaptarMetodologia("2.4", cat24, ["tiempo"])).toContain(
        "combinación representativa de parámetros de irradiación del generador"
      );
    });

    it("no toca un texto de plantilla publicada o editado (distinto al del catálogo)", () => {
      const propio = cat24.replace("Se posicionó", "Se ubicó");
      expect(adaptarMetodologia("2.4", propio, ["kv", "mas"])).toBe(propio);
    });

    it("no toca otras pruebas", () => {
      const cat25 = CATALOGO_SECCIONES.find((c) => c.codigo === "2.5")!.metodologia;
      expect(adaptarMetodologia("2.5", cat25, ["kv", "mas"])).toBe(cat25);
    });
  });
});

describe("#190 — 2.4: exactitud 'No aplica' sin tiempo nominal; análisis y concepto separados", () => {
  // Desviación ~47 % (exactitud fallaría) con CV ~5 % (repetibilidad conforme).
  const DESVIADOS = [0.4, 0.42, 0.44];
  // CV ~29 % (repetibilidad no conforme).
  const INESTABLES = [0.5, 0.8, 0.9];
  const SIN_TIEMPO = ["kv", "mas"] as const;

  async function render(medidos: number[], parametros: DatosConvencional["parametros_consola"]) {
    const conv = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = tiempos24(medidos);
    conv.parametros_consola = parametros;
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const { ctx: ctxReg, eventos } = await ctxConRegistro();
    ctx.addParagraph = ctxReg.addParagraph;
    ctx.addSubsectionTitle = ctxReg.addSubsectionTitle;
    renderResultadosSeccion(ctx, "2.4", visitaFixture, conv, undefined);
    const tabla = tablas.find((t) => t.head.includes("CV (%)"))!;
    return { tabla, eventos, analisis: parrafosDe(trasAnalisis(eventos)), conv };
  }

  it("con tiempo visible: columna de tiempo nominal y desviación numérica, como siempre", async () => {
    const { tabla } = await render(DESVIADOS, null);
    expect(tabla.head).toEqual([
      "Tiempo nominal (s)",
      "Tiempo promedio medido (s)",
      "Desviación máxima (%)",
      "Desviación estándar (s)",
      "CV (%)",
      "Concepto",
    ]);
    expect(tabla.body[0][2]).toMatch(/^\d+,\d+ %$/);
    expect(tabla.body[0][5]).toBe("No conforme");
  });

  it("sin tiempo: oculta el tiempo nominal, la desviación dice 'No aplica' y el concepto lo da el CV", async () => {
    const { tabla } = await render(DESVIADOS, [...SIN_TIEMPO]);
    expect(tabla.head).not.toContain("Tiempo nominal (s)");
    expect(tabla.head).toContain("Desviación máxima (%)");
    const iDesv = tabla.head.indexOf("Desviación máxima (%)");
    const iConcepto = tabla.head.indexOf("Concepto");
    expect(tabla.body[0]).toHaveLength(tabla.head.length);
    expect(tabla.body[0][iDesv]).toBe("No aplica");
    expect(tabla.body[0][iConcepto]).toBe("Conforme");
    // Los estilos de columna siguen apuntando a CV y Concepto aunque se corran.
    const estilos = tabla.opts.columnStyles as Record<number, unknown>;
    expect(Object.keys(estilos).map(Number).sort()).toEqual([
      tabla.head.indexOf("CV (%)"),
      iConcepto,
    ]);
  });

  it("sin tiempo: el Análisis tiene un párrafo de exactitud ('No aplica' + motivo) y otro de repetibilidad", async () => {
    const { analisis } = await render(DESVIADOS, [...SIN_TIEMPO]);
    expect(analisis).toHaveLength(2);
    const [exactitud, repetibilidad] = analisis;
    expect(exactitud).toMatch(/no aplica/i);
    expect(exactitud).toContain("el sistema no muestra tiempo nominal");
    expect(exactitud).not.toMatch(/\d+,\d+ %/);
    expect(repetibilidad).toMatch(/^En cuanto a la repetibilidad/);
    expect(repetibilidad).toMatch(/coeficientes de variación máximos de \d+,\d+ %/);
    expect(repetibilidad).not.toContain("desviaci");
  });

  it("sin tiempo: los párrafos de Resultados no describen una exactitud que no se evaluó", async () => {
    const { eventos } = await render(DESVIADOS, [...SIN_TIEMPO]);
    const resultados = parrafosDe(
      eventos.slice(
        0,
        eventos.findIndex((e) => e.tipo === "titulo" && e.texto === "Análisis")
      )
    ).join(" ");
    expect(resultados).not.toContain("entre el tiempo nominal seleccionado y el tiempo medido");
    expect(resultados).toContain("el sistema no muestra tiempo nominal");
    expect(resultados).toContain("coeficiente de variación");
  });

  it("CV fuera de criterio: el párrafo de repetibilidad cita el incumplimiento (con o sin tiempo)", async () => {
    for (const parametros of [null, [...SIN_TIEMPO]]) {
      const { analisis, tabla } = await render(INESTABLES, parametros);
      const repetibilidad = analisis[1];
      expect(repetibilidad).toMatch(/coeficientes de variación de hasta \d+,\d+ %/);
      expect(repetibilidad).toContain("superiores al criterio de aceptación establecido");
      expect(tabla.body[0][tabla.head.indexOf("Concepto")]).toBe("No conforme");
    }
  });

  it("textoAnalisisPredeterminado sin tiempo: los dos párrafos separados por línea en blanco", async () => {
    const conv = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = tiempos24(DESVIADOS);
    conv.parametros_consola = [...SIN_TIEMPO];
    const texto = await textoAnalisisPredeterminado("2.4", visitaFixture, conv, undefined);
    const partes = texto!.split("\n\n");
    expect(partes).toHaveLength(2);
    expect(partes[0]).toContain("el sistema no muestra tiempo nominal");
    expect(partes[1]).toMatch(/^En cuanto a la repetibilidad/);
  });

  it("conAnalisisPersonalizado sin tiempo: el texto editado reemplaza ambos párrafos", async () => {
    const conv = (await recopilarDatosConv(V)) as DatosConvencional;
    conv.raysafeMediciones = tiempos24(DESVIADOS);
    conv.parametros_consola = [...SIN_TIEMPO];
    const { ctx, eventos } = await ctxConRegistro();
    const personalizado = conAnalisisPersonalizado(ctx, EDITADO);
    renderResultadosSeccion(personalizado.ctx, "2.4", visitaFixture, conv, undefined);
    personalizado.flush();
    expect(parrafosDe(trasAnalisis(eventos))).toEqual([EDITADO]);
  });

  describe("parrafosConcepto24 — concepto en dos párrafos (exactitud, repetibilidad)", () => {
    const resultado = (medidos: number[], parametros: DatosConvencional["parametros_consola"]) =>
      calcularResultado24(tiempos24(medidos), parametros);

    it("todo conforme: dos párrafos, uno por criterio, sin mezclar", () => {
      const p = parrafosConcepto24(resultado([0.79, 0.795, 0.8], null));
      expect(p).toHaveLength(2);
      expect(p[0]).toMatch(/^La exactitud del tiempo de exposición se considera conforme/);
      expect(p[0]).not.toMatch(/repetibilidad|CV/);
      expect(p[1]).toMatch(/^La repetibilidad del tiempo de exposición se considera conforme/);
      expect(p[1]).not.toMatch(/exactitud|desviaci/);
    });

    it("exactitud no conforme con tiempo visible", () => {
      const p = parrafosConcepto24(resultado(DESVIADOS, null));
      expect(p[0]).toMatch(/^La exactitud del tiempo de exposición se considera no conforme/);
      expect(p[1]).toMatch(/^La repetibilidad del tiempo de exposición se considera conforme/);
    });

    it("sin tiempo: la exactitud no aplica (con motivo) y la repetibilidad decide", () => {
      const p = parrafosConcepto24(resultado(DESVIADOS, [...SIN_TIEMPO]));
      expect(p).toHaveLength(2);
      expect(p[0]).toMatch(/^La exactitud del tiempo de exposición no aplica/);
      expect(p[0]).toContain("el sistema no muestra tiempo nominal");
      expect(p[1]).toMatch(/^La repetibilidad del tiempo de exposición se considera conforme/);

      const q = parrafosConcepto24(resultado(INESTABLES, [...SIN_TIEMPO]));
      expect(q[0]).toMatch(/^La exactitud del tiempo de exposición no aplica/);
      expect(q[1]).toMatch(/^La repetibilidad del tiempo de exposición se considera no conforme/);
    });
  });
});

// ─── #268: en la frontera, el texto del PDF dice lo mismo que el evaluador ───

describe("#268 — frontera de coma flotante: el PDF coincide con evaluacion.ts", () => {
  async function ctxCapturaTodo(): Promise<{
    ctx: InformeCtx;
    tablas: TablaCapturada[];
    parrafos: string[];
  }> {
    const { ctx, tablas } = await ctxConTablasCapturadas();
    const parrafos: string[] = [];
    ctx.addParagraph = (texto: string) => {
      parrafos.push(texto);
    };
    return { ctx, tablas, parrafos };
  }

  const textoCelda = (c: unknown): string =>
    typeof c === "string" ? c : String((c as { content?: unknown })?.content ?? "");

  /** Veredicto que expresa el PDF: alguna celda "No conforme" o un párrafo de rechazo → No_conforme. */
  function veredictoPdf(tablas: TablaCapturada[], parrafos: string[]): "Conforme" | "No_conforme" {
    const celdas = tablas.flatMap((t) => t.body.flat().map(textoCelda));
    const rechazo =
      /supera|fuera del rango|por debajo del mínimo|superiores al criterio|no cumple/i;
    return celdas.includes("No conforme") || parrafos.some((p) => rechazo.test(p))
      ? "No_conforme"
      : "Conforme";
  }

  const P = (o: Record<string, unknown>) => row({ visita_id: V, tipo_medicion: "principal", ...o });

  const casos: { nombre: string; codigo: string; datos: Partial<DatosConvencional> }[] = [
    {
      nombre: "2.3 borde exactamente en 2 % (estricto) → No conforme en ambos",
      codigo: "2.3",
      datos: {
        colimacion: row({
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
        }),
      },
    },
    {
      nombre: "2.4 desviación exactamente 10 % → Conforme en ambos",
      codigo: "2.4",
      datos: {
        raysafeMediciones: [1.1, 1.1].map((t, i) =>
          P({
            id: `t${i}`,
            grupo_numero: 1,
            toma_numero: i + 1,
            tiempo_nominal_s: 1,
            tiempo_medido_s: t,
          })
        ),
      },
    },
    {
      nombre: "2.7 repetibilidad CV exactamente 5 % → Conforme en ambos",
      codigo: "2.7",
      datos: {
        raysafeMediciones: [2.0, 2.1, 1.9].map((d, i) =>
          P({
            id: `k${i}`,
            grupo_numero: 3,
            toma_numero: i + 1,
            kv_nominal: 80,
            mas_nominal: 20,
            dosis_medida_mgy: d,
          })
        ),
      },
    },
    {
      nombre: "2.9 desviación EI exactamente 20 % → Conforme en ambos",
      codigo: "2.9",
      datos: { ddiMediciones: [row({ grupo: 1, toma_numero: 1, ei: 3.6, ei_base: 3 })] },
    },
    {
      nombre: "2.10 CV EI exactamente 20 % → Conforme en ambos",
      codigo: "2.10",
      datos: {
        ddiMediciones: [2.4, 3, 3.6].map((ei, i) => row({ grupo: 1, toma_numero: i + 1, ei })),
      },
    },
    {
      nombre: "2.11 uniformidad exactamente en la tolerancia → Conforme en ambos",
      codigo: "2.11",
      datos: {
        uniformidadDetector: [row({ roi_0_vmp_ac: 7, roi_1_vmp_ac: 7.7, tolerancia_pct: 10 })],
      },
    },
    {
      nombre: "2.12 resolución exactamente 2.4 pl/mm con artefacto → Conforme en ambos",
      codigo: "2.12",
      datos: { resolucion: row({ pares_lineas_plmm: 2.3999999999999995 }) },
    },
    {
      nombre: "2.15 CV(EI) exactamente 10 % → Conforme en ambos",
      codigo: "2.15",
      datos: { uniformidadCr: [6.3, 7, 7.7].map((ei, i) => row({ id: `u${i}`, ei })) },
    },
    {
      nombre: "2.17 variación exactamente 50 % → Conforme en ambos",
      codigo: "2.17",
      datos: {
        caeSetup: row({ mas_base_217: 0.7 }),
        caeMediciones: [row({ toma_numero: 9, carga_mas: 1.05 })],
      },
    },
    {
      nombre: "2.18 rango exactamente 30 % → Conforme en ambos",
      codigo: "2.18",
      datos: {
        caeMediciones: [2.55, 3, 3.45].map((m, i) => row({ toma_numero: i + 2, carga_mas: m })),
      },
    },
    {
      nombre: "2.19 CV exactamente 10 % → Conforme en ambos",
      codigo: "2.19",
      datos: {
        caeMediciones: [6.3, 7, 7.7].map((m, i) =>
          row({ toma_numero: [3, 9, 10][i], carga_mas: m })
        ),
      },
    },
    {
      nombre: "2.20 variación exactamente 30 % → Conforme en ambos",
      codigo: "2.20",
      datos: {
        caeSetup: row({ mas_base_60kv: 0.7 }),
        caeMediciones: [row({ toma_numero: 1, carga_mas: 0.91 })],
      },
    },
    {
      nombre: "2.21 diferencia exactamente 0.01 mGy (estricto) → No conforme en ambos",
      codigo: "2.21",
      datos: {
        raysafeMediciones: [
          row({
            id: "s1",
            visita_id: V,
            tipo_medicion: "sin_rejilla",
            toma_numero: 1,
            dosis_medida_mgy: 0.11,
            dosis_base_mgy: 0.1,
          }),
        ],
      },
    },
  ];

  it.each(casos)("$nombre", async ({ codigo, datos }) => {
    const conv = { ...(await recopilarDatosConv(V)), ...datos } as DatosConvencional;
    const concepto = evaluarConceptoPrueba(codigo, conv as unknown as DatosEvalConv);
    const { ctx, tablas, parrafos } = await ctxCapturaTodo();
    renderResultadosSeccion(ctx, codigo, visitaFixture, conv, undefined);
    expect(concepto === "Conforme" || concepto === "No_conforme").toBe(true);
    expect(veredictoPdf(tablas, parrafos)).toBe(concepto);
    // Y ningún párrafo dice lo contrario de la tabla.
    const aceptacion =
      /dentro del criterio|dentro de la tolerancia|dentro del rango|por encima del mínimo|cumple con/i;
    if (concepto === "No_conforme") {
      expect(parrafos.filter((p) => aceptacion.test(p))).toStrictEqual([]);
    }
  });
});
