-- ============================================================
--  060 — Únicos por clave lógica en las tablas de varias filas por visita (#275, PR 4)
--
--  Problema: Dexie ya impide duplicar la clave lógica de estas filas (índices
--  `&[...]` desde v20/v22 de src/lib/db/index.ts), pero el servidor no: dos
--  dispositivos (o una fila heredada con id aleatorio) podían dejar dos filas
--  activas para la misma toma / ítem / sección de la misma visita. Eso
--  produjo duplicados en producción (limpiados el 18/12; el 19/12 se verificó
--  que no queda ninguno activo).
--
--  Cambio: índices únicos PARCIALES `WHERE deleted_at IS NULL`, idénticos a
--  los únicos de Dexie:
--    conv_raysafe_mediciones (visita_id, toma_numero)
--    conv_cae_mediciones     (visita_id, toma_numero)
--    conv_ddi_mediciones     (visita_id, grupo, toma_numero)
--    conv_inspeccion_items   (visita_id, seccion, item_numero)
--    conv_informe_secciones  (visita_id, prueba_codigo)
--
--  Impacto:
--   · Las filas con borrado lógico (deleted_at NO nulo) no cuentan: se puede
--     volver a crear una toma borrada.
--   · Un INSERT/UPSERT de otra fila activa con una clave ya usada falla con
--     23505. La app (PR 4) usa ids deterministas por clave, así que dos
--     dispositivos producen la MISMA fila (el upsert por id la fusiona); una
--     semilla que choca adopta la fila del servidor; una fila del usuario
--     que choca queda local, marcada "failed" con un mensaje claro en
--     Sincronización (no se pierde).
--   · Restaurar una fila (deleted_at → NULL) mientras otra fila activa tiene
--     la misma clave también falla con 23505.
--   · CREATE INDEX (no CONCURRENTLY) bloquea escrituras en cada tabla
--     mientras se construye; las tablas son pequeñas (segundos).
--
--  Seguridad de aplicación: el SQL Editor de Supabase confirma sentencia por
--  sentencia, por eso el control previo y la creación de los índices viven
--  en UN SOLO bloque DO: si hay duplicados activos (o falta una tabla /
--  columna) se aborta con RAISE EXCEPTION y no se crea NINGÚN índice.
--  Idempotente (IF NOT EXISTS): re-ejecutarla no cambia nada.
--
--  Consulta previa (debe devolver 0 filas justo antes de aplicar):
--
--    SELECT 'conv_raysafe_mediciones' AS tabla, visita_id::text,
--           toma_numero::text AS clave, count(*) AS filas
--      FROM public.conv_raysafe_mediciones WHERE deleted_at IS NULL
--     GROUP BY visita_id, toma_numero HAVING count(*) > 1
--    UNION ALL
--    SELECT 'conv_cae_mediciones', visita_id::text, toma_numero::text, count(*)
--      FROM public.conv_cae_mediciones WHERE deleted_at IS NULL
--     GROUP BY visita_id, toma_numero HAVING count(*) > 1
--    UNION ALL
--    SELECT 'conv_ddi_mediciones', visita_id::text, grupo || '|' || toma_numero, count(*)
--      FROM public.conv_ddi_mediciones WHERE deleted_at IS NULL
--     GROUP BY visita_id, grupo, toma_numero HAVING count(*) > 1
--    UNION ALL
--    SELECT 'conv_inspeccion_items', visita_id::text, seccion || '|' || item_numero, count(*)
--      FROM public.conv_inspeccion_items WHERE deleted_at IS NULL
--     GROUP BY visita_id, seccion, item_numero HAVING count(*) > 1
--    UNION ALL
--    SELECT 'conv_informe_secciones', visita_id::text, prueba_codigo::text, count(*)
--      FROM public.conv_informe_secciones WHERE deleted_at IS NULL
--     GROUP BY visita_id, prueba_codigo HAVING count(*) > 1;
--
--  ROLLBACK:
--    DROP INDEX IF EXISTS public.uq_conv_raysafe_mediciones_clave_logica;
--    DROP INDEX IF EXISTS public.uq_conv_cae_mediciones_clave_logica;
--    DROP INDEX IF EXISTS public.uq_conv_ddi_mediciones_clave_logica;
--    DROP INDEX IF EXISTS public.uq_conv_inspeccion_items_clave_logica;
--    DROP INDEX IF EXISTS public.uq_conv_informe_secciones_clave_logica;
--
--  Requiere 023 (deleted_at en todas las tablas de sync).
-- ============================================================

DO $migracion_060$
DECLARE
  -- Columnas fijas (constantes de esta migración, no entrada del usuario).
  claves CONSTANT text[][] := ARRAY[
    ['conv_raysafe_mediciones', 'visita_id, toma_numero'],
    ['conv_cae_mediciones', 'visita_id, toma_numero'],
    ['conv_ddi_mediciones', 'visita_id, grupo, toma_numero'],
    ['conv_inspeccion_items', 'visita_id, seccion, item_numero'],
    ['conv_informe_secciones', 'visita_id, prueba_codigo']
  ];
  tabla text;
  columnas text;
  col text;
  n bigint;
  duplicados text := '';
BEGIN
  -- 1. Control previo: tablas/columnas presentes y CERO duplicados activos.
  FOR i IN 1 .. array_length(claves, 1) LOOP
    tabla := claves[i][1];
    columnas := claves[i][2];
    IF to_regclass(format('public.%I', tabla)) IS NULL THEN
      RAISE EXCEPTION '060 abortada: falta la tabla public.%', tabla;
    END IF;
    FOREACH col IN ARRAY string_to_array(replace(columnas, ' ', ''), ',') || ARRAY['deleted_at'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = tabla AND column_name = col
      ) THEN
        RAISE EXCEPTION '060 abortada: falta la columna %.%', tabla, col;
      END IF;
    END LOOP;
    EXECUTE format(
      'SELECT count(*) FROM (SELECT 1 FROM public.%I WHERE deleted_at IS NULL'
      ' GROUP BY %s HAVING count(*) > 1) d',
      tabla, columnas
    ) INTO n;
    IF n > 0 THEN
      duplicados := duplicados || format(' %s: %s claves duplicadas;', tabla, n);
    END IF;
  END LOOP;

  IF duplicados <> '' THEN
    RAISE EXCEPTION '060 abortada, hay filas activas duplicadas por clave lógica:%', duplicados
      USING HINT = 'Ejecutar la consulta previa del encabezado, dejar una fila por clave '
                   '(borrado lógico, deleted_at) y volver a aplicar. No se creó ningún índice.';
  END IF;

  -- 2. Índices únicos parciales (mismo bloque: todo o nada).
  FOR i IN 1 .. array_length(claves, 1) LOOP
    tabla := claves[i][1];
    columnas := claves[i][2];
    EXECUTE format(
      'CREATE UNIQUE INDEX IF NOT EXISTS %I ON public.%I (%s) WHERE deleted_at IS NULL',
      'uq_' || tabla || '_clave_logica', tabla, columnas
    );
  END LOOP;
END
$migracion_060$;
