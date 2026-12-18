// Visita PERIAPICAL 100 % sintética para los goldens P1/P2 y las pruebas del
// informe (cliente, contactos, Director, generador, mediciones: todo inventado;
// nunca nombres, cédulas ni licencias reales). Quien la use debe mockear
// `@/lib/supabase/storage` (descargarEvidencia) y `@/lib/pdf/imagen-pdf`
// (reducirParaPdf) y stubbear `createImageBitmap`: las evidencias se resuelven
// por `url_storage` (fake-indexeddb no conserva instancias de Blob).
import { db } from "@/lib/db";
import { CONFIGURACION_INFORME_ID } from "@/lib/db/types";
import type { PeriInformeSeccion } from "@/lib/equipos/periapical/db/types";
import { randomUUID } from "@/lib/uuid";
import { seedGraph } from "@/test/seed";

const AHORA = "2026-11-15T10:00:00.000Z";
const sync = { sync_status: "synced" as const, last_modified: AHORA };

export interface OpcionesSintetica {
  portatil?: boolean;
  estadoVisita?: "en_progreso" | "aprobada";
  /** Siembra datos de las pruebas, evidencias y secciones editadas (default: true). */
  conPruebas?: boolean;
}

export async function sembrarPeriSintetica(opts: OpcionesSintetica = {}) {
  const { portatil = false, estadoVisita = "en_progreso", conPruebas = true } = opts;
  const { visita, equipo, cliente, sede, ubicacion } = await seedGraph({
    tipoEquipo: portatil ? "PERIAPICAL_PORTATIL" : "PERIAPICAL",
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
    gen_fecha_fabricacion: "03/2019",
    gen_fase: "alta_frecuencia",
    distancia_foco_paciente: 20,
    sistema_adquisicion: "Película",
    filtracion_inherente_mmal: 1.5,
    tipo_instalacion: portatil ? "portatil" : "fijo",
  });
  await db.tubos.where("equipo_id").equals(equipo.id!).modify({
    marca: "TUBO-SINT",
    modelo: "TUBO-MOD-SINT",
    numero_serie: "TUBO-SERIE-0001",
    tipo: "Anodo fijo",
    kv_max: 70,
    ma_max: 8,
    foco_fino_mm: 0.8,
    foco_grueso_mm: undefined,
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
    temperatura_c: 21,
    presion_hpa: 750,
  });
  await db.sala_dimensiones.add({
    id: randomUUID(),
    ubicacion_id: ubicacion.id!,
    ancho_m: 3,
    largo_m: 4,
    alto_m: 2.5,
    area_m2: 12,
  } as never);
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
  await db.equipo_identificaciones.add({
    id: randomUUID(),
    equipo_id: equipo.id!,
    subtabla: "otra",
    nombre: "PLACA-ADICIONAL-SINT",
    orden: 1,
    url_storage: "equipo/placa-sint.png",
    ...sync,
  } as never);

  if (conPruebas) await sembrarPruebas(visitaId, equipo.id!);
  return visitaId;
}

/** Datos de las nueve pruebas: 3.A.1 con un punto no conforme y 3.A.9 no ejecutada; el resto conforme. */
async function sembrarPruebas(visitaId: string, equipoId: string) {
  const v = { visita_id: visitaId, ...sync };

  // 3.A.1: un punto conforme y otro no conforme -> NO FAVORABLE con acciones.
  await db.conv_levantamiento_setup.add({
    id: randomUUID(),
    ...v,
    fondo_natural_usv_h: 0.1,
    tecnica_kv: 70,
    tecnica_ma: 7,
    tecnica_tiempo_s: 0.5,
    w_estimada: 13.3333,
    w_estandar: 4,
    factor_uso_u: 1,
    semanas_laborales: 50,
  });
  await db.conv_mediciones.bulkAdd([
    {
      id: randomUUID(),
      ...v,
      punto_numero: 1,
      ubicacion_descripcion: "Puerta",
      tasa_dosis_usv_h: 2,
      tasa_dosis_msv_h: 0.002,
      factor_ocupacion_t: 0.2,
      tipo_area: "supervisada",
      dosis_anual_msv: 0.01,
      concepto: "Conforme",
    },
    {
      id: randomUUID(),
      ...v,
      punto_numero: 2,
      ubicacion_descripcion: "Control",
      tasa_dosis_usv_h: 40,
      tasa_dosis_msv_h: 0.04,
      factor_ocupacion_t: 1,
      tipo_area: "supervisada",
      dosis_anual_msv: 0.75,
      concepto: "No_conforme",
    },
  ]);

  // 3.A.2: inspección + elemento conformes -> FAVORABLE.
  await db.conv_inspeccion_items.bulkAdd([
    { id: randomUUID(), ...v, seccion: "equipo", item_numero: 1, concepto: "Conforme" },
    { id: randomUUID(), ...v, seccion: "equipo", item_numero: 2, concepto: "Conforme" },
    {
      id: randomUUID(),
      ...v,
      seccion: "condiciones_operacion",
      item_numero: 1,
      concepto: "Conforme",
    },
    {
      id: randomUUID(),
      ...v,
      seccion: "condiciones_operacion",
      item_numero: 4,
      concepto: "No_aplica",
    },
  ]);
  await db.conv_elementos_proteccion.add({
    id: "elem-sint-1",
    ...v,
    descripcion: "Delantal plomado",
    cantidad: 1,
    concepto: "Conforme",
  });

  // 3.A.3: colimación conforme.
  await db.peri_colimacion.add({
    id: randomUUID(),
    ...v,
    distancia_foco_piel_min_cm: 22,
    tecnica_kv: 66,
    tecnica_ma: 7,
    tecnica_tiempo_s: 0.5,
    diametro_cono_interno_nominal_cm: 4,
    diametro_cono_externo_nominal_cm: 6,
    diametro_campo_medido_cm: 5.5,
  } as never);

  // 3.A.4-3.A.8: disparos RaySafe (kerma en mGy). Bloque 3 = molar superior a 66 kV.
  await db.conv_raysafe_setup.add({
    id: randomUUID(),
    ...v,
    distancia_foco_sensor_cm: 100,
    unidad_kerma: "mgy",
  });
  let toma = 0;
  const disparos = (
    grupo: number,
    kv: number,
    t: number,
    kvMedidos: number[],
    tMedidos: number[],
    kermas: number[],
    chr: number
  ) =>
    kermas.map((dosis, i) => ({
      id: randomUUID(),
      ...v,
      tipo_medicion: "principal" as const,
      grupo_numero: grupo,
      toma_numero: ++toma,
      kv_nominal: kv,
      ma_nominal: 7,
      tiempo_nominal_s: t,
      kv_medido: kvMedidos[i],
      tiempo_medido_s: tMedidos[i],
      dosis_medida_mgy: dosis,
      chr_medido_mmal: chr,
    }));
  await db.conv_raysafe_mediciones.bulkAdd([
    ...disparos(1, 60, 0.2, [60, 61, 59], [0.2, 0.21, 0.2], [0.1, 0.1, 0.1], 1.6),
    ...disparos(2, 70, 0.4, [70, 71, 69], [0.4, 0.41, 0.4], [0.2, 0.2, 0.2], 2.2),
    ...disparos(3, 66, 0.5, [66, 66, 66], [0.5, 0.5, 0.5], [1.0, 1.05, 0.95], 1.9),
    ...disparos(4, 66, 1.0, [66, 66, 66], [1.0, 1.0, 1.0], [2.0, 2.1, 1.9], 1.9),
    ...disparos(5, 66, 1.5, [66, 66, 66], [1.5, 1.5, 1.5], [3.0, 3.15, 2.85], 1.9),
  ]);
  await db.peri_valores_base.add({
    id: randomUUID(),
    equipo_id: equipoId,
    kerma_base_mgy: 1.0,
    tecnica_kv: 66,
    tecnica_mas: 3.5,
    distancia_foco_sensor_cm: 100,
    ...sync,
  } as never);

  // 3.A.9: película, objeto no visible.
  await db.peri_procesamiento.add({
    id: randomUUID(),
    ...v,
    tecnica_kv: 60,
    tecnica_ma: 7,
    tecnica_tiempo_s: 0.2,
    distancia_foco_pelicula_cm: 20,
    resultado: "No_visible",
  } as never);

  // Ediciones del físico: 3.A.1 con acciones propias, 3.A.4 con Análisis propio
  // y 3.A.9 no ejecutada (las nueve pruebas se imprimen completas).
  await db.conv_informe_secciones.bulkAdd([
    {
      id: randomUUID(),
      ...v,
      prueba_codigo: "3.A.1",
      orden: 1,
      incluida: true,
      acciones_correctivas: "Acción sintética editada para la 3.A.1.",
    },
    {
      id: randomUUID(),
      ...v,
      prueba_codigo: "3.A.4",
      orden: 4,
      incluida: true,
      observaciones: "Análisis sintético editado para la 3.A.4.",
    },
    {
      id: randomUUID(),
      ...v,
      prueba_codigo: "3.A.9",
      orden: 9,
      incluida: true,
      concepto: "No_favorable_no_ejecutada",
    },
  ] as PeriInformeSeccion[]);

  // Evidencias por slot (se resuelven por url_storage).
  await db.conv_evidencias.bulkAdd(
    [
      { prueba_codigo: "3.A.1", slot: "plano_radiometrico", descripcion: "plano" },
      { prueba_codigo: "3.A.2", slot: "equipo_rayos_x", descripcion: "equipo" },
      { prueba_codigo: "3.A.2", slot: "elemento_elem-sint-1", descripcion: "delantal" },
    ].map((e, i) => ({
      id: `ev-sint-${i}`,
      ...v,
      ...e,
      url_storage: `visitas/ev-sint-${i}.png`,
    })) as never
  );
}
