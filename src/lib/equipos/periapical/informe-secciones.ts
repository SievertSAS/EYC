// ============================================================
//  Catálogo de secciones del informe PERIAPICAL (FT-LEC-6a, TECDOC-1958 cap. 3.A)
//  Nueve pruebas con los textos "v0": se toman de la hoja CE_NIT de la
//  plantilla y se adaptan al Manual de redacción (pasado, sin diagnosticar la
//  causa, criterio numérico). Los textos que la plantilla no trae
//  (`metodologiaNoAplica`, `comoSeEvalua`, acciones donde CE_NIT da #DIV/0!)
//  están escritos aquí con el mismo registro. Los evaluadores no contienen
//  texto: todo vive en este catálogo (y en la plantilla versionada).
//  Umbrales: `periapical-catalogo/supuestos.md` (1-22), ver `config-pruebas.ts`.
// ============================================================

import type { SeccionInfoCatalogo } from "../catalogo-types";

/** Subsecciones de cada prueba, en el orden del Manual de redacción (sección 2). */
export const SUBSECCIONES_PRUEBA = [
  "Objetivo",
  "Instrumentación",
  "Metodología",
  "Resultados",
  "Análisis",
  "Criterio de aceptación",
  "Evidencia gráfica",
  "Concepto",
  "Acciones correctivas",
] as const;

const SIN_ACCIONES = "No se requieren acciones correctivas.";
const SEGUIMIENTO =
  "No se requieren acciones correctivas. Se recomienda continuar con el seguimiento periódico del desempeño del sistema.";
const MANTENIMIENTO =
  "Se recomienda contactar al servicio de mantenimiento para la verificación del sistema y repetir la prueba para comprobar el cumplimiento del criterio de aceptación.";

export const CATALOGO_SECCIONES_PERI: SeccionInfoCatalogo[] = [
  {
    codigo: "3.A.1",
    nombre:
      "Evaluación de las Condiciones Ambientales o Estudio Ambiental o Levantamiento Radiométrico",
    grupo: "A",
    orden: 1,
    objetivo:
      "Verificar que las condiciones de protección radiológica en el área donde se encuentra instalado el equipo de radiología intraoral cumplen con los criterios establecidos para garantizar la protección del personal ocupacionalmente expuesto, pacientes y público.",
    instrumentacion:
      "Sistema dosimétrico calibrado para mediciones en protección radiológica (cámara de ionización o detector de estado sólido), láminas de PMMA o material equivalente simulador de paciente y cinta métrica.",
    metodologia:
      "Se realizó el levantamiento radiométrico mediante mediciones de radiación dispersa en puntos representativos del área donde se encuentra instalado el equipo de radiología intraoral. Las mediciones se efectuaron utilizando una cámara de ionización o un detector de estado sólido calibrado en términos de dosis equivalente ambiental H*(10), posicionando un simulador de dispersión en la ubicación correspondiente a la cabeza del paciente y aplicando la técnica de exposición alta utilizada en la práctica clínica. Los puntos de medición evaluados se presentan en el diagrama radiométrico de la instalación.",
    metodologiaNoAplica:
      "NO APLICA, toda vez que no fue posible realizar el levantamiento radiométrico en la instalación evaluada.",
    criterio:
      "La dosis anual estimada debe ser ≤ 5,0 mSv/año en áreas controladas y ≤ 0,5 mSv/año en áreas supervisadas, conforme a los niveles de restricción de protección radiológica aplicables.",
    comoSeEvalua: {
      datos:
        "El concepto (Conforme / No conforme) que quedó registrado en cada punto del levantamiento radiométrico, obtenido al comparar la dosis anual de ese punto con el nivel de su zona.",
      calculo:
        "No recalcula nada: recorre los puntos cargados y toma el peor caso. La dosis anual de cada punto se calcula al capturarlo, con la carga de trabajo mayor entre la estimada y la estándar de 4 mA·min/semana.",
      criterio:
        "Conforme si ningún punto quedó como No conforme. Un solo punto No conforme vuelve toda la prueba No conforme. Sin puntos cargados → Pendiente.",
    },
    accionesConforme: SIN_ACCIONES,
    accionesNoConforme:
      "Se recomienda evaluar las condiciones de blindaje de la instalación, revisar la carga de trabajo del equipo y adoptar las medidas de protección radiológica necesarias para garantizar el cumplimiento de los niveles de restricción de dosis establecidos. Una vez subsanada la condición identificada, se deberá repetir el estudio radiométrico para verificar el cumplimiento de los criterios establecidos.",
  },
  {
    codigo: "3.A.2",
    nombre: "Inspección visual, descripción de blindajes y de la instalación",
    grupo: "A",
    orden: 2,
    objetivo:
      "Verificar mediante inspección visual el estado físico y las condiciones de seguridad del equipo de radiografía intraoral y de su instalación, con el fin de identificar posibles deterioros, defectos mecánicos o condiciones que puedan afectar la protección radiológica del operador, los pacientes o el público.",
    instrumentacion:
      "Inspección visual directa del equipo y de la instalación, utilizando herramientas básicas de verificación cuando aplica.",
    metodologia:
      "Se realizó una inspección visual del equipo y de las condiciones de operación de la instalación mediante una lista de verificación basada en los lineamientos del IAEA-TECDOC-1958 y en los criterios de seguridad aplicables a equipos de radiología intraoral.",
    metodologiaNoAplica:
      "NO APLICA, toda vez que la inspección visual no hace parte del alcance del servicio realizado.",
    criterio:
      "La inspección visual se considera aceptable cuando los componentes visibles del equipo y las condiciones de operación de la instalación se encuentran en buen estado físico, sin deterioros, fugas o defectos que puedan afectar el funcionamiento del equipo o comprometer la protección radiológica del operador, los pacientes o el público.",
    descripcionInstalacion:
      "La distribución de las áreas colindantes y de las barreras estructurales de protección radiológica se presenta en el diagrama radiométrico de la instalación.",
    comoSeEvalua: {
      datos:
        "El concepto que el técnico marcó en cada ítem de la lista de inspección visual (equipo y condiciones de operación) y en cada elemento de protección cargado.",
      calculo:
        "No calcula: hace un rollup. Considera la prueba iniciada si hay al menos un ítem con concepto o un elemento de protección cargado. Se evalúan todos los elementos de protección registrados.",
      criterio:
        "Conforme si ningún ítem y ningún elemento quedó como No conforme; los ítems sin responder no dejan la prueba pendiente. Uno solo No conforme vuelve toda la prueba No conforme. Sin ítems ni elementos → Pendiente.",
    },
    analisis:
      "La inspección visual realizada al equipo de radiografía intraoral y a las condiciones de operación de la instalación permitió verificar que los componentes visibles del sistema de rayos X se encuentran en adecuado estado físico, con el fin de identificar deterioros, fugas de aceite, daños mecánicos o anomalías en los cables de alimentación y control.\n\nAsimismo, se revisaron las condiciones de operación del equipo, la señalización de radioprotección y los elementos de seguridad presentes en la instalación para determinar si son consistentes con los requerimientos para la operación segura del equipo evaluado.",
    accionesConforme: SIN_ACCIONES,
    accionesNoConforme:
      "Se recomienda corregir las condiciones no conformes identificadas durante la inspección visual y verificar nuevamente el cumplimiento de los criterios establecidos antes de continuar con la operación del equipo.",
  },
  {
    codigo: "3.A.3",
    nombre: "Sistema de colimación del haz y distancia mínima foco-piel",
    grupo: "C",
    orden: 3,
    objetivo:
      "Verificar que el sistema de colimación del equipo de radiografía intraoral limite adecuadamente el haz de radiación y que la distancia mínima foco-piel cumpla con los criterios establecidos para optimizar la protección radiológica del paciente.",
    instrumentacion:
      "Película radiográfica intraoral análoga o sensor digital intraoral y cinta métrica.",
    metodologia:
      "Se verificó la distancia entre el foco del tubo y el extremo del colimador. Asimismo, se evaluó el diámetro del campo de radiación en el extremo del cilindro localizador mediante medición directa del diámetro del campo, irradiando un detector intraoral y registrando el tamaño del campo proyectado.",
    metodologiaNoAplica:
      "NO APLICA, toda vez que no fue posible verificar el sistema de colimación ni la distancia foco-piel en el equipo evaluado.",
    criterio:
      "La distancia foco-piel debe ser ≥ 20 cm y el diámetro del campo en el extremo del cilindro localizador debe ser ≤ 6 cm.",
    comoSeEvalua: {
      datos:
        "La distancia foco-piel y el diámetro del campo medido en el extremo del cilindro localizador.",
      calculo: "No calcula: compara cada valor con su límite (los límites son inclusivos).",
      criterio:
        "Conforme si la distancia es ≥ 20 cm y el diámetro es ≤ 6 cm. Si falta uno de los valores y el otro no cumple → No conforme; si el valor presente cumple → Pendiente. Sin valores → Pendiente.",
    },
    accionesConforme: SEGUIMIENTO,
    accionesNoConforme:
      "Se recomienda revisar el sistema de colimación del equipo, verificar la distancia foco-piel, realizar los ajustes correspondientes y repetir la prueba para comprobar el cumplimiento de los criterios de aceptación.",
  },
  {
    codigo: "3.A.4",
    nombre: "Exactitud y repetibilidad del tiempo de exposición",
    grupo: "B",
    orden: 4,
    objetivo:
      "Evaluar la exactitud y repetibilidad del tiempo de exposición indicado por el equipo de radiografía intraoral, verificando que el valor seleccionado en el panel de control corresponda al tiempo realmente emitido durante cada disparo.",
    instrumentacion: "Analizador de rayos X RaySafe X2 con detector para radiodiagnóstico.",
    metodologia:
      "El medidor no invasivo de tiempo de exposición se posicionó debajo del cilindro localizador del equipo intraoral. Se seleccionaron tres tiempos nominales de exposición en el panel de control y se realizaron las exposiciones correspondientes, registrando el tiempo medido por el instrumento para cada disparo.",
    metodologiaNoAplica:
      "NO APLICA, toda vez que el equipo no permite seleccionar ni indica el tiempo de exposición.",
    criterio:
      "La exactitud del tiempo de exposición, expresada como desviación entre el tiempo nominal y el promedio de los tiempos medidos, debe ser ≤ 10 %. La repetibilidad, expresada como coeficiente de variación (CV), debe ser ≤ 5 %.",
    comoSeEvalua: {
      datos:
        "Los disparos del analizador agrupados por tensión y tiempo nominal, con el tiempo medido en cada uno.",
      calculo:
        "Por cada grupo: desviación % = |promedio medido − nominal| × 100 ÷ nominal. CV % = desviación estándar × 100 ÷ promedio.",
      criterio:
        "Conforme si todos los grupos tienen desviación ≤ 10 % y CV ≤ 5 %. Un solo grupo que no cumpla vuelve la prueba No conforme. Sin disparos con tiempo nominal → Pendiente.",
    },
    accionesConforme: SEGUIMIENTO,
    accionesNoConforme: MANTENIMIENTO,
  },
  {
    codigo: "3.A.5",
    nombre: "Exactitud y repetibilidad de la tensión del tubo de rayos X",
    grupo: "B",
    orden: 5,
    objetivo:
      "Evaluar la exactitud y repetibilidad de la tensión del tubo de rayos X del equipo de radiografía intraoral, verificando que el valor de tensión seleccionado en el panel de control corresponda al valor realmente emitido durante la exposición.",
    instrumentacion: "Analizador de rayos X RaySafe X2 con detector para radiodiagnóstico.",
    metodologia:
      "El detector del analizador de rayos X se posicionó debajo del cilindro localizador del equipo intraoral. Se seleccionaron valores nominales de tensión del tubo en el panel de control y se realizaron las exposiciones correspondientes, registrando los valores de tensión medidos por el instrumento para cada disparo. Se realizaron tres mediciones para cada valor nominal seleccionado.",
    metodologiaNoAplica:
      "NO APLICA, toda vez que no fue posible medir la tensión del tubo en el equipo evaluado.",
    criterio:
      "La exactitud de la tensión del tubo, expresada como desviación entre la tensión nominal y el promedio de las tensiones medidas, debe ser ≤ 10 %. La repetibilidad, expresada como coeficiente de variación (CV), debe ser ≤ 5 %.",
    comoSeEvalua: {
      datos:
        "Los disparos del analizador agrupados por tensión nominal, con la tensión medida en cada uno.",
      calculo:
        "Por cada valor nominal: desviación % = |promedio medido − nominal| × 100 ÷ nominal. CV % = desviación estándar × 100 ÷ promedio.",
      criterio:
        "Conforme si todos los valores nominales tienen desviación ≤ 10 % y CV ≤ 5 %. Uno solo que no cumpla vuelve la prueba No conforme. Sin lecturas → Pendiente.",
    },
    accionesConforme: SEGUIMIENTO,
    accionesNoConforme: MANTENIMIENTO,
  },
  {
    codigo: "3.A.6",
    nombre: "Capa hemirreductora (CHR)",
    grupo: "B",
    orden: 6,
    objetivo:
      "Verificar que la calidad del haz de rayos X emitido por el equipo de radiografía intraoral cumple con los requisitos mínimos de filtración establecidos, mediante la determinación de la capa hemirreductora (CHR).",
    instrumentacion:
      "Analizador de rayos X RaySafe X2 con detector para radiodiagnóstico y función de medición de capa hemirreductora (CHR).",
    metodologia:
      "El detector del analizador de rayos X se posicionó debajo del cilindro localizador del equipo intraoral. Se realizaron exposiciones utilizando parámetros representativos de la práctica clínica del equipo evaluado. La capa hemirreductora fue determinada directamente por el analizador RaySafe X2 a partir del análisis espectral del haz de radiación, obteniéndose el valor equivalente en milímetros de aluminio (mmAl).",
    metodologiaNoAplica:
      "NO APLICA, toda vez que no fue posible medir la capa hemirreductora en el equipo evaluado.",
    criterio:
      "La CHR medida debe ser ≥ 1,5 mmAl para una tensión ≤ 70 kVp y ≥ 2,1 mmAl para una tensión > 70 kVp.",
    comoSeEvalua: {
      datos: "La capa hemirreductora medida por el analizador para cada tensión nominal.",
      calculo:
        "Promedia las lecturas de cada tensión y la compara con la CHR mínima: 1,5 mmAl hasta 70 kVp (inclusive) y 2,1 mmAl por encima.",
      criterio:
        "Conforme si todas las tensiones alcanzan su CHR mínima (límite inclusivo). Una sola por debajo vuelve la prueba No conforme. Sin lecturas → Pendiente.",
    },
    accionesConforme: SEGUIMIENTO,
    accionesNoConforme:
      "Se recomienda verificar el sistema de filtración del tubo de rayos X. Una vez subsanada la condición identificada, se deberá repetir la prueba para verificar el cumplimiento del criterio establecido.",
  },
  {
    codigo: "3.A.7",
    nombre: "Kerma en aire incidente",
    grupo: "B",
    orden: 7,
    objetivo:
      "Evaluar el kerma en aire incidente en la posición de entrada al paciente del equipo de radiografía intraoral.",
    instrumentacion: "Analizador de rayos X RaySafe X2 con detector para radiodiagnóstico.",
    metodologia:
      "El detector del analizador de rayos X se posicionó en el eje central del haz, en el extremo del cilindro localizador del equipo intraoral, simulando la posición de la piel del paciente. Se realizó una exposición utilizando parámetros representativos de la práctica clínica del equipo evaluado, registrando el kerma en aire incidente medido por el analizador.",
    metodologiaNoAplica:
      "NO APLICA, toda vez que no fue posible medir el kerma en aire incidente en el equipo evaluado.",
    criterio:
      "El kerma en aire incidente promedio debe estar dentro de ± 20 % del valor base institucional del equipo.",
    comoSeEvalua: {
      datos:
        "El kerma promedio medido en el programa del diente molar superior a la tensión clínica y el valor base institucional del equipo, con la técnica con que se midió.",
      calculo: "Diferencia % = |promedio medido − base| × 100 ÷ base.",
      criterio:
        "Conforme si la diferencia es ≤ 20 %. En la primera visita, sin valor base, es Conforme y el valor medido queda como base. Si la técnica del valor base (tensión, mAs o distancia) difiere de la actual → Pendiente, sin comparar. Sin medición → Pendiente.",
    },
    accionesConforme: SEGUIMIENTO,
    accionesNoConforme:
      "Se recomienda contactar al servicio de mantenimiento para la verificación del sistema, revisar la técnica de exposición utilizada y repetir la prueba para comprobar el cumplimiento del criterio de aceptación.",
  },
  {
    codigo: "3.A.8",
    nombre: "Valor del rendimiento del tubo de rayos X, repetibilidad y linealidad",
    grupo: "B",
    orden: 8,
    objetivo:
      "Evaluar el valor, la repetibilidad y la linealidad del rendimiento del tubo de rayos X del equipo de radiografía intraoral.",
    instrumentacion: "Analizador de rayos X RaySafe X2 con detector para radiodiagnóstico.",
    metodologia:
      "El detector del analizador de rayos X se posicionó en el eje central del haz, en el extremo del cilindro localizador del equipo intraoral. Se realizaron exposiciones utilizando parámetros representativos de la práctica clínica del equipo evaluado, registrando el kerma en aire incidente para cada disparo. El rendimiento del tubo se calculó como la relación entre el kerma en aire incidente medido y la carga aplicada durante la exposición (mAs). Posteriormente, el rendimiento fue corregido a una distancia de 1 metro del foco, aplicando la corrección por la ley del inverso del cuadrado de la distancia. La repetibilidad se evaluó mediante el coeficiente de variación (CV) de las mediciones obtenidas para cada condición de exposición, mientras que la linealidad se determinó comparando los valores consecutivos de rendimiento según el procedimiento descrito en el IAEA-TECDOC-1958.",
    metodologiaNoAplica:
      "NO APLICA, toda vez que no fue posible medir el rendimiento del tubo en el equipo evaluado.",
    criterio:
      "El rendimiento del tubo debe ser ≥ 25 µGy/mAs (0,025 mGy/mAs) a 1 m, la repetibilidad (CV) debe ser ≤ 10 % y la linealidad del rendimiento debe ser ≤ 10 %.",
    comoSeEvalua: {
      datos:
        "Los disparos de cada bloque de tiempo a la tensión clínica: kerma medido, tiempo medido (o nominal si falta) y corriente, más la distancia de medición.",
      calculo:
        "Rendimiento = kerma promedio ÷ (tiempo promedio × mA) × (distancia ÷ 100)². CV % = desviación estándar × 100 ÷ promedio de los kerma de cada bloque. Linealidad % = máximo entre bloques consecutivos de |Yi − Yj| × 100 ÷ (Yi + Yj).",
      criterio:
        "Conforme si todos los rendimientos son ≥ 25 µGy/mAs, el peor CV es ≤ 10 % y la linealidad es ≤ 10 %. Un solo bloque no permite calcular la linealidad → Pendiente.",
    },
    accionesConforme: SEGUIMIENTO,
    accionesNoConforme: MANTENIMIENTO,
  },
  {
    codigo: "3.A.9",
    nombre: "Sistema de procesamiento de películas",
    grupo: "C",
    orden: 9,
    objetivo:
      "Evaluar las condiciones de procesamiento manual de películas de radiografía dental intraoral y garantizar la hermeticidad de la caja de revelado.",
    instrumentacion:
      "Película radiográfica intraoral, objeto radiopaco y sistema de revelado manual utilizado en la práctica clínica.",
    metodologia:
      "Se realizó una exposición de una película radiográfica intraoral utilizando los parámetros más bajos posibles de la práctica clínica. Posteriormente, la película fue abierta en la caja de revelado y se colocó un objeto radiopaco sobre su superficie durante aproximadamente cinco minutos. Finalmente, la película fue procesada mediante el sistema de revelado manual utilizado en el servicio.",
    metodologiaNoAplica:
      "NO APLICA, toda vez que el equipo utiliza un sistema de adquisición digital o digitalizado y no procesa películas radiográficas.",
    criterio:
      "La prueba se considera aceptable cuando no se observa la imagen del objeto radiopaco sobre la película procesada.",
    comoSeEvalua: {
      datos:
        "El sistema de adquisición de imágenes del equipo y la visibilidad del objeto radiopaco sobre la película procesada.",
      calculo: "No calcula: lee el resultado registrado por el técnico.",
      criterio:
        "Con película: objeto no visible → Conforme; objeto visible → No conforme; sin resultado → Pendiente. Con sistema digital o digitalizado → No aplica.",
    },
    accionesConforme: SEGUIMIENTO,
    accionesNoConforme:
      "Se recomienda verificar la hermeticidad de la caja de revelado y las condiciones de iluminación durante el procesamiento manual de las películas. Una vez corregida la condición identificada, se deberá repetir la prueba para verificar el cumplimiento del criterio establecido.",
  },
];

/** `PERIAPICAL_PORTATIL` comparte el catálogo de PERIAPICAL (supuesto 19: el TECDOC 3.A no los distingue). */
export const CATALOGO_SECCIONES_PERI_PORTATIL = CATALOGO_SECCIONES_PERI;

/** Motivo mostrado en el módulo y en el PDF (Tabla 14) cuando la técnica de 3.A.7 difiere de la línea base. */
export const MOTIVO_TECNICA_DISTINTA_3A7 =
  "La técnica utilizada en esta visita (tensión, exposición o distancia) difiere de la registrada con el valor base institucional, por lo que la comparación no es concluyente.";
