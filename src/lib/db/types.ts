// ============================================================
//  Tipos del dominio — Estudios y Controles
//  Mapeados desde el DBML actualizado
// ============================================================

/**
 * Estado de sincronización para registros offline.
 * - "pending": editado local, aún no subido.
 * - "synced": al día con el servidor.
 * - "failed": el push agotó los reintentos o tuvo un error permanente
 *   (terminal — solo se recupera con retryRecord / retryErrorRecords).
 * - "error": legacy. Nada lo setea hoy; se conserva en el union porque
 *   `getErrorRecords` lo tolera. Se quita junto con la consola de sync (Tier 7).
 *
 * ("conflict" se eliminó en Tier 2 — nunca se escribió; el conflicto ahora
 * deja la fila en "pending" para que el próximo push la reintente.)
 */
export type SyncStatus = "pending" | "synced" | "error" | "failed";

/** Campos comunes de sincronización */
export interface SyncFields {
  sync_status: SyncStatus;
  last_modified: string; // ISO timestamp
  /**
   * Solo local (#275): fila sembrada por defecto que nadie editó. Nunca se
   * envía al servidor (LOCAL_ONLY_FIELDS); `updateAndSync` la quita al editar.
   */
  semilla_local?: boolean;
  /**
   * Solo local (#275, PR 5): campos editados sin subir. Lista → el push manda
   * un `update` con solo esos campos; "*" o ausente → upsert de la fila entera.
   * Ver `src/lib/db/campos-pendientes.ts`.
   */
  campos_pendientes?: string[] | "*";
  /**
   * Borrado suave. Se setea con `deleteAndSync` y se propaga por sync.
   * INVARIANTE: toda lectura que arma una lista debe filtrar
   * `!deleted_at`. Hoy solo lo cumplen los consumidores `conv_*`
   * (grupo-a..e, PDF, evaluacion); las listas de tablas maestras NO
   * — ver docs/modules/01-db.md, hallazgo #14.
   */
  deleted_at?: string | null;
}

// ─── Retry con backoff exponencial ───

/**
 * Estado de reintento de un registro que falló al pushear a Supabase.
 * Clave compuesta `[table_name+record_id]` — una fila por registro con
 * push pendiente/fallido. Se borra al lograr un push exitoso.
 */
export interface SyncRetry {
  table_name: string;
  record_id: string;
  /** Número de intentos consumidos, 1..MAX_ATTEMPTS (ver sync-retry.ts) */
  attempts: number;
  /** ISO timestamp — no reintentar automáticamente antes de esta hora */
  next_attempt_at: string;
  /** "retrying" mientras queden intentos disponibles; "failed" cuando se agotan o el error es permanente */
  status: "retrying" | "failed";
  last_error: string;
  /** Código de error de Postgres/PostgREST, si está disponible */
  last_error_code?: string;
  updated_at: string;
}

// ─── Tipos de equipo ───
export const TIPOS_EQUIPO = [
  "CONVENCIONAL",
  "CT",
  "CT_DENTAL",
  "MAMOGRAFO",
  "PANORAMICO",
  "PERIAPICAL",
  "PERIAPICAL_PORTATIL", // legacy (#295): hoy es PERIAPICAL + tipo_instalacion 'portatil'
  "RX_PORTATIL",
  "ARCOENC",
  "FLUOROSCOPIOS",
  "DENSITOMETRO",
  "ANGIOGRAFO",
  "INDUSTRIAL",
  "VETERINARIO",
  "MULTIPROPOSITO",
  "LITOTRIPTOR",
  "VARIOS_RX",
] as const;
export type TipoEquipo = (typeof TIPOS_EQUIPO)[number];

export const TIPO_LABELS: Record<TipoEquipo, string> = {
  CONVENCIONAL: "Convencional",
  CT: "CT (Tomógrafo)",
  CT_DENTAL: "CT Dental",
  MAMOGRAFO: "Mamógrafo",
  PANORAMICO: "Panorámico",
  PERIAPICAL: "Periapical",
  PERIAPICAL_PORTATIL: "Periapical Portátil", // legacy (#295): PERIAPICAL + portátil
  RX_PORTATIL: "Rayos X Portátil",
  ARCOENC: "Arco en C",
  FLUOROSCOPIOS: "Fluoroscopio",
  DENSITOMETRO: "Densitómetro",
  ANGIOGRAFO: "Angiógrafo",
  INDUSTRIAL: "Industrial",
  VETERINARIO: "Veterinario",
  MULTIPROPOSITO: "Multipropósito",
  LITOTRIPTOR: "Litotriptor",
  VARIOS_RX: "Varios RX",
};

// ─── Tipo de instalación (#187) ───
// El rayos X portátil NO es un tipo de equipo aparte: es un CONVENCIONAL
// (mismo paquete, mismas 21 pruebas y cálculos) marcado como portátil. Solo
// cambian algunos textos del informe y algunos valores por defecto.
export const TIPOS_INSTALACION = ["fijo", "portatil"] as const;
export type TipoInstalacion = (typeof TIPOS_INSTALACION)[number];

export const TIPO_INSTALACION_LABELS: Record<TipoInstalacion, string> = {
  fijo: "Fijo",
  portatil: "Portátil",
};

/** `true` si el equipo está marcado como portátil (sin marca = fijo). */
export function esPortatil(
  equipo: { tipo_instalacion?: TipoInstalacion | null } | undefined
): boolean {
  return equipo?.tipo_instalacion === "portatil";
}

type EquipoConTipo = {
  tipo_equipo?: TipoEquipo | null;
  tipo_instalacion?: TipoInstalacion | null;
};

// ─── Periapical: un solo tipo con selector Fijo/Portátil (#295) ───
// `PERIAPICAL_PORTATIL` es un alias LEGACY: filas viejas y dispositivos que
// todavía no sincronizaron la migración 064. Se sigue entendiendo en todos
// lados, pero ya no se ofrece al crear/editar.

/** `true` para PERIAPICAL y el legacy PERIAPICAL_PORTATIL. */
export function esTipoPeriapical(tipo: string | null | undefined): boolean {
  return tipo === "PERIAPICAL" || tipo === "PERIAPICAL_PORTATIL";
}

/** Variante portátil del periapical: el legacy, o PERIAPICAL marcado portátil. */
export function esPeriapicalPortatil(equipo: EquipoConTipo | undefined): boolean {
  return (
    equipo?.tipo_equipo === "PERIAPICAL_PORTATIL" ||
    (equipo?.tipo_equipo === "PERIAPICAL" && esPortatil(equipo))
  );
}

/**
 * Tipo con el que se busca el paquete del equipo (`getPackage`): la variante
 * periapical portátil se resuelve por `tipo_instalacion` y comparte paquete con
 * el legacy. Hoy ambos paquetes son idénticos al fijo (supuesto 19).
 */
export function tipoDePaquete(equipo: EquipoConTipo | undefined): TipoEquipo | undefined {
  if (esPeriapicalPortatil(equipo)) return "PERIAPICAL_PORTATIL";
  return equipo?.tipo_equipo ?? undefined;
}

/** Tipos que capturan `tipo_instalacion` y `parametros_consola` en el formulario. */
export function capturaInstalacionYConsola(tipo: string | null | undefined): boolean {
  return tipo === "CONVENCIONAL" || tipo === "PERIAPICAL";
}

/** Tipo e instalación con el alias legacy resuelto (PERIAPICAL_PORTATIL → PERIAPICAL + portátil). */
export function normalizarTipoEquipo(equipo: EquipoConTipo | undefined): {
  tipo_equipo: TipoEquipo | undefined;
  tipo_instalacion: TipoInstalacion | undefined;
} {
  if (equipo?.tipo_equipo === "PERIAPICAL_PORTATIL") {
    return { tipo_equipo: "PERIAPICAL", tipo_instalacion: "portatil" };
  }
  return {
    tipo_equipo: equipo?.tipo_equipo ?? undefined,
    tipo_instalacion: equipo?.tipo_instalacion ?? undefined,
  };
}

/**
 * Tipo con el que se agrupa/filtra un equipo en listados: un CONVENCIONAL
 * portátil se muestra como `RX_PORTATIL` (junto a los legacy de ese tipo); el
 * periapical (fijo, portátil o legacy) es un solo grupo `PERIAPICAL` (#295).
 */
export function tipoEquipoVisible(equipo: EquipoConTipo | undefined): TipoEquipo | undefined {
  if (equipo?.tipo_equipo === "CONVENCIONAL" && esPortatil(equipo)) return "RX_PORTATIL";
  if (equipo?.tipo_equipo === "PERIAPICAL_PORTATIL") return "PERIAPICAL";
  return equipo?.tipo_equipo ?? undefined;
}

/**
 * Texto del tipo de equipo en UI e informe ("RAYOS X PORTÁTIL" para el
 * portátil convencional, "PERIAPICAL PORTÁTIL" para el periapical portátil).
 */
export function etiquetaTipoEquipo(equipo: EquipoConTipo | undefined): string | undefined {
  if (esPeriapicalPortatil(equipo)) return "PERIAPICAL PORTÁTIL";
  const tipo = tipoEquipoVisible(equipo);
  if (tipo === "RX_PORTATIL") return "RAYOS X PORTÁTIL";
  return tipo?.replace(/_/g, " ");
}

// ─── Parámetros nominales que muestra la consola (#189) ───
// Qué magnitudes deja seleccionar/visualizar la consola del CONVENCIONAL. Por
// ahora solo se capturan; el informe/evaluación las usará en un paso posterior.
export const PARAMETROS_CONSOLA = ["kv", "ma", "tiempo", "mas"] as const;
export type ParametroConsola = (typeof PARAMETROS_CONSOLA)[number];

export const PARAMETRO_CONSOLA_LABELS: Record<ParametroConsola, string> = {
  kv: "kV",
  ma: "mA",
  tiempo: "Tiempo",
  mas: "mAs",
};

// ─── Categoría de ubicación del portátil (#188) ───
// Un informe del portátil es UNA sala fija (con barreras, como el fijo) o un
// grupo de áreas flotantes (control solo administrativo) elegidas de un
// catálogo. Nunca se mezclan. Solo aplica al CONVENCIONAL portátil.
export const CATEGORIAS_UBICACION = ["fija", "flotante"] as const;
export type CategoriaUbicacion = (typeof CATEGORIAS_UBICACION)[number];

export const CATEGORIA_UBICACION_LABELS: Record<CategoriaUbicacion, string> = {
  fija: "Fija",
  flotante: "Flotante",
};

// ─── Sistema de adquisición de imágenes ───
// Opciones cerradas del informe FT-LEC-6c. Compartidas entre el diálogo de
// creación de equipo y el módulo de Información General para que la captura
// use siempre el mismo vocabulario que espera el PDF.
export const SISTEMAS_ADQUISICION = [
  { label: "Digital", value: "Digital" },
  { label: "Digitalizado", value: "Digitalizado" },
  { label: "Análogo: Revelado manual", value: "Análogo: Revelado manual" },
  { label: "Análogo: Revelado automático", value: "Análogo: Revelado automático" },
  { label: "Monitor análogo", value: "Monitor análogo" },
  { label: "No Aplica", value: "No Aplica" },
] as const;

// ─── Núcleo ───

export interface Cliente extends Partial<SyncFields> {
  id?: string;
  nombre_cliente: string;
  nombre_prestador?: string;
  nit: string;
  digito_verificacion?: string;
  naturaleza?: "privado" | "publico" | "mixto";
  direccion?: string;
  telefono?: string;
  email?: string;
  nombre_representante_legal?: string;
  creado_en?: string;
}

export interface Contacto extends Partial<SyncFields> {
  id?: string;
  cliente_id: string;
  nombre: string;
  cargo?:
    | "medico_responsable"
    | "tecnologo"
    | "opr"
    | "representante"
    | "responsable_visita"
    | "ingeniero_biomedico"
    | "otro";
  cedula?: string;
  telefono?: string;
  email?: string;
  para_programar: boolean;
  creado_en?: string;
}

export interface Sede extends Partial<SyncFields> {
  id?: string;
  cliente_id: string;
  nombre_sede: string;
  direccion_sede?: string;
  /** Nombre denormalizado del municipio (informes/listados) */
  ciudad?: string;
  /** Nombre denormalizado del departamento (informes/listados) */
  departamento?: string;
  email?: string;
  telefono?: string;
  /** DANE numeric code — stays as number */
  departamento_id?: number;
  /** DANE numeric code — stays as number */
  municipio_id?: number;
  creado_en?: string;
}

/** Catálogo DIVIPOLA — id = código DANE numérico */
export interface Departamento {
  id: number;
  codigo_dane: string;
  nombre: string;
}

/** Catálogo DIVIPOLA — id = código DANE numérico (incluye depto) */
export interface Municipio {
  id: number;
  departamento_id: number;
  codigo_dane: string;
  nombre: string;
}

export interface UbicacionRx extends Partial<SyncFields> {
  id?: string;
  sede_id: string;
  nombre_servicio: string;
  licencia?: string;
  fecha_expiracion_licencia?: string;
  sin_fecha_expiracion_licencia?: boolean;
  codigo_habilitacion?: string;
  horas_x_dia?: number;
  // Sala y blindaje (precarga del informe 2.2)
  /** Ubicación física del equipo: "primer piso de las instalaciones..." */
  ubicacion_fisica?: string;
  ancho_m?: number;
  largo_m?: number;
  alto_m?: number;
  /** Área en m² — calculada al guardar (ancho × largo) */
  area_m2?: number;
  zona_a_desc?: string;
  zona_b_desc?: string;
  zona_c_desc?: string;
  zona_d_desc?: string;
  /** Barrera estructural del piso (material, plomo equivalente, colindancia inferior) */
  piso_desc?: string;
  /** Barrera estructural del techo (material, plomo equivalente, colindancia superior) */
  techo_desc?: string;
  creado_en?: string;
}

export interface Equipo extends Partial<SyncFields> {
  id?: string;
  ubicacion_id: string;
  tipo_equipo?: TipoEquipo;
  planilla_espacial: boolean;
  sistema_adquisicion?: string;
  distancia_foco_paciente?: number;
  bucky?: "Si" | "No" | "No_aplica";
  /**
   * Fijo o portátil (#187). Se captura en el CONVENCIONAL y el PERIAPICAL (#295); en la base es
   * NOT NULL DEFAULT 'fijo', así que `undefined` en Dexie equivale a fijo.
   */
  tipo_instalacion?: TipoInstalacion;
  /**
   * Parámetros nominales que muestra la consola (#189). CONVENCIONAL y PERIAPICAL (#295).
   * `null`/`undefined` = sin definir (equipos existentes); nunca `[]` guardado.
   */
  parametros_consola?: ParametroConsola[] | null;
  // Identificación y características del equipo. La plantilla oficial las
  // rotula "del generador" (gen_*): en esta app hay UN solo aparato físico.
  gen_marca?: string;
  gen_modelo?: string;
  gen_numero_serie?: string;
  gen_fecha_fabricacion?: string;
  gen_fase?: "monofasico" | "trifasico" | "alta_frecuencia";
  gen_energia_fotones_mev?: string;
  // Filtracion
  filtracion_inherente_mmal?: number;
  filtracion_anadida_mmal?: number;
  /**
   * Qué indicadores reporta el sistema de adquisición en la prueba 2.9/2.10
   * (DDI/EI) — no todos los CR/DR reportan D.I. o TEI. `undefined` = sí
   * reporta (comportamiento histórico, columna siempre visible). Solo se
   * descubre en campo durante la visita, por eso es editable desde ahí.
   */
  reporta_di?: boolean;
  reporta_tei?: boolean;
  creado_en?: string;
}

export interface EquipoMovimiento extends Partial<SyncFields> {
  id?: string;
  equipo_id: string;
  ubicacion_anterior_id?: string;
  ubicacion_nueva_id: string;
  fecha_movimiento: string;
  motivo?: string;
  registrado_por_id?: string;
  creado_en?: string;
}

export interface Tubo extends Partial<SyncFields> {
  id?: string;
  equipo_id: string;
  marca?: string;
  modelo?: string;
  numero_serie?: string;
  tipo?: string;
  mas_max?: number;
  kv_max?: number;
  ma_max?: number;
  tiempo_s?: number;
  foco_fino_mm?: number;
  foco_grueso_mm?: number;
  creado_en?: string;
}

export interface Colimador extends Partial<SyncFields> {
  id?: string;
  equipo_id: string;
  marca?: string;
  modelo?: string;
  numero_serie?: string;
  creado_en?: string;
}

export interface Gantry extends Partial<SyncFields> {
  id?: string;
  equipo_id: string;
  marca?: string;
  modelo?: string;
  numero_serie?: string;
  tipo_detector?: string;
  creado_en?: string;
}

/**
 * "Otras identificaciones" del equipo (#61): una foto rotulada — placa del
 * fabricante, número de inventario de la institución, etiqueta de calibración,
 * etc. `blob_local` es la imagen local; se sube al bucket y su path queda en
 * `url_storage` (mismo pipeline que las evidencias, #67).
 */
/** Dónde vive la identificación: la placa de una subtabla del equipo, o una "otra" suelta. */
export type SubtablaIdentificacion = "generador" | "tubo" | "colimador" | "otra";

export interface EquipoIdentificacion extends Partial<SyncFields> {
  id?: string;
  equipo_id: string;
  /** "generador" / "tubo" / "colimador" = foto de referencia de esa sección.
   *  "otra" = entrada libre de la lista "Otras identificaciones". Default: "otra". */
  subtabla?: SubtablaIdentificacion;
  /** Para subtabla="tubo": id del tubo al que pertenece la foto (hay N tubos). */
  ref_id?: string;
  nombre?: string;
  orden?: number;
  blob_local?: Blob | null;
  url_storage?: string | null;
  creado_en?: string;
}

export interface SalaDimensiones {
  id?: string;
  ubicacion_id: string;
  ancho_m?: number;
  largo_m?: number;
  alto_m?: number;
  area_m2?: number;
  zona_a_desc?: string;
  zona_b_desc?: string;
  zona_c_desc?: string;
  zona_d_desc?: string;
  plano_url?: string;
  creado_en?: string;
}

export interface ParteEquipo {
  id?: string;
  equipo_id: string;
  parte_nombre: string;
  estado?: "bueno" | "regular" | "malo" | "no_aplica";
  observacion?: string;
  creado_en?: string;
}

export interface ValoresReferencia {
  id?: string;
  equipo_id: string;
  // Kerma / PKL / PKA
  kerma_aire_incidente?: number;
  pkl_panoramico?: number;
  pkl_ct_dental?: number;
  pka_ref?: number;
  // DDI / EI
  ddi_ref?: number;
  ei_ref?: number;
  // MTF
  mtf50_h_ref?: number;
  mtf50_v_ref?: number;
  mtf20_h_ref?: number;
  mtf20_v_ref?: number;
  // CAE
  cae_sensibilidad_ref?: number;
  cae_comp_60kvp?: number;
  cae_comp_70kvp?: number;
  cae_comp_80kvp?: number;
  cae_comp_1mm_cu?: number;
  cae_comp_2mm_cu?: number;
  cae_comp_3mm_cu?: number;
  // Rendimiento
  rendimiento_ref?: number;
  rendimiento_repetibilidad?: number;
  rendimiento_linealidad?: number;
  // Dosis al receptor
  dosis_receptor_extremidad?: number;
  dosis_receptor_torax?: number;
  dosis_receptor_columna?: number;
  dosis_receptor_abdomen?: number;
  // Bajo contraste
  bajo_contraste_ref?: number;
  valor_base_patron?: string;
  // CHR
  chr_min_mmal?: number;
  creado_en?: string;
}

// ─── Usuarios y roles ───

export type RolUsuario = "coordinador" | "programador" | "tecnico" | "comercial";

export const ROLES_DISPONIBLES: RolUsuario[] = [
  "coordinador",
  "programador",
  "tecnico",
  "comercial",
];

export const ROL_LABELS: Record<RolUsuario, string> = {
  coordinador: "Coordinador",
  programador: "Programador",
  tecnico: "Técnico",
  comercial: "Comercial",
};

export const MODULOS_APP = [
  "dashboard",
  "clientes",
  "solicitudes",
  "visitas",
  "revision",
  "equipos",
  "informes",
  "sync",
  "configuracion",
  "plantillas",
] as const;
export type ModuloApp = (typeof MODULOS_APP)[number];

export const MODULO_LABELS: Record<ModuloApp, string> = {
  dashboard: "Dashboard",
  clientes: "Clientes",
  solicitudes: "Solicitudes",
  visitas: "Visitas",
  revision: "Revisión",
  equipos: "Equipos",
  informes: "Informes",
  sync: "Sincronización",
  configuracion: "Configuración",
  plantillas: "Plantillas de informe",
};

export interface Usuario {
  id?: string;
  nombre: string;
  cedula: string;
  cargo: RolUsuario;
  email?: string;
  telefono?: string;
  activo: boolean;
  auth_uid?: string;
  creado_en?: string;
  /** Path en el bucket `evidencias` (no URL) — igual convención que las fotos. */
  firma_url?: string | null;
  /** Título/cargo libre mostrado bajo la firma (distinto de `cargo`, que controla permisos). */
  titulo_firma?: string | null;
}

// ─── Configuración global del informe ───

/** Id de la única fila de `configuracion_informe`. */
export const CONFIGURACION_INFORME_ID = "global";

/**
 * Configuración global del informe (#194/#195): datos del Director Técnico
 * que firma el bloque "Responsable Sievert S.A.S." de TODOS los informes. No
 * es un usuario de la app: lo edita el coordinador en Configuración. Tabla
 * maestra de una sola fila; se escribe solo vía /api/configuracion-informe.
 */
export interface ConfiguracionInforme {
  id: string;
  director_nombre?: string | null;
  /** Título bajo la firma; vacío → "Director Técnico". */
  director_titulo?: string | null;
  /** Cédula; se imprime como "C.C. …" bajo el nombre. */
  director_cedula?: string | null;
  /** Licencia profesional; se imprime tal cual bajo el cargo. */
  director_licencia?: string | null;
  /** Path en el bucket `evidencias` (misma convención que `usuarios.firma_url`). */
  director_firma_url?: string | null;
  actualizado_por?: string | null;
  creado_en?: string;
  last_modified?: string;
}

// ─── Acciones de permiso por módulo ───

export type AccionPermiso = "ver" | "crear" | "editar" | "eliminar";

export const ACCIONES_PERMISO: AccionPermiso[] = ["ver", "crear", "editar", "eliminar"];

export const ACCION_LABELS: Record<AccionPermiso, string> = {
  ver: "Ver",
  crear: "Crear",
  editar: "Editar",
  eliminar: "Eliminar",
};

export interface AccionesPermiso {
  ver: boolean;
  crear: boolean;
  editar: boolean;
  eliminar: boolean;
}

export interface RolPermiso {
  id?: string;
  rol: RolUsuario;
  modulo: ModuloApp;
  /** Permiso de ver el módulo (nombre legacy, equivale a la acción "ver") */
  activo: boolean;
  /** null/undefined = usar el default del rol (permisoDefault) */
  crear?: boolean | null;
  editar?: boolean | null;
  eliminar?: boolean | null;
  modificado_en?: string;
}

const ACCESO_TOTAL: AccionesPermiso = { ver: true, crear: true, editar: true, eliminar: true };
const SOLO_VER: AccionesPermiso = { ver: true, crear: false, editar: false, eliminar: false };
const SIN_ACCESO: AccionesPermiso = { ver: false, crear: false, editar: false, eliminar: false };
const GESTIONAR: AccionesPermiso = { ver: true, crear: true, editar: true, eliminar: false };
const EJECUTAR: AccionesPermiso = { ver: true, crear: false, editar: true, eliminar: false };

/**
 * Matriz de permisos por defecto. Se usa para sembrar `rol_permisos`
 * y como fallback cuando un registro no tiene definida una acción
 * (datos anteriores a la migración de permisos granulares).
 */
const PERMISOS_DEFAULT_MATRIZ: Record<RolUsuario, Partial<Record<ModuloApp, AccionesPermiso>>> = {
  coordinador: {
    dashboard: ACCESO_TOTAL,
    clientes: ACCESO_TOTAL,
    solicitudes: ACCESO_TOTAL,
    visitas: ACCESO_TOTAL,
    revision: ACCESO_TOTAL,
    equipos: ACCESO_TOTAL,
    informes: ACCESO_TOTAL,
    sync: ACCESO_TOTAL,
    configuracion: ACCESO_TOTAL,
    // #196: editor de plantillas de informe — exclusivo del coordinador.
    plantillas: ACCESO_TOTAL,
  },
  programador: {
    dashboard: SOLO_VER,
    clientes: SOLO_VER,
    solicitudes: GESTIONAR,
    visitas: GESTIONAR,
    revision: SOLO_VER,
    equipos: SOLO_VER,
    informes: SOLO_VER,
    sync: SOLO_VER,
  },
  tecnico: {
    dashboard: SOLO_VER,
    visitas: EJECUTAR,
    revision: SOLO_VER,
    equipos: EJECUTAR,
    informes: SOLO_VER,
    sync: SOLO_VER,
  },
  comercial: {
    dashboard: SOLO_VER,
    clientes: GESTIONAR,
    solicitudes: GESTIONAR,
  },
};

/** Permisos por defecto de un rol sobre un módulo */
export function permisoDefault(rol: RolUsuario, modulo: ModuloApp): AccionesPermiso {
  return PERMISOS_DEFAULT_MATRIZ[rol][modulo] ?? SIN_ACCESO;
}

/**
 * Estado efectivo de las 4 acciones de un registro de permiso:
 * el valor guardado, o el default del rol cuando la acción no está
 * definida (null/undefined, datos previos a permisos granulares).
 * Nota: no aplica la regla "sin ver no hay acciones" — eso lo hace
 * `resolverPermiso`; aquí se exponen los valores crudos para que la
 * UI de configuración pueda editarlos sin perder overrides.
 *
 * ⚠️ ASIMETRÍA: `ver` se lee como `permiso?.activo ?? false` — NO cae
 * al default de la matriz. `crear/editar/eliminar` SÍ caen al default
 * si son null/undefined. Consecuencia: `resolverPermiso(undefined, …)`
 * siempre da `false` (sin fila `rol_permisos`, el módulo es invisible).
 * En producción funciona porque `seedRolPermisos()` crea una fila por (rol × módulo).
 */
export function accionesEfectivas(
  permiso: RolPermiso | undefined,
  rol: RolUsuario,
  modulo: ModuloApp
): AccionesPermiso {
  const defaults = permisoDefault(rol, modulo);
  return {
    ver: permiso?.activo ?? false,
    crear: permiso?.crear ?? defaults.crear,
    editar: permiso?.editar ?? defaults.editar,
    eliminar: permiso?.eliminar ?? defaults.eliminar,
  };
}

/**
 * Resuelve si un rol puede realizar una acción sobre un módulo.
 * Sin permiso de ver el módulo, ninguna acción está permitida.
 */
export function resolverPermiso(
  permiso: RolPermiso | undefined,
  rol: RolUsuario,
  modulo: ModuloApp,
  accion: AccionPermiso = "ver"
): boolean {
  const efectivas = accionesEfectivas(permiso, rol, modulo);
  if (!efectivas.ver) return false;
  return efectivas[accion];
}

// ─── Comercial ───

export interface Cotizacion {
  id?: string;
  cliente_id: string;
  valor_total?: number;
  forma_pago?: string;
  fecha_cotizacion?: string;
  fecha_aceptacion?: string;
  estado?: "borrador" | "enviada" | "aceptada" | "rechazada";
  creado_en?: string;
}

export interface Solicitud extends Partial<SyncFields> {
  id?: string;
  /**
   * Consecutivo legible `SOL-{año}-{NNN}` para identificar la solicitud a
   * simple vista. El `id` (uuid) sigue siendo la clave real. Se asigna al
   * crear (mismo criterio que `numero_informe`); no es garantía de unicidad
   * global offline — es una etiqueta.
   */
  numero_solicitud?: string;
  cotizacion_id?: string;
  cliente_id: string;
  contacto_programar_id?: string;
  ubicacion_id?: string;
  tecnico_asignado_id?: string;
  suitecrm_id?: string;
  tipo_servicio?: string;
  pipeline_estado?:
    | "solicitudes"
    | "programacion"
    | "ejecucion"
    | "notificado"
    | "enviado"
    | "cancelada";
  forma_pago?: string;
  pago_recibido: boolean;
  fecha_solicitud?: string;
  fecha_estimada_visita?: string;
  fecha_real_visita?: string;
  fecha_entrega?: string;
  /** Cancelación (#64): motivo, quién y cuándo. Solo si `pipeline_estado === "cancelada"`. */
  cancelada_motivo?: string;
  cancelada_por_id?: string;
  cancelada_en?: string;
  creado_en?: string;
}

// ─── Ejecución de visita ───

export type EstadoVisita = "asignada" | "en_progreso" | "en_revision" | "aprobada" | "enviada";

export interface VisitaEjecucion extends SyncFields {
  id?: string;
  solicitud_id: string;
  equipo_id?: string;
  /** Instantánea: ubicación del equipo AL MOMENTO de la visita */
  ubicacion_id?: string;
  tecnico_id?: string;
  estado_visita: EstadoVisita;
  ingeniero_revisor_id?: string;
  // Condiciones de operación
  dias_laborados_semana?: number;
  pacientes_por_semana?: number;
  radiografias_por_semana?: number;
  kv_maximo_usado?: number;
  mas_maximo_usado?: number;
  max_disparos_paciente?: number;
  porcentaje_rechazo?: number;
  // Condiciones ambientales
  temperatura_c?: number;
  presion_hpa?: number;
  observaciones?: string;
  /** Observaciones del ingeniero al devolver la visita */
  observaciones_revision?: string;
  /** Timestamp de la última devolución */
  devuelto_en?: string;
  fecha_visita?: string;
  /** Reprogramación (#64): última vez que se cambió fecha/técnico de una visita `asignada`. */
  reprogramada_en?: string;
  reprogramada_por_id?: string;
  reprogramacion_motivo?: string;
  /**
   * #188 — solo CONVENCIONAL portátil: sala fija (usa `ubicacion_id`, como el
   * fijo) o áreas flotantes. `null`/ausente = sin definir (falta en el
   * pre-informe del portátil).
   */
  categoria_ubicacion?: CategoriaUbicacion | null;
  /**
   * #188 — áreas flotantes elegidas del catálogo (el nombre es instantánea:
   * si el catálogo se renombra después, el informe conserva el nombre con el
   * que se evaluó) con la descripción de la ubicación, propia de esta visita.
   * Solo con `categoria_ubicacion = "flotante"`. Filas viejas pueden traer
   * `string[]` (solo nombres): leer siempre con `normalizarAreasFlotantes`.
   */
  ubicaciones_flotantes?: AreaFlotante[] | null;
  /**
   * #263 — contacto del cliente que ocupa cada cargo de Información General
   * EN ESTA visita (FK a `contactos`, migración 061). `null` = vacío;
   * ausente = fila local anterior a la 061 (se resuelve con la regla vieja,
   * ver `src/lib/contactos/contactos-visita.ts`). No son índices de Dexie.
   */
  contacto_medico_responsable_id?: string | null;
  contacto_tecnologo_id?: string | null;
  contacto_opr_id?: string | null;
  contacto_responsable_visita_id?: string | null;
  creado_en?: string;
}

/**
 * Área flotante evaluada en una visita (#188): nombre del catálogo y la
 * descripción que detalla la ubicación (obligatoria para completar el módulo).
 */
export interface AreaFlotante {
  nombre: string;
  descripcion: string;
}

/**
 * Catálogo compartido de ubicaciones flotantes del portátil (#188). El
 * técnico agrega entradas con "Otro" (también sin conexión); renombrar o
 * desactivar es del coordinador.
 */
export interface UbicacionFlotanteCatalogo extends SyncFields {
  id: string;
  nombre: string;
  activo: boolean;
  creado_por?: string | null;
  creado_en?: string;
}

// ─── Schemas de pruebas agrupadas ───

/** Definición de una columna en la tabla de mediciones de un grupo */
export interface ColumnaDef {
  key: string;
  label: string;
  type: "number" | "text" | "select";
  unit?: string;
  opciones?: string[];
  required?: boolean;
  placeholder?: string;
  decimal_places?: number;
}

/** Schema de la tabla de mediciones crudas de un grupo */
export interface MedicionSchema {
  columnas: ColumnaDef[];
}

/** Espacio para imagen embebida dentro de un grupo o prueba */
export interface SlotImagen {
  key: string;
  label: string;
  obligatorio: boolean;
  max_imagenes: number;
}

/** Fórmula auto-calculada para una prueba */
export interface FormulaDefinicion {
  campo_resultado: string;
  label: string;
  unit?: string;
  /** Expresión JS evaluable. Variables: row, rows, stats, equipo, valores_ref */
  expresion: string;
  dependencias: string[];
}

/** Criterio de aceptación con límite numérico */
export interface CriterioAceptacion {
  campo: string;
  operador: "lt" | "lte" | "gt" | "gte" | "between" | "eq";
  valor: number | [number, number];
  unidad?: string;
  descripcion: string;
  referencia_normativa: string;
}

/** Textos TECDOC para el informe PDF */
export interface TextosPrueba {
  objetivo: string;
  instrumentacion: string;
  metodologia: string;
  criterio: string;
}

/** Imagen almacenada como Blob dentro de un grupo o prueba */
export interface ImagenEmbebida {
  slot_key: string;
  blob_local?: Blob;
  url_storage?: string;
  descripcion?: string;
  fecha_captura?: string;
}

/** Evaluación individual de un criterio */
export interface EvaluacionCriterio {
  campo: string;
  valor_obtenido: number;
  criterio_descripcion: string;
  cumple: boolean;
}

// ─── Grupos de pruebas ───

/** Un grupo agrupa pruebas que comparten una sesión de medición */
export interface GrupoPrueba {
  id?: string;
  codigo: string;
  nombre: string;
  tipo_equipo: TipoEquipo;
  orden: number;
  schema_mediciones: MedicionSchema;
  slots_imagen: SlotImagen[];
  activo: boolean;
  creado_en?: string;
}

/** Resultado de captura de un grupo (datos crudos + imágenes) */
export interface GrupoResultado extends SyncFields {
  id?: string;
  visita_id: string;
  grupo_id: string;
  equipo_id: string;
  /** Filas de mediciones crudas capturadas en campo */
  mediciones_json: Record<string, unknown>[];
  /** Imágenes embebidas del grupo */
  imagenes: ImagenEmbebida[];
  completado: boolean;
  fecha_ejecucion?: string;
  creado_en?: string;
}

// ─── Pruebas ───

export interface PruebaDefinicion {
  id?: string;
  codigo: string;
  /** Número TECDOC: "2.4", "2.5", etc. */
  numero_tecdoc?: string;
  nombre: string;
  descripcion?: string;
  /** FK a GrupoPrueba — si existe, la prueba pertenece a un grupo */
  grupo_id?: string;
  tipos_equipo_aplicables: TipoEquipo[];
  /** Orden dentro del grupo */
  orden_en_grupo?: number;
  /** Orden legacy para pruebas sin grupo */
  orden_sugerido?: number;
  /** Fórmulas auto-calculadas desde los datos del grupo */
  formulas?: FormulaDefinicion[];
  /** Criterios de aceptación con límites numéricos */
  criterios_aceptacion?: CriterioAceptacion[];
  /** Textos TECDOC para el informe */
  textos_informe?: TextosPrueba;
  /** Espacios para imágenes específicas de esta prueba */
  slots_imagen?: SlotImagen[];
  plantilla_informe?: string;
  activa: boolean;
  creado_en?: string;
}

export interface PruebaResultado extends SyncFields {
  id?: string;
  visita_id: string;
  prueba_definicion_id: string;
  equipo_id: string;
  /** FK a GrupoResultado — si la prueba pertenece a un grupo */
  grupo_resultado_id?: string;
  concepto?: "FAVORABLE" | "NO_FAVORABLE" | "NO_APLICA";
  acciones_correctivas?: string;
  /** JSONB flexible — cada prueba define su propio schema */
  datos_json?: Record<string, unknown>;
  /** Resultados auto-calculados por las fórmulas */
  resultados_calculados?: Record<string, unknown>;
  /** Evaluación detallada de cada criterio */
  evaluacion_criterios?: EvaluacionCriterio[];
  /** Imágenes embebidas específicas de esta prueba */
  imagenes?: ImagenEmbebida[];
  completado: boolean;
  fecha_ejecucion?: string;
  creado_en?: string;
}

export interface MedicionRadiometrica extends SyncFields {
  id?: string;
  visita_id: string;
  punto_numero: number;
  ubicacion_descripcion: string;
  /** Lectura cruda en μSv/h (entrada del físico) */
  tasa_dosis_usv_h?: number;
  /** Lectura convertida a mSv/h (= usv_h / 1000) */
  tasa_dosis_msv_h?: number;
  /** @deprecated usar factor_ocupacion_t */
  factor_ocupacion?: string;
  /** Factor de ocupación T (numérico) */
  factor_ocupacion_t?: number;
  tipo_area?: "controlada" | "supervisada";
  dosis_anual_msv?: number;
  concepto?: "Conforme" | "No_conforme";
  observacion?: string;
  creado_en?: string;
}

export interface EvidenciaFotografica extends SyncFields {
  id?: string;
  visita_id: string;
  prueba_resultado_id?: string;
  tipo?: string;
  descripcion?: string;
  /** Blob almacenado localmente en IndexedDB */
  blob_local?: Blob;
  url_storage?: string;
  fecha_captura?: string;
  creado_en?: string;
}

export interface ElementoProteccion {
  id?: string;
  visita_id: string;
  descripcion: string;
  cantidad?: number;
  concepto?: "Conforme" | "No_conforme";
  observacion?: string;
  creado_en?: string;
}

// ─── Auditoría de cambios ───

export interface ChangeLog {
  id?: string;
  tabla: string;
  registro_id: string;
  campo: string;
  valor_anterior?: string;
  valor_nuevo?: string;
  modificado_por_id: string;
  fecha: string;
}

// ─── Metadatos de sincronización ───

export interface SyncMeta {
  table_name: string;
  last_pulled_at: string;
  /** Último error de pull de esta tabla, si el ciclo automático viene
   * fallando. Se limpia cuando un pull vuelve a tener éxito. (#19) */
  last_pull_error?: string | null;
  last_pull_error_at?: string | null;
  /** Filas remotas omitidas por duplicar una clave lógica única local (#275). */
  duplicados_omitidos?: number;
  duplicados_ids?: string[];
  duplicados_at?: string;
}

// ─── Informes con versionamiento ───

export type EstadoInforme =
  | "borrador"
  | "pre_informe"
  | "en_revision"
  | "correccion_fisica"
  | "correccion_cliente"
  | "aprobado"
  | "vigente"
  | "vencido";

export interface Informe extends Partial<SyncFields> {
  id?: string;
  visita_id: string;
  equipo_id: string;
  /** Ubicación al momento del estudio — define el contexto equipo+lugar */
  ubicacion_id: string;
  numero_informe: string;
  plantilla?: string;
  titulo?: string;
  version_actual: number;
  concepto_general?: "FAVORABLE" | "NO_FAVORABLE" | "CONDICIONADO";
  /** Token UUID único para validación vía QR */
  qr_token: string;
  qr_url?: string;
  fecha_emision: string;
  /** fecha_emision + 2 años (Res. 1811) */
  fecha_vencimiento: string;
  estado: EstadoInforme;
  creado_en?: string;
}

export interface InformeVersion extends Partial<SyncFields> {
  id?: string;
  informe_id: string;
  numero_version: number;
  motivo_cambio?: "emision_inicial" | "correccion_fisico" | "correccion_cliente" | "actualizacion";
  descripcion_cambio?: string;
  generado_por_id?: string;
  revisado_por_id?: string;
  pdf_url?: string;
  /** SHA-256 (hex) del PDF oficial almacenado — fingerprint anti-manipulación */
  pdf_hash?: string;
  /**
   * #196: plantilla de informe publicada (plantillas_informe.id) con la que se
   * generó el PDF oficial; null = textos del sistema (v0). Solo trazabilidad:
   * la versión de la plantilla no se imprime en el informe.
   */
  plantilla_version_id?: string | null;
  fecha_generacion: string;
  fecha_revision?: string;
  fecha_aprobacion?: string;
  estado?: "borrador" | "en_revision" | "aprobado" | "reemplazado";
  creado_en?: string;
}
