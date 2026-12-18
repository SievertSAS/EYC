// Golden del informe PERIAPICAL (FT-LEC-6a), fase de la carcasa (PR2a).
//
// Genera el PDF de una visita PERIAPICAL sintética y compara solo los operandos de
// texto contra `__paridad__/P1.txt`. Datos 100 % sintéticos (sin nombres, cédulas ni
// licencias reales). Mismas reglas que `pre-informe-paridad.test.ts`: con `CI=true`
// un golden ausente FALLA; localmente se crea y se REVISA a mano antes de commitear.
// NUNCA correr con `-u` para "arreglar" un diff.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import path from "node:path";
import { db } from "@/lib/db";
import { CONFIGURACION_INFORME_ID } from "@/lib/db/types";
import { randomUUID } from "@/lib/uuid";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { pdfTextoOperadores } from "@/test/pdf-text";
import { plantillaPeri } from "@/test/plantilla-peri";
import type { PeriInformeSeccion } from "@/lib/equipos/periapical/db/types";
import { generarPreInforme, resetLogoCache, resetMarcaAguaCache } from "./generar-pre-informe";

const AHORA = "2026-11-15T10:00:00.000Z";
const sync = { sync_status: "synced" as const, last_modified: AHORA };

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

/** Visita PERIAPICAL 100 % sintética (cliente, contactos, Director y generador inventados). */
async function sembrarSintetica(estadoVisita: "en_progreso" | "aprobada" = "en_progreso") {
  const { visita, equipo, cliente, sede, ubicacion } = await seedGraph({
    tipoEquipo: "PERIAPICAL",
    estadoVisita,
  });
  const visitaId = visita!.id!;
  await db.clientes.update(cliente.id!, {
    nombre_cliente: "CLINICA-SINTETICA S.A.S.",
    nit: "900000000",
    digito_verificacion: "0",
    naturaleza: "privado",
    direccion: "Calle 0 # 0-00",
    telefono: "000 0000000",
    email: "contacto@ejemplo.invalid",
    nombre_representante_legal: "REPRESENTANTE-SINTETICO",
  });
  await db.sedes.update(sede.id!, {
    nombre_sede: "SEDE-SINTETICA",
    direccion_sede: "Carrera 0 # 0-00",
    ciudad: "CIUDAD-SINT",
    departamento: "DEPTO-SINT",
  });
  await db.ubicaciones_rx.update(ubicacion.id!, {
    nombre_servicio: "SERVICIO-SINTETICO",
    licencia: "LIC-SINTETICA-0001",
    codigo_habilitacion: "HAB-SINT-0001",
  });
  await db.equipos.update(equipo.id!, {
    gen_marca: "MARCA-SINT",
    gen_modelo: "MODELO-SINT",
    gen_numero_serie: "SERIE-SINT-0001",
  });
  await db.visitas.update(visitaId, {
    fecha_visita: "2026-11-10",
    dias_laborados_semana: 5,
    pacientes_por_semana: 40,
    kv_maximo_usado: 70,
    porcentaje_rechazo: 2,
    max_disparos_paciente: 2,
    mas_maximo_usado: 10,
    radiografias_por_semana: 80,
  });
  await db.contactos.bulkAdd([
    {
      id: randomUUID(),
      cliente_id: cliente.id!,
      nombre: "MEDICO-SINT",
      cargo: "medico_responsable",
      para_programar: false,
      ...sync,
    },
    {
      id: randomUUID(),
      cliente_id: cliente.id!,
      nombre: "TECNOLOGO-SINT",
      cargo: "tecnologo",
      email: "tecnologo@ejemplo.invalid",
      telefono: "000 0000001",
      para_programar: false,
      ...sync,
    },
    {
      id: randomUUID(),
      cliente_id: cliente.id!,
      nombre: "OPR-SINT",
      cargo: "opr",
      para_programar: false,
      ...sync,
    },
    {
      id: randomUUID(),
      cliente_id: cliente.id!,
      nombre: "RESPONSABLE-VISITA-SINT",
      cargo: "responsable_visita",
      cedula: "0000000001",
      para_programar: false,
      ...sync,
    },
  ]);
  await db.informes.add({
    id: randomUUID(),
    visita_id: visitaId,
    equipo_id: equipo.id!,
    ubicacion_id: ubicacion.id!,
    numero_informe: "INF-SINT-0001",
    version_actual: 1,
    qr_token: "token-sintetico",
    fecha_emision: "2026-11-15",
    fecha_vencimiento: "2028-11-15",
    estado: "borrador",
    ...sync,
  } as never);
  await db.usuarios.add({
    id: "u-generador-sint",
    nombre: "GENERADOR-SINT",
    cedula: "0000000002",
    cargo: "tecnico",
    activo: true,
    titulo_firma: "Físico Técnico",
  } as never);
  await db.configuracion_informe.put({
    id: CONFIGURACION_INFORME_ID,
    director_nombre: "DIRECTOR-SINT",
    director_titulo: "Director Técnico Sintético",
    director_cedula: "0000000003",
    director_licencia: "Lic. SINT-0000",
  });

  // 3.A.1: un punto conforme y otro no conforme -> NO FAVORABLE con acciones.
  const v = { visita_id: visitaId, ...sync };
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
  // 3.A.2: inspección + elemento conformes -> FAVORABLE.
  await db.conv_inspeccion_items.bulkAdd([
    { id: randomUUID(), ...v, seccion: "equipo", item_numero: 1, concepto: "Conforme" },
    { id: randomUUID(), ...v, seccion: "equipo", item_numero: 2, concepto: "Conforme" },
  ]);
  await db.conv_elementos_proteccion.add({
    id: randomUUID(),
    ...v,
    descripcion: "Delantal plomado",
    cantidad: 1,
    concepto: "Conforme",
  });
  // 3.A.5 excluida (NO APLICA) y 3.A.9 sin ejecutar; el resto queda pendiente.
  await db.conv_informe_secciones.bulkAdd([
    {
      id: randomUUID(),
      ...v,
      prueba_codigo: "3.A.5",
      orden: 5,
      incluida: false,
    } as PeriInformeSeccion,
    {
      id: randomUUID(),
      ...v,
      prueba_codigo: "3.A.9",
      orden: 9,
      incluida: true,
      concepto: "No_favorable_no_ejecutada",
    } as PeriInformeSeccion,
  ]);
  return visitaId;
}

describe("golden del informe PERIAPICAL (carcasa)", () => {
  it("P1 (fijo, borrador)", async () => {
    const visitaId = await sembrarSintetica();
    const blob = await generarPreInforme(visitaId, {
      plantilla: plantillaPeri(),
      usuarioGeneradorId: "u-generador-sint",
    });
    expect(blob).not.toBeNull();
    const texto = await pdfTextoOperadores(blob!);

    // Higiene del golden: sin placeholders de la plantilla, sin valores no
    // finitos y sin textos de radiografía general.
    expect(texto).not.toMatch(/XXXXX|#DIV\/0!|NaN|Infinity/);
    expect(texto).not.toMatch(/radiografía general|RADIOLOGÍA GENERAL/i);
    // Orden de la carcasa: portada y CONTENIDO primero; luego los títulos del
    // cuerpo (última aparición, para no confundirlos con las filas del CONTENIDO).
    const portada = [texto.indexOf("Informe T"), texto.indexOf("(CONTENIDO)")];
    const cuerpo = [
      "(INFORMACIÓN DE LA PRÁCTICA)",
      "(INTRODUCCIÓN)",
      "(RESUMEN DE RESULTADOS)",
      "(CONCEPTO)",
      "(ACCIONES CORRECTIVAS)",
      "(FIRMAS)",
    ].map((t) => texto.lastIndexOf(t));
    const orden = [...portada, ...cuerpo];
    expect(orden.every((i) => i >= 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);

    await expect(texto).toMatchFileSnapshot(path.join("__paridad__", "P1.txt"));
  });
});
