// Harness de paridad del pre-informe CONVENCIONAL (change generalizar-paquetes-equipo).
//
// Genera el PDF de 6 visitas (fijo/portátil × v0 / editada / plantilla publicada),
// extrae solo los operandos de texto y los compara contra goldens en `__paridad__/`.
// Los goldens se generaron sobre el código de `main`: cualquier diff es una
// regresión de paridad. NUNCA correr con `-u` para "arreglar" un diff.
//
// Golden ausente: en CI (`CI=true`) vitest NO escribe snapshots nuevos y el test
// FALLA (verificado en la tarea 1.4). Local, un golden ausente se crea: por eso
// `git status` debe estar limpio tras correr, y el golden nuevo se revisa a mano.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import path from "node:path";
import { db } from "@/lib/db";
import { randomUUID } from "@/lib/uuid";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { pdfTextoOperadores } from "@/test/pdf-text";
import type { ConvInformeSeccion } from "@/lib/equipos/convencional/db/types";
import { generarPreInforme, resetLogoCache, resetMarcaAguaCache } from "./generar-pre-informe";

const AHORA = "2026-11-15T10:00:00.000Z";
type Instalacion = "fijo" | "portatil";

vi.stubGlobal(
  "fetch",
  vi.fn().mockResolvedValue({
    ok: true,
    blob: async () =>
      new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" }),
  })
);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(AHORA));
  await resetTestDb();
  resetLogoCache();
  resetMarcaAguaCache();
});
afterEach(() => vi.useRealTimers());

const sync = { sync_status: "synced" as const, last_modified: AHORA };

/** Captura suficiente para que los evaluadores de los grupos A-E den Conforme/No conforme. */
async function capturarDatos(visitaId: string) {
  const v = { visita_id: visitaId, ...sync };
  // `toma_numero` es único por visita en toda la tabla (índice &[visita_id+toma_numero]).
  let toma = 0;
  const rs = (grupo: number, extra: object) => ({
    id: randomUUID(),
    ...v,
    tipo_medicion: "principal" as const,
    grupo_numero: grupo,
    toma_numero: ++toma,
    ...extra,
  });
  // Grupo A: 2.1 (un punto No conforme), 2.2 (inspección + elemento)
  await db.conv_mediciones.bulkAdd([
    {
      id: randomUUID(),
      ...v,
      punto_numero: 1,
      ubicacion_descripcion: "Puerta",
      concepto: "Conforme",
    },
    {
      id: randomUUID(),
      ...v,
      punto_numero: 2,
      ubicacion_descripcion: "Control",
      concepto: "No_conforme",
    },
  ]);
  await db.conv_inspeccion_items.bulkAdd([
    { id: randomUUID(), ...v, seccion: "equipo", item_numero: 1, concepto: "Conforme" },
    { id: randomUUID(), ...v, seccion: "equipo", item_numero: 2, concepto: "Conforme" },
  ]);
  await db.conv_elementos_proteccion.add({
    id: randomUUID(),
    ...v,
    descripcion: "Delantal plomado",
    cantidad: 2,
    concepto: "Conforme",
  });
  // Grupo B: 2.4 (conforme), 2.5 (kV 80 con desviación >10% → No conforme), 2.6 (CHR), 2.7
  await db.conv_raysafe_mediciones.bulkAdd([
    ...[0.79, 0.8, 0.81].map((t) =>
      rs(1, {
        tiempo_nominal_s: 0.8,
        tiempo_medido_s: t,
        kv_nominal: 70,
        kv_medido: 70.5,
        chr_medido_mmal: 2.4,
      })
    ),
    ...[88, 89, 90].map((kv) =>
      rs(2, {
        tiempo_nominal_s: 0.5,
        tiempo_medido_s: 0.5,
        kv_nominal: 80,
        kv_medido: kv,
        chr_medido_mmal: 2.6,
      })
    ),
    ...[1, 2, 3].map(() => rs(3, { mas_nominal: 10, kv_nominal: 80, dosis_medida_mgy: 0.5 })),
    ...[1, 2].map(() => rs(4, { mas_nominal: 20, kv_nominal: 80, dosis_medida_mgy: 1.0 })),
  ]);
  // Grupo C: CAE (2.17 con base, 2.18, 2.19)
  await db.conv_cae_setup.add({ id: randomUUID(), ...v, mas_base_217: 10, ei_base_217: 300 });
  await db.conv_cae_mediciones.bulkAdd(
    Array.from({ length: 12 }, (_, i) => ({
      id: randomUUID(),
      ...v,
      toma_numero: i + 1,
      carga_mas: 10 + (i % 2) * 0.2,
      ei: 300 + (i % 3) * 5,
    }))
  );
  // Grupo D: 2.9/2.10 (DDI), 2.14/2.15 (CR), 2.9 con base
  await db.conv_ddi_mediciones.bulkAdd(
    [300, 310, 305].map((ei, i) => ({
      id: randomUUID(),
      ...v,
      grupo: 1,
      toma_numero: i + 1,
      ei,
      ei_base: i === 0 ? 300 : undefined,
    }))
  );
  await db.conv_cassette_inspeccion.add({
    id: randomUUID(),
    ...v,
    item_numero: 1,
    concepto: "Conforme",
  });
  await db.conv_uniformidad_cr.bulkAdd(
    [200, 205].map((ei, i) => ({ id: randomUUID(), ...v, item_numero: i + 1, ei }))
  );
  // Grupo E: 2.3, 2.11, 2.12, 2.13, 2.16
  await db.conv_colimacion.add({
    id: randomUUID(),
    ...v,
    sid_cm: 100,
    anodo_nominal: 10,
    anodo_medido: 10.5,
    catodo_nominal: 10,
    catodo_medido: 10.2,
    izquierda_nominal: 10,
    izquierda_medido: 10.3,
    derecha_nominal: 10,
    derecha_medido: 10.1,
    posicion_esfera: "Centro",
  });
  await db.conv_uniformidad_detector.add({
    id: randomUUID(),
    ...v,
    item_numero: 1,
    roi_0_vmp_ac: 100,
    roi_1_vmp_ac: 102,
    roi_2_vmp_ac: 99,
    roi_3_vmp_ac: 101,
    roi_4_vmp_ac: 100,
  });
  await db.conv_resolucion.add({ id: randomUUID(), ...v, pares_lineas_plmm: 3.1 });
  await db.conv_bajo_contraste.add({
    id: randomUUID(),
    ...v,
    contraste_9_4: true,
    contraste_8_0: true,
    contraste_5_6: true,
    contraste_4_0: true,
  });
  await db.conv_mtf.add({
    id: randomUUID(),
    ...v,
    mtf50_horizontal: 1.5,
    mtf50_base_horizontal: 1.0, // desviación 50% → No conforme
  });
}

interface Edicion extends Partial<ConvInformeSeccion> {
  prueba_codigo: string;
}

/** Fila de sección para cada prueba 2.1-2.21, con las ediciones aplicadas encima. */
async function crearSecciones(visitaId: string, ediciones: Edicion[]) {
  const porCodigo = new Map(ediciones.map((e) => [e.prueba_codigo, e]));
  await db.conv_informe_secciones.bulkAdd(
    Array.from({ length: 21 }, (_, i) => {
      const codigo = `2.${i + 1}`;
      return {
        id: randomUUID(),
        visita_id: visitaId,
        prueba_codigo: codigo,
        orden: i + 1,
        incluida: true,
        ...sync,
        ...porCodigo.get(codigo),
      } as ConvInformeSeccion;
    })
  );
}

const EDICIONES_FIJO: Edicion[] = [
  {
    prueba_codigo: "2.10",
    incluida: false,
    metodologia_no_aplica: "MOTIVO-EDITADO-2-10 no aplica.",
  },
  { prueba_codigo: "2.12", concepto: "No_favorable_no_ejecutada" },
  { prueba_codigo: "2.4", observaciones: "ANALISIS-EDITADO-2-4 por el fisico." },
  { prueba_codigo: "2.5", acciones_correctivas: "ACCIONES-EDITADAS-2-5 recalibrar el generador." },
  { prueba_codigo: "2.13", observaciones: "OBSERVACION-EDITADA-2-13 nota del fisico." },
  { prueba_codigo: "2.1", acciones_correctivas: "ACCIONES-EDITADAS-2-1 reforzar blindaje." },
];
const EDICIONES_PORTATIL: Edicion[] = [
  {
    prueba_codigo: "2.11",
    incluida: false,
    metodologia_no_aplica: "MOTIVO-EDITADO-2-11 no aplica.",
  },
  { prueba_codigo: "2.13", concepto: "No_favorable_no_ejecutada" },
  { prueba_codigo: "2.2", observaciones: "ANALISIS-EDITADO-2-2 por el fisico." },
  { prueba_codigo: "2.6", acciones_correctivas: "ACCIONES-EDITADAS-2-6 revisar filtracion." },
  { prueba_codigo: "2.12", observaciones: "OBSERVACION-EDITADA-2-12 nota del fisico." },
  { prueba_codigo: "2.17", incluida: true, acciones_correctivas: "ACCIONES-EDITADAS-2-17 CAE." },
];

async function publicarPlantilla(marca: string) {
  await db.plantillas_informe.add({
    id: randomUUID(),
    tipo_equipo: "CONVENCIONAL",
    codigo: `FT-PARIDAD-${marca}`,
    version: 3,
    estado: "publicada",
    contenido: {
      tituloInforme: `TITULO-PARIDAD-${marca}`,
      introduccion: `INTRO-PARIDAD-${marca} primer parrafo.\n\nSegundo parrafo ${marca}.`,
      pruebas: {
        "2.1": {
          objetivo: `OBJETIVO-PARIDAD-${marca}-2-1`,
          criterio: `CRITERIO-PARIDAD-${marca}-2-1`,
        },
        "2.2": { analisis: `ANALISIS-PARIDAD-${marca}-2-2` },
        "2.5": { accionesNoConforme: `ACCION-NC-PARIDAD-${marca}-2-5` },
      },
      variantes: {
        portatil: {
          introduccion: `INTRO-PORTATIL-PARIDAD-${marca}.`,
          pruebas: { "2.2": { analisis: `ANALISIS-PORTATIL-PARIDAD-${marca}-2-2` } },
        },
      },
    },
    publicada_por: "dt-paridad",
    publicada_en: "2026-10-01T00:00:00Z",
  });
}

async function sembrar(instalacion: Instalacion, ediciones: Edicion[], plantilla?: string) {
  const { visita, equipo, cliente } = await seedGraph({
    tipoEquipo: "CONVENCIONAL",
    estadoVisita: "en_progreso",
  });
  await db.clientes.update(cliente.id!, { nombre_cliente: "CLINICA-PARIDAD" });
  await db.equipos.update(equipo.id!, {
    tipo_instalacion: instalacion,
    sistema_adquisicion: "Digitalizado",
    gen_numero_serie: `SERIE-PARIDAD-${instalacion}`,
  });
  await capturarDatos(visita!.id!);
  if (ediciones.length) await crearSecciones(visita!.id!, ediciones);
  if (ediciones.length)
    await db.visitas.update(visita!.id!, { observaciones: "OBS-VISITA-PARIDAD" });
  if (plantilla) await publicarPlantilla(plantilla);
  return visita!.id!;
}

const FIXTURES: {
  nombre: string;
  instalacion: Instalacion;
  ediciones: Edicion[];
  plantilla?: string;
}[] = [
  { nombre: "F1", instalacion: "fijo", ediciones: [] },
  { nombre: "F2", instalacion: "portatil", ediciones: [] },
  { nombre: "F3", instalacion: "fijo", ediciones: EDICIONES_FIJO },
  { nombre: "F4", instalacion: "portatil", ediciones: EDICIONES_PORTATIL },
  { nombre: "F5", instalacion: "fijo", ediciones: [], plantilla: "FIJO" },
  { nombre: "F6", instalacion: "portatil", ediciones: [], plantilla: "PORT" },
];

describe("paridad del texto del pre-informe CONVENCIONAL (golden vs main)", () => {
  it.each(FIXTURES)(
    "$nombre ($instalacion)",
    async ({ nombre, instalacion, ediciones, plantilla }) => {
      const visitaId = await sembrar(instalacion, ediciones, plantilla);
      const texto = await pdfTextoOperadores((await generarPreInforme(visitaId))!);
      await expect(texto).toMatchFileSnapshot(path.join("__paridad__", `${nombre}.txt`));
    }
  );
});
