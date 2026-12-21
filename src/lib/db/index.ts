import Dexie, { type EntityTable } from "dexie";
import type { PlantillaInforme } from "@/lib/plantillas/types";
import { normalizarAreasFlotantes } from "@/lib/ubicaciones/flotantes";
import { instalarRegistroCampos } from "./campos-pendientes";
import type {
  Cliente,
  Contacto,
  Sede,
  Departamento,
  Municipio,
  UbicacionRx,
  Equipo,
  EquipoMovimiento,
  Tubo,
  Colimador,
  Gantry,
  EquipoIdentificacion,
  SalaDimensiones,
  ParteEquipo,
  ValoresReferencia,
  Usuario,
  RolPermiso,
  ConfiguracionInforme,
  Cotizacion,
  Solicitud,
  VisitaEjecucion,
  GrupoPrueba,
  GrupoResultado,
  PruebaDefinicion,
  PruebaResultado,
  MedicionRadiometrica,
  EvidenciaFotografica,
  ElementoProteccion,
  Informe,
  InformeVersion,
  ChangeLog,
  SyncMeta,
  SyncRetry,
  UbicacionFlotanteCatalogo,
} from "./types";
import type {
  ConvLevantamientoSetup,
  ConvMedicionRadiometrica,
  ConvInspeccionItem,
  ConvElementoProteccion,
  ConvRaysafeSetup,
  ConvRaysafeMedicion,
  ConvCaeSetup,
  ConvCaeMedicion,
  ConvDdiMedicion,
  ConvCassetteInspeccion,
  ConvUniformidadCr,
  ConvColimacion,
  ConvUniformidadDetector,
  ConvResolucion,
  ConvBajoContraste,
  ConvMtf,
  ConvEquipoValoresBase,
  ConvInformeSeccion,
  ConvResultadoPrueba,
  ConvEvidencia,
} from "@/lib/equipos/convencional/db/types";
import type {
  PeriColimacion,
  PeriProcesamiento,
  PeriValoresBase,
} from "@/lib/equipos/periapical/db/types";

/**
 * Motor genérico de dedupe usado por las migraciones que vuelven única una
 * clave lógica (ver v19 y v21). Agrupa `filas` por `clave`, y en cada grupo
 * con más de un elemento conserva la fila `editada` (o la más antigua si
 * ninguna lo está) y borra el resto. Extraído a función de módulo (en vez de
 * quedar anidado dentro del `.upgrade()`) para poder testearlo llamándolo
 * directo, sin tener que disparar una migración real de Dexie.
 */
export async function dedupeFilasPorClave<T extends Record<string, unknown>>(
  tabla: Dexie.Table<T, unknown>,
  clave: (fila: T) => string,
  editada: (fila: T) => boolean
): Promise<void> {
  const filas: T[] = await tabla.toArray();
  const porClave = new Map<string, T[]>();
  for (const fila of filas) {
    const grupo = porClave.get(clave(fila)) ?? [];
    grupo.push(fila);
    porClave.set(clave(fila), grupo);
  }
  for (const grupo of porClave.values()) {
    if (grupo.length <= 1) continue;
    grupo.sort((a, b) => {
      const editadaA = editada(a) ? 1 : 0;
      const editadaB = editada(b) ? 1 : 0;
      if (editadaA !== editadaB) return editadaB - editadaA;
      return String(a.creado_en ?? "").localeCompare(String(b.creado_en ?? ""));
    });
    await tabla.bulkDelete(grupo.slice(1).map((f) => f.id));
  }
}

/**
 * v26 (#188): `visitas.ubicaciones_flotantes` pasó de `string[]` (nombres) a
 * `{ nombre, descripcion }[]`. Convierte las filas locales con elementos
 * viejos. No toca `sync_status` ni `last_modified`: el servidor convierte las
 * suyas con la migración 052 y la lectura normaliza igual cualquier resto
 * (`normalizarAreasFlotantes`), así que no hace falta re-subir nada.
 */
export async function migrarUbicacionesFlotantesV26(
  tabla: Dexie.Table<Record<string, unknown>, string>
): Promise<void> {
  await tabla
    .filter(
      (v) =>
        Array.isArray(v.ubicaciones_flotantes) &&
        v.ubicaciones_flotantes.some((a: unknown) => typeof a === "string")
    )
    .modify((v) => {
      v.ubicaciones_flotantes = normalizarAreasFlotantes(v.ubicaciones_flotantes);
    });
}

interface EspecDedupeV21 {
  tabla: string;
  clave: (fila: Record<string, unknown>) => string;
  editada: (fila: Record<string, unknown>) => boolean;
}

/**
 * Claves lógicas + criterio de "fila editada" para el dedupe de v21, una
 * por tabla. Separado del `.upgrade()` (que solo itera esta lista) para
 * poder testear cada `clave`/`editada` llamándolas directo.
 */
export const especsDedupeV21: EspecDedupeV21[] = [
  {
    tabla: "conv_inspeccion_items",
    clave: (f) => `${f.visita_id}|${f.seccion}|${f.item_numero}`,
    // concepto no sirve para distinguir "editada": el seed siempre lo
    // deja en "Conforme".
    editada: (f) => !!f.observacion,
  },
  {
    tabla: "conv_raysafe_mediciones",
    clave: (f) => `${f.visita_id}|${f.toma_numero}`,
    editada: (f) =>
      f.kv_medido != null ||
      f.dosis_medida_mgy != null ||
      f.tiempo_medido_s != null ||
      f.chr_medido_mmal != null ||
      f.ma_nominal != null ||
      f.tiempo_nominal_s != null,
  },
  {
    tabla: "conv_cae_mediciones",
    clave: (f) => `${f.visita_id}|${f.toma_numero}`,
    editada: (f) =>
      f.carga_mas != null || f.ei != null || f.di != null || f.tei != null || f.dap != null,
  },
  {
    tabla: "conv_ddi_mediciones",
    clave: (f) => `${f.visita_id}|${f.grupo}|${f.toma_numero}`,
    editada: (f) =>
      f.serie_detector != null ||
      f.carga_mas != null ||
      f.ei != null ||
      f.di != null ||
      f.tei != null ||
      f.ei_base != null ||
      f.di_base != null,
  },
];

class EyCDatabase extends Dexie {
  clientes!: EntityTable<Cliente, "id">;
  contactos!: EntityTable<Contacto, "id">;
  sedes!: EntityTable<Sede, "id">;
  departamentos!: EntityTable<Departamento, "id">;
  municipios!: EntityTable<Municipio, "id">;
  ubicaciones_rx!: EntityTable<UbicacionRx, "id">;
  equipos!: EntityTable<Equipo, "id">;
  equipo_movimientos!: EntityTable<EquipoMovimiento, "id">;
  tubos!: EntityTable<Tubo, "id">;
  colimadores!: EntityTable<Colimador, "id">;
  gantry!: EntityTable<Gantry, "id">;
  equipo_identificaciones!: EntityTable<EquipoIdentificacion, "id">;
  sala_dimensiones!: EntityTable<SalaDimensiones, "id">;
  partes_equipo!: EntityTable<ParteEquipo, "id">;
  valores_referencia!: EntityTable<ValoresReferencia, "id">;
  usuarios!: EntityTable<Usuario, "id">;
  rol_permisos!: EntityTable<RolPermiso, "id">;
  cotizaciones!: EntityTable<Cotizacion, "id">;
  solicitudes!: EntityTable<Solicitud, "id">;
  prueba_definiciones!: EntityTable<PruebaDefinicion, "id">;
  grupo_pruebas!: EntityTable<GrupoPrueba, "id">;
  grupo_resultados!: EntityTable<GrupoResultado, "id">;
  visitas!: EntityTable<VisitaEjecucion, "id">;
  prueba_resultados!: EntityTable<PruebaResultado, "id">;
  mediciones_radiometricas!: EntityTable<MedicionRadiometrica, "id">;
  evidencias!: EntityTable<EvidenciaFotografica, "id">;
  elementos_proteccion!: EntityTable<ElementoProteccion, "id">;
  informes!: EntityTable<Informe, "id">;
  informe_versiones!: EntityTable<InformeVersion, "id">;
  change_logs!: EntityTable<ChangeLog, "id">;
  sync_meta!: EntityTable<SyncMeta, "table_name">;
  /** Clave compuesta `[table_name+record_id]` — Dexie no soporta EntityTable con PK compuesta */
  sync_retry!: Dexie.Table<SyncRetry, [string, string]>;

  // ─── Convencional (tablas dedicadas) ───
  conv_levantamiento_setup!: EntityTable<ConvLevantamientoSetup, "id">;
  conv_mediciones!: EntityTable<ConvMedicionRadiometrica, "id">;
  conv_inspeccion_items!: EntityTable<ConvInspeccionItem, "id">;
  conv_elementos_proteccion!: EntityTable<ConvElementoProteccion, "id">;
  conv_raysafe_setup!: EntityTable<ConvRaysafeSetup, "id">;
  conv_raysafe_mediciones!: EntityTable<ConvRaysafeMedicion, "id">;
  conv_cae_setup!: EntityTable<ConvCaeSetup, "id">;
  conv_cae_mediciones!: EntityTable<ConvCaeMedicion, "id">;
  conv_ddi_mediciones!: EntityTable<ConvDdiMedicion, "id">;
  conv_cassette_inspeccion!: EntityTable<ConvCassetteInspeccion, "id">;
  conv_uniformidad_cr!: EntityTable<ConvUniformidadCr, "id">;
  conv_colimacion!: EntityTable<ConvColimacion, "id">;
  conv_uniformidad_detector!: EntityTable<ConvUniformidadDetector, "id">;
  conv_resolucion!: EntityTable<ConvResolucion, "id">;
  conv_bajo_contraste!: EntityTable<ConvBajoContraste, "id">;
  conv_mtf!: EntityTable<ConvMtf, "id">;
  conv_equipo_valores_base!: EntityTable<ConvEquipoValoresBase, "id">;
  conv_informe_secciones!: EntityTable<ConvInformeSeccion, "id">;
  conv_resultados_prueba!: EntityTable<ConvResultadoPrueba, "id">;
  conv_evidencias!: EntityTable<ConvEvidencia, "id">;
  peri_colimacion!: EntityTable<PeriColimacion, "id">;
  peri_procesamiento!: EntityTable<PeriProcesamiento, "id">;
  peri_valores_base!: EntityTable<PeriValoresBase, "id">;
  configuracion_informe!: EntityTable<ConfiguracionInforme, "id">;
  plantillas_informe!: EntityTable<PlantillaInforme, "id">;
  catalogo_ubicaciones_flotantes!: EntityTable<UbicacionFlotanteCatalogo, "id">;

  constructor() {
    super("SievertEyC");

    // ─────────────────────────────────────────────────────────────
    //  v1-v12: historial de versiones anteriores — NO MODIFICAR
    //  (Dexie requiere que todas las versiones previas estén presentes)
    // ─────────────────────────────────────────────────────────────

    this.version(1).stores({
      clientes: "++id, nit, nombre_cliente",
      contactos: "++id, cliente_id, cargo",
      sedes: "++id, cliente_id",
      ubicaciones_rx: "++id, sede_id",
      equipos: "++id, ubicacion_id, tipo_equipo",
      equipo_movimientos: "++id, equipo_id, fecha_movimiento",
      tubos: "++id, equipo_id",
      colimadores: "++id, equipo_id",
      gantry: "++id, equipo_id",
      sala_dimensiones: "++id, ubicacion_id",
      partes_equipo: "++id, equipo_id",
      valores_referencia: "++id, equipo_id",
      tecnicos: "++id, cedula, auth_uid, firebase_uid",
      cotizaciones: "++id, cliente_id, estado",
      solicitudes:
        "++id, cliente_id, ubicacion_id, tecnico_asignado_id, pipeline_estado, suitecrm_id",
      prueba_definiciones: "++id, &codigo, plantilla_informe",
      visitas:
        "++id, solicitud_id, equipo_id, ubicacion_id, tecnico_id, estado_visita, sync_status, [equipo_id+ubicacion_id]",
      prueba_resultados:
        "++id, visita_id, prueba_definicion_id, equipo_id, completado, sync_status",
      mediciones_radiometricas: "++id, visita_id, punto_numero, sync_status",
      evidencias: "++id, visita_id, prueba_resultado_id, sync_status",
      elementos_proteccion: "++id, visita_id",
      informes:
        "++id, visita_id, equipo_id, ubicacion_id, numero_informe, &qr_token, estado, fecha_vencimiento, [equipo_id+ubicacion_id]",
      informe_versiones: "++id, informe_id, numero_version, estado",
    });

    this.version(2).stores({
      change_logs: "++id, tabla, registro_id, modificado_por_id, fecha",
    });

    this.version(3).stores({
      grupo_pruebas: "++id, &codigo, tipo_equipo, orden",
      grupo_resultados: "++id, visita_id, grupo_id, equipo_id, completado, sync_status",
      prueba_definiciones: "++id, &codigo, grupo_id, plantilla_informe",
      prueba_resultados:
        "++id, visita_id, grupo_resultado_id, prueba_definicion_id, equipo_id, completado, sync_status",
    });

    this.version(4)
      .stores({
        tecnicos: null,
        usuarios: "++id, cedula, auth_uid, cargo",
        rol_permisos: "++id, [rol+modulo], rol",
      })
      .upgrade(async (tx) => {
        const oldRows = await (tx as unknown as { table: (name: string) => Dexie.Table })
          .table("tecnicos")
          .toArray();
        const usuariosTable = tx.table("usuarios");
        for (const row of oldRows) {
          const cargo =
            row.cargo === "fisico_tecnico" || row.cargo === "ingeniero" || row.cargo === "tecnologo"
              ? "tecnico"
              : (row.cargo ?? "tecnico");
          await usuariosTable.add({
            ...row,
            cargo,
            firebase_uid: undefined,
          });
        }
      });

    this.version(5).stores({
      sync_meta: "&table_name",
      clientes: "++id, nit, nombre_cliente, sync_status",
      contactos: "++id, cliente_id, cargo, sync_status",
      sedes: "++id, cliente_id, sync_status",
      ubicaciones_rx: "++id, sede_id, sync_status",
      equipos: "++id, ubicacion_id, tipo_equipo, sync_status",
      tubos: "++id, equipo_id, sync_status",
      colimadores: "++id, equipo_id, sync_status",
      gantry: "++id, equipo_id, sync_status",
      solicitudes:
        "++id, cliente_id, ubicacion_id, tecnico_asignado_id, pipeline_estado, suitecrm_id, sync_status",
    });

    this.version(6).stores({
      conv_levantamiento_setup: "++id, &visita_id",
      conv_mediciones: "++id, visita_id, punto_numero",
      conv_inspeccion_items: "++id, visita_id, [visita_id+seccion]",
      conv_elementos_proteccion: "++id, visita_id",
      conv_raysafe_mediciones: "++id, visita_id, grupo_medicion",
      conv_resultados_prueba: "++id, visita_id, prueba_codigo, [visita_id+prueba_codigo]",
      conv_evidencias: "++id, visita_id, prueba_codigo, [visita_id+prueba_codigo]",
    });

    this.version(7).stores({
      conv_raysafe_setup: "++id, &visita_id",
      conv_raysafe_mediciones: "++id, visita_id, tipo_medicion, [visita_id+tipo_medicion]",
      conv_cae_mediciones: "++id, visita_id, toma_numero",
    });

    this.version(8).stores({
      conv_ddi_mediciones: "++id, visita_id, grupo, toma_numero",
      conv_cassette_inspeccion: "++id, visita_id, item_numero",
      conv_uniformidad_cr: "++id, visita_id, item_numero",
    });

    this.version(9).stores({
      conv_colimacion: "++id, &visita_id",
      conv_uniformidad_detector: "++id, visita_id, item_numero",
      conv_resolucion: "++id, &visita_id",
      conv_bajo_contraste: "++id, &visita_id",
      conv_mtf: "++id, &visita_id",
    });

    this.version(10).stores({
      conv_informe_secciones: "++id, visita_id, prueba_codigo, [visita_id+prueba_codigo]",
    });

    this.version(11).stores({
      departamentos: "id",
      municipios: "id, departamento_id",
    });

    this.version(12).stores({
      conv_cae_setup: "++id, &visita_id",
    });

    // ─────────────────────────────────────────────────────────────
    //  v13: migración a UUID como clave primaria
    //
    //  Todos los id pasan de auto-increment numérico a string UUID
    //  generado en el cliente con crypto.randomUUID().
    //  Las tablas DIVIPOLA (departamentos, municipios) NO se migran
    //  porque sus IDs son códigos DANE estables.
    //
    //  IMPORTANTE: esta migración requiere que la DB esté vacía
    //  (ejecutar reset de datos antes de actualizar la app).
    // ─────────────────────────────────────────────────────────────
    this.version(13).stores({
      clientes: "id, nit, nombre_cliente, sync_status",
      contactos: "id, cliente_id, cargo, sync_status",
      sedes: "id, cliente_id, sync_status",
      ubicaciones_rx: "id, sede_id, sync_status",
      equipos: "id, ubicacion_id, tipo_equipo, sync_status",
      equipo_movimientos: "id, equipo_id",
      tubos: "id, equipo_id, sync_status",
      colimadores: "id, equipo_id, sync_status",
      gantry: "id, equipo_id, sync_status",
      sala_dimensiones: "id, ubicacion_id",
      partes_equipo: "id, equipo_id",
      valores_referencia: "id, equipo_id",
      usuarios: "id, cedula, auth_uid, cargo",
      rol_permisos: "id, [rol+modulo], rol",
      cotizaciones: "id, cliente_id",
      solicitudes:
        "id, cliente_id, ubicacion_id, tecnico_asignado_id, pipeline_estado, sync_status",
      prueba_definiciones: "id, &codigo, grupo_id, plantilla_informe",
      grupo_pruebas: "id, &codigo, tipo_equipo, orden",
      grupo_resultados: "id, visita_id, grupo_id, equipo_id, completado, sync_status",
      visitas: "id, solicitud_id, equipo_id, ubicacion_id, tecnico_id, estado_visita, sync_status",
      prueba_resultados:
        "id, visita_id, grupo_resultado_id, prueba_definicion_id, equipo_id, completado, sync_status",
      mediciones_radiometricas: "id, visita_id, punto_numero, sync_status",
      evidencias: "id, visita_id, sync_status",
      elementos_proteccion: "id, visita_id",
      informes: "id, visita_id, equipo_id, ubicacion_id, numero_informe, &qr_token, estado",
      informe_versiones: "id, informe_id, numero_version",
      change_logs: "id, tabla, registro_id, fecha",
      // Conv — ahora con sync_status
      conv_levantamiento_setup: "id, &visita_id, sync_status",
      conv_mediciones: "id, visita_id, punto_numero, sync_status",
      conv_inspeccion_items: "id, visita_id, [visita_id+seccion], sync_status",
      conv_elementos_proteccion: "id, visita_id, sync_status",
      conv_raysafe_setup: "id, &visita_id, sync_status",
      conv_raysafe_mediciones:
        "id, visita_id, tipo_medicion, [visita_id+tipo_medicion], sync_status",
      conv_cae_setup: "id, &visita_id, sync_status",
      conv_cae_mediciones: "id, visita_id, toma_numero, sync_status",
      conv_ddi_mediciones: "id, visita_id, grupo, toma_numero, sync_status",
      conv_cassette_inspeccion: "id, visita_id, item_numero, sync_status",
      conv_uniformidad_cr: "id, visita_id, item_numero, sync_status",
      conv_colimacion: "id, &visita_id, sync_status",
      conv_uniformidad_detector: "id, visita_id, item_numero, sync_status",
      conv_resolucion: "id, &visita_id, sync_status",
      conv_bajo_contraste: "id, &visita_id, sync_status",
      conv_mtf: "id, &visita_id, sync_status",
      conv_informe_secciones:
        "id, visita_id, prueba_codigo, [visita_id+prueba_codigo], sync_status",
      conv_resultados_prueba:
        "id, visita_id, prueba_codigo, [visita_id+prueba_codigo], sync_status",
      conv_evidencias: "id, visita_id, prueba_codigo, [visita_id+prueba_codigo], sync_status",
    });

    // ─────────────────────────────────────────────────────────────
    //  v14 — habilitar sync de traslados de equipo.
    //  Solo agrega el índice sync_status a equipo_movimientos para
    //  que el motor de sync pueda seleccionar filas pendientes.
    //  (agregar un índice no borra datos; Dexie migra en sitio)
    // ─────────────────────────────────────────────────────────────
    this.version(14).stores({
      equipo_movimientos: "id, equipo_id, ubicacion_nueva_id, sync_status",
    });

    // ─────────────────────────────────────────────────────────────
    //  v15 — retry con backoff exponencial para push fallido.
    //  Tabla nueva, aditiva — no migra ni toca tablas existentes.
    // ─────────────────────────────────────────────────────────────
    this.version(15).stores({
      sync_retry: "&[table_name+record_id], table_name, next_attempt_at",
    });

    // ─────────────────────────────────────────────────────────────
    //  v16 — "otras identificaciones" del equipo (#61). Tabla nueva,
    //  aditiva. Foto rotulada por equipo; sincroniza bidireccional y
    //  su blob va al bucket `evidencias` como las demás imágenes.
    // ─────────────────────────────────────────────────────────────
    this.version(16).stores({
      equipo_identificaciones: "id, equipo_id, sync_status",
    });

    // ─────────────────────────────────────────────────────────────
    //  v17 — valores base de pruebas 2.x a nivel de EQUIPO (#110).
    //  Tabla nueva, aditiva. 1 registro por equipo (índice único
    //  &equipo_id), a diferencia de las demás conv_* que son por visita.
    // ─────────────────────────────────────────────────────────────
    this.version(17).stores({
      conv_equipo_valores_base: "id, &equipo_id, sync_status",
    });

    // ─────────────────────────────────────────────────────────────
    //  v18 — habilitar sync bidireccional de informes/informe_versiones
    //  (#154). Antes eran MASTER_TABLES (solo pull); el motor de sync
    //  nunca subía el informe creado/publicado localmente, así que la
    //  página pública /verificar/[token] (que consulta Supabase directo)
    //  nunca lo encontraba. Solo agrega el índice sync_status para que
    //  el motor pueda seleccionar filas pendientes de push.
    // ─────────────────────────────────────────────────────────────
    this.version(18).stores({
      informes:
        "id, visita_id, equipo_id, ubicacion_id, numero_informe, &qr_token, estado, sync_status",
      informe_versiones: "id, informe_id, numero_version, sync_status",
    });

    // ─────────────────────────────────────────────────────────────
    //  v19 — dedupe de conv_informe_secciones antes de v20.
    //  Bug: el auto-seed local (pre-informe-modulo.tsx) y el pull de sync
    //  podían insertar el mismo (visita_id, prueba_codigo) con dos `id`
    //  distintos -- el índice [visita_id+prueba_codigo] no era único, así
    //  que Dexie los dejaba convivir (informe con pruebas repetidas). Acá
    //  se limpia lo que ya exista para que v20 pueda volver ese índice
    //  único sin que la migración falle por datos en conflicto.
    // ─────────────────────────────────────────────────────────────
    this.version(19)
      .stores({})
      .upgrade(async (tx) => {
        const tabla = tx.table("conv_informe_secciones");
        const filas = await tabla.toArray();
        const porClave = new Map<string, typeof filas>();
        for (const fila of filas) {
          const clave = `${fila.visita_id}|${fila.prueba_codigo}`;
          const grupo = porClave.get(clave) ?? [];
          grupo.push(fila);
          porClave.set(clave, grupo);
        }
        for (const grupo of porClave.values()) {
          if (grupo.length <= 1) continue;
          // Se conserva la fila con datos editados por el usuario (concepto/
          // observaciones/acciones correctivas); si ninguna tiene edición,
          // la más vieja. El resto son sobrantes del auto-seed duplicado.
          grupo.sort((a, b) => {
            const editadaA =
              a.concepto != null || a.observaciones || a.acciones_correctivas ? 1 : 0;
            const editadaB =
              b.concepto != null || b.observaciones || b.acciones_correctivas ? 1 : 0;
            if (editadaA !== editadaB) return editadaB - editadaA;
            return (a.creado_en ?? "").localeCompare(b.creado_en ?? "");
          });
          await tabla.bulkDelete(grupo.slice(1).map((f) => f.id));
        }
      });

    // ─────────────────────────────────────────────────────────────
    //  v20 — [visita_id+prueba_codigo] pasa a ser único en
    //  conv_informe_secciones. Con v19 ya deduplicado, un `.add()` sobre
    //  una prueba que ya existe ahora lanza en vez de crear un duplicado.
    // ─────────────────────────────────────────────────────────────
    this.version(20).stores({
      conv_informe_secciones:
        "id, visita_id, prueba_codigo, &[visita_id+prueba_codigo], sync_status",
    });

    // ─────────────────────────────────────────────────────────────
    //  v21 — dedupe de las tablas de disparos/ítems por defecto antes de
    //  v22. Mismo bug que v19: el auto-seed local de cada módulo (grupo A/B/
    //  C/D) corre por dispositivo, así que dos técnicos con la misma visita
    //  abierta a la vez podían sembrar cada uno su propio set de filas antes
    //  de sincronizar. Acá se limpia lo que ya exista para que v22 pueda
    //  volver únicas las claves lógicas sin que la migración falle.
    // ─────────────────────────────────────────────────────────────
    this.version(21)
      .stores({})
      .upgrade(async (tx) => {
        for (const espec of especsDedupeV21) {
          await dedupeFilasPorClave(tx.table(espec.tabla), espec.clave, espec.editada);
        }
      });

    // ─────────────────────────────────────────────────────────────
    //  v22 — las claves lógicas de disparos/ítems por defecto pasan a ser
    //  únicas. Con v21 ya deduplicado, un `.add()` sobre una toma/ítem que
    //  ya existe ahora lanza en vez de crear un duplicado (ver
    //  inspeccionInsertadaRef / disparosInsertadosRef / ddiInsertadoRef).
    // ─────────────────────────────────────────────────────────────
    this.version(22).stores({
      conv_inspeccion_items:
        "id, visita_id, [visita_id+seccion], &[visita_id+seccion+item_numero], sync_status",
      conv_raysafe_mediciones:
        "id, visita_id, tipo_medicion, [visita_id+tipo_medicion], &[visita_id+toma_numero], sync_status",
      conv_cae_mediciones: "id, visita_id, toma_numero, &[visita_id+toma_numero], sync_status",
      conv_ddi_mediciones:
        "id, visita_id, grupo, toma_numero, &[visita_id+grupo+toma_numero], sync_status",
    });

    // ─────────────────────────────────────────────────────────────
    //  v23 — configuración global del informe (#194/#195): datos del
    //  Director Técnico. Tabla maestra de una fila (solo baja por el pull).
    // ─────────────────────────────────────────────────────────────
    this.version(23).stores({
      configuracion_informe: "id",
    });

    // ─────────────────────────────────────────────────────────────
    //  v24 — plantillas de informe versionadas por tipo de equipo (#196).
    //  Tabla maestra: solo baja por el pull; se escribe vía /api/plantillas.
    // ─────────────────────────────────────────────────────────────
    this.version(24).stores({
      plantillas_informe: "id, tipo_equipo, estado, [tipo_equipo+estado]",
    });

    // ─────────────────────────────────────────────────────────────
    //  v25 — catálogo de ubicaciones flotantes del portátil (#188). Tabla
    //  de sync bidireccional: el técnico agrega entradas con "Otro" también
    //  sin conexión. Las columnas nuevas de `visitas` (categoria_ubicacion,
    //  ubicaciones_flotantes) no son índices, no requieren cambio de esquema.
    // ─────────────────────────────────────────────────────────────
    this.version(25).stores({
      catalogo_ubicaciones_flotantes: "id, nombre, sync_status",
    });

    // ─────────────────────────────────────────────────────────────
    //  v26 — cada área flotante de la visita lleva su descripción (#188):
    //  `ubicaciones_flotantes` pasa de `string[]` a `{ nombre, descripcion }[]`.
    //  Sin cambio de índices; solo convierte los datos locales viejos.
    // ─────────────────────────────────────────────────────────────
    this.version(26)
      .stores({})
      .upgrade((tx) => migrarUbicacionesFlotantesV26(tx.table("visitas")));

    // ─────────────────────────────────────────────────────────────
    //  v27 — PERIAPICAL, capa de datos (migración 058): 3 stores aditivos,
    //  una fila por visita / por equipo. Sin `.upgrade()`: no hay datos que
    //  convertir.
    // ─────────────────────────────────────────────────────────────
    this.version(27).stores({
      peri_colimacion: "id, &visita_id, sync_status",
      peri_procesamiento: "id, &visita_id, sync_status",
      peri_valores_base: "id, &equipo_id, sync_status",
    });
  }
}

export const db = new EyCDatabase();

// #275 PR 5: escrituras fuera de `updateAndSync` sobre filas con campos
// registrados vuelven a subida completa; al quedar synced se borra el registro.
instalarRegistroCampos(db);

/**
 * Predicado de borrado suave (#34). Invariante: TODA lectura que arma una
 * lista (maestras, visitas, solicitudes…) filtra las filas con `deleted_at`.
 * Dexie no filtra solo; se encadena `.filter(noBorrado)` antes de
 * `.toArray()` / `.count()`. Los consumidores `conv_*` ya lo hacían inline.
 */
export const noBorrado = (r: { deleted_at?: string | null }): boolean => r.deleted_at == null;

db.on("blocked", () => {
  if (typeof window !== "undefined") {
    window.location.reload();
  }
});

db.on("versionchange", () => {
  db.close();
  if (typeof window !== "undefined") {
    window.location.reload();
  }
});
