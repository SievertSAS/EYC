// Pruebas del renderer PERIAPICAL (PR2b): equipo, 3.A.1-3.A.9, Tablas 1-17 y
// evidencias. Se genera el PDF real de una visita sintética y se busca el texto
// dibujado (sin goldens: los goldens P1/P2 viven en `periapical-paridad.test.ts`).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { sembrarPeriSintetica } from "@/test/peri-sintetica";
import { pdfTextoOperadores } from "@/test/pdf-text";
import { plantillaPeri } from "@/test/plantilla-peri";
import { generarPreInforme, resetLogoCache, resetMarcaAguaCache } from "./generar-pre-informe";

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
vi.mock("@/lib/supabase/storage", () => ({
  descargarEvidencia: vi.fn(
    async (path: string | null | undefined) =>
      path &&
      new Blob([Uint8Array.from(atob(PNG_1X1), (c) => c.charCodeAt(0))], { type: "image/png" })
  ),
}));
vi.mock("@/lib/pdf/imagen-pdf", () => ({
  reducirParaPdf: vi.fn(async (b: Blob) => b),
}));
vi.stubGlobal(
  "createImageBitmap",
  vi.fn(async () => ({ width: 40, height: 20 }))
);
vi.stubGlobal(
  "fetch",
  vi.fn().mockResolvedValue({
    ok: true,
    blob: async () =>
      new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" }),
  })
);

beforeEach(async () => {
  await resetTestDb();
  resetLogoCache();
  resetMarcaAguaCache();
});

/** Texto dibujado en una sola línea: las palabras justificadas se juntan con un espacio. */
async function textoPlano(visitaId: string): Promise<string> {
  const blob = await generarPreInforme(visitaId, {
    plantilla: plantillaPeri(),
    usuarioGeneradorId: "u-generador-sint",
  });
  expect(blob).not.toBeNull();
  const crudo = await pdfTextoOperadores(blob!);
  const partes = [...crudo.matchAll(/\(((?:[^()\\]|\\.)*)\)/g)].map((m) =>
    m[1].replace(/\\([()\\])/g, "$1")
  );
  return partes.join(" ").replace(/\s+/g, " ");
}

describe("informe PERIAPICAL — secciones 3.A.1 a 3.A.9", () => {
  it("visita completa: encabezado 3.A, nueve pruebas con nueve subsecciones y Tablas 1-18 en orden", async () => {
    const t = await textoPlano(await sembrarPeriSintetica());
    expect(t).toContain("3.A. PRUEBAS DE CONTROL DE CALIDAD EN RADIOLOGÍA INTRAORAL");
    const titulos = [
      "Objetivo",
      "Instrumentación",
      "Metodología",
      "Resultados",
      "Análisis",
      "Criterio de aceptación",
      "Evidencia gráfica",
      "Concepto",
      "Acciones correctivas",
    ];
    let desde = 0;
    for (let n = 1; n <= 9; n++) {
      for (const [i, titulo] of titulos.entries()) {
        const marca = `3.A.${n}.${i + 1}. ${titulo}`;
        const pos = t.indexOf(marca, desde);
        expect(pos, marca).toBeGreaterThanOrEqual(desde);
        desde = pos;
      }
    }
    let previo = -1;
    for (let n = 1; n <= 18; n++) {
      const pos = t.indexOf(`Tabla ${n}. `, previo + 1);
      expect(pos, `Tabla ${n}`).toBeGreaterThan(previo);
      previo = pos;
    }
  });

  it("incluida=false: motivo editado, grilla 'No aplica' y sin las tablas de esa prueba", async () => {
    const id = await sembrarPeriSintetica();
    await db.conv_informe_secciones.add({
      id: "sec-3a5",
      visita_id: id,
      prueba_codigo: "3.A.5",
      orden: 5,
      incluida: false,
      metodologia_no_aplica: "Motivo sintético: prueba fuera del alcance.",
      sync_status: "synced",
    } as never);
    const t = await textoPlano(id);
    expect(t).toContain("3.A.5.3. Metodología Motivo sintético: prueba fuera del alcance.");
    expect(t).toContain("3.A.5.4. Resultados No aplica.");
    expect(t).not.toContain("Tabla 9. ");
    expect(t).not.toContain("Tabla 10. ");
    // Las pruebas vecinas siguen completas.
    expect(t).toContain("3.A.4.4. Resultados");
    expect(t).toContain("Tabla 11. ");
    expect(t).toMatch(/NO APLICA/);
  });

  it("incluida=false sin motivo editado usa el predeterminado del catálogo", async () => {
    const id = await sembrarPeriSintetica();
    await db.conv_informe_secciones.add({
      id: "sec-3a6",
      visita_id: id,
      prueba_codigo: "3.A.6",
      orden: 6,
      incluida: false,
      sync_status: "synced",
    } as never);
    const t = await textoPlano(id);
    expect(t).toContain("3.A.6.3. Metodología NO APLICA, toda vez que");
  });

  it("no ejecutada conserva el formato completo con el concepto NO EJECUTADA y su acción", async () => {
    const t = await textoPlano(await sembrarPeriSintetica());
    expect(t).toContain("3.A.9.8. Concepto NO EJECUTADA");
    expect(t).toContain("Tabla 17. ");
    expect(t).toContain(
      // #267: sin motivo = acción de falla_componente, la misma que CONVENCIONAL.
      "3.A.9.9. Acciones correctivas Corregir la falla del componente que impidió la ejecución de la prueba"
    );
  });

  it("observaciones reemplaza el Análisis automático y acciones_correctivas el del catálogo", async () => {
    const t = await textoPlano(await sembrarPeriSintetica());
    expect(t).toContain("3.A.4.5. Análisis Análisis sintético editado para la 3.A.4.");
    expect(t).not.toContain("La exactitud del tiempo de exposición se evaluó mediante");
    expect(t).toContain("3.A.1.9. Acciones correctivas Acción sintética editada para la 3.A.1.");
    expect(t).not.toContain("Se recomienda evaluar las condiciones de blindaje");
    // Una prueba sin edición usa el texto predeterminado.
    expect(t).toContain("La exactitud de la tensión del tubo de rayos X se evaluó mediante");
  });

  it("Concepto por prueba: NO FAVORABLE solo donde corresponde", async () => {
    const t = await textoPlano(await sembrarPeriSintetica());
    expect(t).toContain("3.A.1.8. Concepto NO FAVORABLE");
    expect(t).toContain("3.A.2.8. Concepto FAVORABLE");
    expect(t).toContain("3.A.7.8. Concepto FAVORABLE");
  });
});

describe("informe PERIAPICAL — evidencias", () => {
  it("dibuja las tarjetas por prueba_codigo/slot con su rótulo", async () => {
    const t = await textoPlano(await sembrarPeriSintetica());
    expect(t).toContain("DIAGRAMA RADIOMÉTRICO DE LA INSTALACIÓN");
    expect(t).toContain("EQUIPO DE RAYOS X");
    expect(t).toContain("ELEMENTO DE PROTECCIÓN: DELANTAL PLOMADO");
    expect(t).not.toContain("No se adjuntó el plano radiométrico");
    // Sin evidencia registrada para la 3.A.3.
    expect(t).toContain(
      "3.A.3.7. Evidencia gráfica No se adjuntó evidencia gráfica de esta prueba."
    );
  });

  it("sin evidencias: textos de 'no se adjuntó' y ninguna tarjeta", async () => {
    const id = await sembrarPeriSintetica();
    await db.conv_evidencias.clear();
    const t = await textoPlano(id);
    expect(t).toContain("3.A.1.7. Evidencia gráfica No se adjuntó el plano radiométrico");
    expect(t).toContain(
      "3.A.2.7. Evidencia gráfica No se adjuntó evidencia gráfica de la inspección"
    );
    expect(t).not.toContain("DIAGRAMA RADIOMÉTRICO DE LA INSTALACIÓN");
  });
});

describe("informe PERIAPICAL — kerma 3.A.7 sin base y con técnica distinta", () => {
  it("sin línea base: Tabla 14 con la nota de que el medido pasa a ser la base", async () => {
    const id = await sembrarPeriSintetica();
    await db.peri_valores_base.clear();
    const t = await textoPlano(id);
    expect(t).toContain("queda como línea base para las evaluaciones posteriores");
  });

  it("técnica distinta: muestra el motivo provisional", async () => {
    const id = await sembrarPeriSintetica();
    await db.peri_valores_base.toCollection().modify({ tecnica_kv: 80 });
    const t = await textoPlano(id);
    expect(t).toContain("difiere de la registrada con el valor base institucional");
  });
});

describe("informe PERIAPICAL — bloque de identificación del equipo (A98-A142)", () => {
  it("imprime generador, tubo, colimador/adquisición, condiciones ambientales y otras identificaciones", async () => {
    const t = await textoPlano(await sembrarPeriSintetica());
    const orden = [
      "Características del Generador",
      "Especificaciones del Tubo",
      "Características del Colimador y del Sistema de Adquisición de Imágenes",
      "Condiciones Ambientales Temperatura",
      "Otras identificaciones del equipo de rayos X",
    ].map((s) => t.indexOf(s));
    expect(orden.every((i) => i >= 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    expect(t).toContain("TUBO-SINT");
    expect(t).toContain("Temperatura (°C) 21");
    expect(t).toContain("PLACA-ADICIONAL-SINT");
    // El bloque va dentro de INFORMACIÓN DE LA PRÁCTICA, antes de la INTRODUCCIÓN.
    expect(orden[4]).toBeLessThan(t.lastIndexOf("INTRODUCCIÓN"));
  });

  it("varios tubos se numeran y sin identificaciones adicionales se dice que no se reportan", async () => {
    const id = await sembrarPeriSintetica();
    const equipoId = (await db.visitas.get(id))!.equipo_id!;
    await db.tubos.add({
      id: "t-2",
      equipo_id: equipoId,
      marca: "TUBO-DOS",
      sync_status: "synced",
    } as never);
    await db.equipo_identificaciones.clear();
    const t = await textoPlano(id);
    expect(t).toContain("Especificaciones del Tubo 1");
    expect(t).toContain("Especificaciones del Tubo 2");
    expect(t).toContain("TUBO-DOS");
    expect(t).toContain("No se reportan identificaciones de componentes adicionales.");
  });
});

describe("informe PERIAPICAL — visita sin datos de pruebas", () => {
  it("las 17 tablas aparecen con 'Sin datos registrados.' y no se imprime nada inválido", async () => {
    const t = await textoPlano(await sembrarPeriSintetica({ conPruebas: false }));
    for (let n = 1; n <= 17; n++) expect(t, `Tabla ${n}`).toContain(`Tabla ${n}. `);
    expect(t).toContain("Sin datos registrados.");
    expect(t).not.toMatch(/undefined|NaN|Infinity|XXXXX|#DIV\/0!/);
    expect(t).toContain("PENDIENTE");
  });
});

describe("informe PERIAPICAL — #268 frontera de coma flotante", () => {
  it("3.A.4 con CV exactamente 5 % (5.000000000000004): el concepto del PDF coincide con el evaluador (FAVORABLE)", async () => {
    const visitaId = await sembrarPeriSintetica();
    const grupo1 = (await db.conv_raysafe_mediciones.where("visita_id").equals(visitaId).toArray())
      .filter((m) => m.grupo_numero === 1)
      .sort((a, b) => a.toma_numero - b.toma_numero);
    await Promise.all(
      grupo1.map((m, i) =>
        db.conv_raysafe_mediciones.update(m.id!, {
          tiempo_nominal_s: 1,
          tiempo_medido_s: [0.95, 1, 1.05][i],
        })
      )
    );
    const { cargarTablasPeri, evaluarConceptoPruebaPeri, calcularTiempoPeri } =
      await import("@/lib/equipos/periapical/evaluacion");
    const tablas = await cargarTablasPeri(visitaId);
    expect(calcularTiempoPeri(tablas).map((r) => r.cvPct)).toContain(5.000000000000004);
    expect(evaluarConceptoPruebaPeri("3.A.4", tablas)).toBe("Conforme");

    const t = await textoPlano(visitaId);
    expect(t).toContain("3.A.4.8. Concepto FAVORABLE");
  });
});
