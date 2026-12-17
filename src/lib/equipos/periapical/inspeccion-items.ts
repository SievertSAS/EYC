// ============================================================
//  Textos del checklist de inspección visual (prueba 3.A.2)
//  Fuente: plantilla CE_NIT, Tablas 3-5 (B359-B399) y hoja '3.A.1,2'.
//  conv_inspeccion_items guarda solo item_numero — el texto sale de estos
//  arreglos (índice = item_numero - 1): NO reordenar ni insertar a la mitad.
// ============================================================

/** Tabla 3. Inspección del equipo (6 ítems). */
export const ITEMS_INSPECCION_EQUIPO_PERI = [
  "Verificación visual de la conexión entre el tubo y el cilindro localizador, comprobando ajuste firme y ausencia de desplazamientos.",
  "Evaluación de la estabilidad del tubo y del cilindro localizador en posición clínica simulada, verificando que se mantenga fijo sin descender o desplazarse al probar diferentes posiciones.",
  "Inspección visual para detectar posibles fugas de aceite en el cabezal del tubo.",
  "Revisión del estado físico de los cables de alimentación y control, verificando ausencia de desgaste, fisuras, torceduras o deterioro del revestimiento.",
  "Verificación de que el interruptor de exposición esté correctamente ensamblado y que el cable tenga longitud suficiente para permitir al operador ubicarse fuera del campo de radiación dispersa.",
  "Medición de la longitud del cable del interruptor de exposición para verificar que cumpla con la distancia mínima recomendada para protección del operador.",
];

/** Tabla 4. Condiciones de operación del equipo (12 ítems). */
export const ITEMS_CONDICIONES_OPERACION_PERI = [
  "Indicadores de parámetros técnicos visibles y con funcionamiento adecuado.",
  "Existe señal luminosa y/o sonora en el panel durante el disparo.",
  "Instalación eléctrica en buen estado (luces indicadoras, cables, conectores).",
  "Existe indicación visible del tubo seleccionado (equipos con más de un tubo).",
  "Demarcación de áreas visible.",
  "Señales de protección al paciente con indicaciones de protección radiológica.",
  "Disparador fuera de la sala.",
  "Las puertas son plomadas.",
  "Las puertas permiten cierre total.",
  "Señales de advertencia externas durante la realización de un examen.",
  "La información de parámetros técnicos del equipo está completa (mA, T, kV, rectificación y punto focal).",
  "Número de equipos en funcionamiento en la sala.",
];

/**
 * Tabla 5. Vocabulario de elementos de protección radiológica. La plantilla deja
 * la descripción en blanco (se diligencia por visita), así que se reutiliza el
 * vocabulario estandarizado del módulo de levantamiento de la app.
 */
export const CATALOGO_ELEMENTOS_PROTECCION_PERI = [
  "Biombo plomado / mampara móvil",
  "Chaleco plomado",
  "Delantal con cuello incluido",
  "Delantal plomado",
  "Falda plomada",
  "Gafas plomadas",
  "Guantes plomados",
  "Porta-sueros plomado",
  "Protector de tiroides",
  "Protector gonadal",
  "Otro",
];
