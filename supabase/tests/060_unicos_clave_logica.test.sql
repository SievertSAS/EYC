-- Prueba de la migración 060 sobre Postgres 16 con tablas stub (manual, no CI).
-- La ejecuta supabase/tests/run-060.sh. Las tablas replican solo las columnas
-- que usa la 060 (clave lógica + deleted_at); si la clave cambia, actualizar aquí.
\set ON_ERROR_STOP on
\set QUIET on
SET client_min_messages = notice;

-- ─── Stubs ───────────────────────────────────────────────────
CREATE TABLE public.conv_raysafe_mediciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), visita_id uuid NOT NULL,
  toma_numero int, deleted_at timestamptz
);
CREATE TABLE public.conv_cae_mediciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), visita_id uuid NOT NULL,
  toma_numero int, deleted_at timestamptz
);
CREATE TABLE public.conv_ddi_mediciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), visita_id uuid NOT NULL,
  grupo int, toma_numero int, deleted_at timestamptz
);
CREATE TABLE public.conv_inspeccion_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), visita_id uuid NOT NULL,
  seccion text, item_numero int, deleted_at timestamptz
);
CREATE TABLE public.conv_informe_secciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), visita_id uuid NOT NULL,
  prueba_codigo text, deleted_at timestamptz
);

-- ─── Helpers ─────────────────────────────────────────────────
CREATE FUNCTION public.t_ok(nombre text, cond boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', nombre; END IF;
  RAISE NOTICE 'PASS: %', nombre;
END $$;
CREATE FUNCTION public.t_error(nombre text, stmt text, estado text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE stmt;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = estado THEN RAISE NOTICE 'PASS: %', nombre; RETURN; END IF;
    RAISE EXCEPTION 'FAIL: % (SQLSTATE % en vez de %: %)', nombre, SQLSTATE, estado, SQLERRM;
  END;
  RAISE EXCEPTION 'FAIL: % (no falló)', nombre;
END $$;
CREATE FUNCTION public.t_exito(nombre text, stmt text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RAISE NOTICE 'PASS: %', nombre;
END $$;
-- Índices de la 060 presentes (únicos y parciales sobre deleted_at IS NULL).
CREATE FUNCTION public.t_indices_060() RETURNS int LANGUAGE sql STABLE AS $$
  SELECT count(*)::int FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
   WHERE c.relname LIKE 'uq\_%\_clave\_logica' AND i.indisunique
     AND pg_get_expr(i.indpred, i.indrelid) = '(deleted_at IS NULL)'
$$;
-- Inserta una fila con la clave de prueba (k = clave de la toma/ítem/sección) en la tabla dada.
CREATE FUNCTION public.t_insert(tabla text, visita uuid, k int, borrada boolean DEFAULT false)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE tabla
    WHEN 'conv_raysafe_mediciones' THEN format(
      'INSERT INTO public.conv_raysafe_mediciones (visita_id, toma_numero, deleted_at) VALUES (%L, %s, %s)',
      visita, k, CASE WHEN borrada THEN 'now()' ELSE 'NULL' END)
    WHEN 'conv_cae_mediciones' THEN format(
      'INSERT INTO public.conv_cae_mediciones (visita_id, toma_numero, deleted_at) VALUES (%L, %s, %s)',
      visita, k, CASE WHEN borrada THEN 'now()' ELSE 'NULL' END)
    WHEN 'conv_ddi_mediciones' THEN format(
      'INSERT INTO public.conv_ddi_mediciones (visita_id, grupo, toma_numero, deleted_at) VALUES (%L, 1, %s, %s)',
      visita, k, CASE WHEN borrada THEN 'now()' ELSE 'NULL' END)
    WHEN 'conv_inspeccion_items' THEN format(
      'INSERT INTO public.conv_inspeccion_items (visita_id, seccion, item_numero, deleted_at) VALUES (%L, ''equipo'', %s, %s)',
      visita, k, CASE WHEN borrada THEN 'now()' ELSE 'NULL' END)
    WHEN 'conv_informe_secciones' THEN format(
      'INSERT INTO public.conv_informe_secciones (visita_id, prueba_codigo, deleted_at) VALUES (%L, %L, %s)',
      visita, '2.' || k, CASE WHEN borrada THEN 'now()' ELSE 'NULL' END)
  END
$$;
CREATE FUNCTION public.t_tablas() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['conv_raysafe_mediciones', 'conv_cae_mediciones', 'conv_ddi_mediciones',
               'conv_inspeccion_items', 'conv_informe_secciones'] $$;

-- ─── 1. Con duplicados activos previos la migración aborta y no crea nada ──
-- V1: cae toma 1 duplicada (activa) e inspección equipo|1 duplicada (activa).
-- RaySafe toma 1 "duplicada" pero una borrada: NO cuenta.
INSERT INTO public.conv_cae_mediciones (visita_id, toma_numero) VALUES
  ('f0000000-0000-0000-0000-000000000001', 1), ('f0000000-0000-0000-0000-000000000001', 1);
INSERT INTO public.conv_inspeccion_items (visita_id, seccion, item_numero) VALUES
  ('f0000000-0000-0000-0000-000000000001', 'equipo', 1),
  ('f0000000-0000-0000-0000-000000000001', 'equipo', 1);
INSERT INTO public.conv_raysafe_mediciones (visita_id, toma_numero, deleted_at) VALUES
  ('f0000000-0000-0000-0000-000000000001', 1, NULL),
  ('f0000000-0000-0000-0000-000000000001', 1, now());

\set ON_ERROR_STOP off
\i /work/060.sql
\set ON_ERROR_STOP on
SELECT public.t_ok('con duplicados activos la 060 falla', :'ERROR' = 'true');
SELECT public.t_ok('el mensaje nombra cada tabla duplicada con su cantidad',
  position('conv_cae_mediciones: 1 claves duplicadas' IN :'LAST_ERROR_MESSAGE') > 0
  AND position('conv_inspeccion_items: 1 claves duplicadas' IN :'LAST_ERROR_MESSAGE') > 0);
SELECT public.t_ok('una fila borrada (deleted_at) no cuenta como duplicado',
  position('conv_raysafe_mediciones' IN :'LAST_ERROR_MESSAGE') = 0);
SELECT public.t_ok('la 060 abortada no creó ningún índice', public.t_indices_060() = 0);

-- Limpieza como la haría el operador: borrado lógico de un duplicado por clave.
UPDATE public.conv_cae_mediciones SET deleted_at = now()
 WHERE id = (SELECT min(id::text)::uuid FROM public.conv_cae_mediciones);
UPDATE public.conv_inspeccion_items SET deleted_at = now()
 WHERE id = (SELECT min(id::text)::uuid FROM public.conv_inspeccion_items);

-- ─── 2. Aplicación limpia + re-ejecución idempotente ─────────
\i /work/060.sql
SELECT public.t_ok('la 060 crea los 5 índices únicos parciales', public.t_indices_060() = 5);
\i /work/060.sql
SELECT public.t_ok('re-ejecutar la 060 no falla ni duplica índices', public.t_indices_060() = 5);
SELECT public.t_ok('nombres e índices sobre la clave lógica exacta',
  (SELECT count(*) = 5 FROM pg_indexes WHERE indexdef IN (
    'CREATE UNIQUE INDEX uq_conv_raysafe_mediciones_clave_logica ON public.conv_raysafe_mediciones USING btree (visita_id, toma_numero) WHERE (deleted_at IS NULL)',
    'CREATE UNIQUE INDEX uq_conv_cae_mediciones_clave_logica ON public.conv_cae_mediciones USING btree (visita_id, toma_numero) WHERE (deleted_at IS NULL)',
    'CREATE UNIQUE INDEX uq_conv_ddi_mediciones_clave_logica ON public.conv_ddi_mediciones USING btree (visita_id, grupo, toma_numero) WHERE (deleted_at IS NULL)',
    'CREATE UNIQUE INDEX uq_conv_inspeccion_items_clave_logica ON public.conv_inspeccion_items USING btree (visita_id, seccion, item_numero) WHERE (deleted_at IS NULL)',
    'CREATE UNIQUE INDEX uq_conv_informe_secciones_clave_logica ON public.conv_informe_secciones USING btree (visita_id, prueba_codigo) WHERE (deleted_at IS NULL)'
  )));

-- ─── 3. Reglas por tabla ─────────────────────────────────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY public.t_tablas() LOOP
    -- V2: una fila activa con clave 5.
    PERFORM public.t_exito(t || ': primera fila activa', public.t_insert(t, 'f0000000-0000-0000-0000-000000000002', 5));
    PERFORM public.t_error(t || ': segunda fila activa con la misma clave → 23505',
      public.t_insert(t, 'f0000000-0000-0000-0000-000000000002', 5), '23505');
    PERFORM public.t_exito(t || ': misma clave borrada (deleted_at) sí se permite',
      public.t_insert(t, 'f0000000-0000-0000-0000-000000000002', 5, true));
    PERFORM public.t_exito(t || ': otra clave en la misma visita sí se permite',
      public.t_insert(t, 'f0000000-0000-0000-0000-000000000002', 6));
    PERFORM public.t_exito(t || ': misma clave en otra visita sí se permite',
      public.t_insert(t, 'f0000000-0000-0000-0000-000000000003', 5));
    PERFORM public.t_error(t || ': restaurar una fila borrada con la clave ocupada → 23505',
      format('UPDATE public.%I SET deleted_at = NULL WHERE visita_id = %L AND deleted_at IS NOT NULL',
             t, 'f0000000-0000-0000-0000-000000000002'), '23505');
    -- Borrar la activa libera la clave: se puede volver a crear.
    EXECUTE format('UPDATE public.%I SET deleted_at = now() WHERE visita_id = %L AND deleted_at IS NULL',
                   t, 'f0000000-0000-0000-0000-000000000002');
    PERFORM public.t_exito(t || ': tras borrar la activa la clave se vuelve a crear',
      public.t_insert(t, 'f0000000-0000-0000-0000-000000000002', 5));
  END LOOP;
END $$;

-- ON CONFLICT (id) DO NOTHING (push de semilla) no evita el 23505 de la clave lógica.
SELECT public.t_error('upsert ignoreDuplicates con otro id y la misma clave → 23505',
  $$INSERT INTO public.conv_cae_mediciones (id, visita_id, toma_numero)
    VALUES (gen_random_uuid(), 'f0000000-0000-0000-0000-000000000002', 5)
    ON CONFLICT (id) DO NOTHING$$, '23505');
