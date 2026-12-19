-- Prueba de la migración 059 sobre Postgres 16 con stubs mínimos (manual, no CI).
-- La ejecuta supabase/tests/run-059.sh. Los stubs replican el contrato de los
-- helpers y políticas reales (009/046/048/055/058); si esos cambian, actualizar aquí.
\set ON_ERROR_STOP on
\set QUIET on
SET client_min_messages = notice;

-- ─── Stubs de Supabase ───────────────────────────────────────
DO $$
BEGIN
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE ROLE service_role NOLOGIN BYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid $$;
CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') $$;
GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;

CREATE TABLE public.usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_uid uuid UNIQUE, nombre text, cargo text NOT NULL, activo boolean NOT NULL DEFAULT true
);
CREATE TABLE public.visitas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tecnico_id uuid REFERENCES public.usuarios(id), estado_visita text NOT NULL DEFAULT 'en_progreso'
);
-- Tablas que la 055 audita (solo necesita que existan).
CREATE TABLE public.clientes (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE public.sedes (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE public.ubicaciones_rx (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE public.contactos (id uuid PRIMARY KEY DEFAULT gen_random_uuid());

CREATE FUNCTION public.get_usuario_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT id FROM public.usuarios WHERE auth_uid = auth.uid() $$;
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT EXISTS (SELECT 1 FROM public.usuarios WHERE auth_uid = auth.uid() AND cargo IN ('coordinador', 'programador')) $$;
CREATE FUNCTION public.is_coordinador() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT EXISTS (SELECT 1 FROM public.usuarios WHERE auth_uid = auth.uid() AND activo AND cargo = 'coordinador') $$;

-- Estado de producción previo: 009/010/058 ("Escritura propio o admin", ALL) + 048/058
-- (DELETE solo coordinador) en las tablas de pruebas; igual en las del pre-informe.
CREATE FUNCTION public.t_tablas_pruebas() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'conv_mediciones', 'conv_levantamiento_setup', 'conv_inspeccion_items',
    'conv_elementos_proteccion', 'conv_raysafe_setup', 'conv_raysafe_mediciones',
    'conv_cae_setup', 'conv_cae_mediciones', 'conv_ddi_mediciones',
    'conv_cassette_inspeccion', 'conv_uniformidad_cr', 'conv_colimacion',
    'conv_uniformidad_detector', 'conv_resolucion', 'conv_bajo_contraste',
    'conv_mtf', 'conv_evidencias', 'peri_colimacion', 'peri_procesamiento'
  ] $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY public.t_tablas_pruebas() || ARRAY['conv_informe_secciones', 'conv_resultados_prueba'] LOOP
    EXECUTE format('CREATE TABLE public.%I (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      visita_id uuid NOT NULL REFERENCES public.visitas(id) ON DELETE CASCADE,
      valor int, sync_status text, last_modified timestamptz DEFAULT now())', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('CREATE POLICY "Lectura autenticada" ON public.%I FOR SELECT TO authenticated USING (true)', t);
    EXECUTE format('CREATE POLICY "Escritura propio o admin" ON public.%1$I FOR ALL TO authenticated
      USING (EXISTS (SELECT 1 FROM public.visitas v WHERE v.id = %1$I.visita_id
                     AND (v.tecnico_id = public.get_usuario_id() OR public.is_admin())))
      WITH CHECK (EXISTS (SELECT 1 FROM public.visitas v WHERE v.id = %1$I.visita_id
                          AND (v.tecnico_id = public.get_usuario_id() OR public.is_admin())))', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_coordinador())',
      t || '_coordinador_delete', t);
    EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.is_coordinador())',
      t || '_delete_solo_coordinador', t);
  END LOOP;
END $$;

ALTER TABLE public.visitas ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.visitas TO authenticated;
GRANT SELECT ON public.usuarios TO authenticated;
CREATE POLICY "Lectura autenticada" ON public.visitas FOR SELECT TO authenticated USING (true);
CREATE POLICY "Actualizar visitas" ON public.visitas FOR UPDATE TO authenticated
  USING (tecnico_id = public.get_usuario_id() OR public.is_admin());

-- ─── Aplicar 055 y 059 (dos veces: idempotencia) ─────────────
\i /work/055.sql
\i /work/059.sql
\i /work/059.sql

-- ─── Ayudantes de aserción ───────────────────────────────────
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
CREATE FUNCTION public.t_filas(nombre text, stmt text, n int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c int;
BEGIN
  EXECUTE stmt;
  GET DIAGNOSTICS c = ROW_COUNT;
  IF c <> n THEN RAISE EXCEPTION 'FAIL: % (% filas, esperadas %)', nombre, c, n; END IF;
  RAISE NOTICE 'PASS: %', nombre;
END $$;
-- Ejecuta la plantilla (con %I = tabla) en TODAS las tablas de pruebas.
-- estado NULL: debe tener éxito y afectar 1 fila; si no: debe fallar con ese SQLSTATE.
CREATE FUNCTION public.t_todas_insert(nombre text, visita uuid, estado text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY public.t_tablas_pruebas() LOOP
    IF estado IS NULL THEN
      PERFORM public.t_filas(nombre || ' / ' || t,
        format('INSERT INTO public.%I (visita_id, valor) VALUES (%L, 1)', t, visita), 1);
    ELSE
      PERFORM public.t_error(nombre || ' / ' || t,
        format('INSERT INTO public.%I (visita_id, valor) VALUES (%L, 1)', t, visita), estado);
    END IF;
  END LOOP;
END $$;
CREATE FUNCTION public.t_todas_update(nombre text, visita uuid, filas int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY public.t_tablas_pruebas() LOOP
    PERFORM public.t_filas(nombre || ' / ' || t,
      format('UPDATE public.%I SET valor = valor + 1 WHERE visita_id = %L', t, visita), filas);
  END LOOP;
END $$;
CREATE FUNCTION public.t_jwt(uid uuid) RETURNS void LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claims',
     json_build_object('sub', uid, 'role', 'authenticated')::text, false) $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- ─── Datos ───────────────────────────────────────────────────
-- tec_a: dueño de V1. tec_b: dueño de V2. coord y prog sin visitas.
INSERT INTO public.usuarios (id, auth_uid, nombre, cargo) VALUES
  ('00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'Tec A', 'tecnico'),
  ('00000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1', 'Tec B', 'tecnico'),
  ('00000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 'Coord', 'coordinador'),
  ('00000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1', 'Prog', 'programador');
INSERT INTO public.visitas (id, tecnico_id) VALUES
  ('f0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1'),
  ('f0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1');
-- (fila de V2 para que B/coordinador tengan algo que leer/editar)
INSERT INTO public.conv_mediciones (visita_id, valor) VALUES ('f0000000-0000-0000-0000-000000000002', 10);
-- La siembra (superusuario, sin JWT) también se audita: se descarta para contar solo lo que sigue.
DELETE FROM public.auditoria_cambios;

-- ─── Catálogo: la política admin de pruebas ya no existe ─────
SELECT public.t_ok('ninguna tabla de pruebas conserva "Escritura propio o admin"',
  NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
    AND policyname = 'Escritura propio o admin' AND tablename = ANY (public.t_tablas_pruebas())));
SELECT public.t_ok('pre-informe conserva "Escritura propio o admin"',
  (SELECT count(*) = 2 FROM pg_policies WHERE schemaname = 'public'
    AND policyname = 'Escritura propio o admin'
    AND tablename IN ('conv_informe_secciones', 'conv_resultados_prueba')));
SELECT public.t_ok('19 tablas con trigger de auditoria de pruebas',
  (SELECT count(*) = 19 FROM pg_trigger WHERE tgname = 'trg_auditoria_pruebas_ajenas' AND NOT tgisinternal));
SELECT public.t_ok('2 politicas de escritura por tabla (insert+update), sin FOR ALL',
  NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
    AND tablename = ANY (public.t_tablas_pruebas()) AND cmd = 'ALL'));

-- ─── Técnico A (asignado a V1) ───────────────────────────────
SET ROLE authenticated;
SELECT public.t_jwt('10000000-0000-0000-0000-0000000000a1');
SELECT public.t_todas_insert('tecnico asignado inserta en su visita', 'f0000000-0000-0000-0000-000000000001', NULL);
SELECT public.t_todas_update('tecnico asignado edita en su visita', 'f0000000-0000-0000-0000-000000000001', 1);
SELECT public.t_todas_insert('tecnico no inserta en visita ajena', 'f0000000-0000-0000-0000-000000000002', '42501');
SELECT public.t_todas_update('tecnico no edita en visita ajena', 'f0000000-0000-0000-0000-000000000002', 0);
SELECT public.t_error('tecnico no mueve una fila a otra visita',
  $$UPDATE public.conv_mediciones SET visita_id = 'f0000000-0000-0000-0000-000000000002'
    WHERE visita_id = 'f0000000-0000-0000-0000-000000000001'$$, '42501');
SELECT public.t_filas('tecnico no hace DELETE fisico', 'DELETE FROM public.conv_mediciones', 0);
SELECT public.t_ok('SELECT sin cambios: A ve filas de V2',
  (SELECT count(*) = 1 FROM public.conv_mediciones WHERE visita_id = 'f0000000-0000-0000-0000-000000000002'));
RESET ROLE;
SELECT public.t_ok('escrituras del tecnico asignado NO se auditan',
  (SELECT count(*) = 0 FROM public.auditoria_cambios WHERE tabla = ANY (public.t_tablas_pruebas())));

-- ─── Técnico B (no asignado a V1) ────────────────────────────
SET ROLE authenticated;
SELECT public.t_jwt('10000000-0000-0000-0000-0000000000b1');
SELECT public.t_todas_insert('otro tecnico no inserta en V1', 'f0000000-0000-0000-0000-000000000001', '42501');
SELECT public.t_todas_update('otro tecnico no edita V1', 'f0000000-0000-0000-0000-000000000001', 0);
SELECT public.t_ok('SELECT sin cambios: B ve las filas de A',
  (SELECT count(*) = 1 FROM public.conv_mediciones WHERE visita_id = 'f0000000-0000-0000-0000-000000000001'));

-- ─── Programador ─────────────────────────────────────────────
SELECT public.t_jwt('10000000-0000-0000-0000-0000000000d1');
SELECT public.t_todas_insert('programador no inserta pruebas', 'f0000000-0000-0000-0000-000000000001', '42501');
SELECT public.t_todas_update('programador no edita pruebas', 'f0000000-0000-0000-0000-000000000001', 0);
SELECT public.t_filas('programador sigue editando visitas',
  $$UPDATE public.visitas SET estado_visita = 'en_revision' WHERE id = 'f0000000-0000-0000-0000-000000000001'$$, 1);
SELECT public.t_filas('programador sigue escribiendo conv_informe_secciones',
  $$INSERT INTO public.conv_informe_secciones (visita_id, valor) VALUES ('f0000000-0000-0000-0000-000000000001', 1)$$, 1);
SELECT public.t_filas('programador sigue escribiendo conv_resultados_prueba',
  $$INSERT INTO public.conv_resultados_prueba (visita_id, valor) VALUES ('f0000000-0000-0000-0000-000000000001', 1)$$, 1);
SELECT public.t_filas('programador no hace DELETE fisico', 'DELETE FROM public.conv_mediciones', 0);
RESET ROLE;
SELECT public.t_ok('nada del programador quedo auditado en pruebas',
  (SELECT count(*) = 0 FROM public.auditoria_cambios WHERE tabla = ANY (public.t_tablas_pruebas())));

-- ─── Coordinador ─────────────────────────────────────────────
SET ROLE authenticated;
SELECT public.t_jwt('10000000-0000-0000-0000-0000000000c1');
SELECT public.t_todas_insert('coordinador inserta pruebas en V1', 'f0000000-0000-0000-0000-000000000001', NULL);
SELECT public.t_todas_update('coordinador edita pruebas en V1', 'f0000000-0000-0000-0000-000000000001', 2);
SELECT public.t_filas('coordinador sigue editando visitas',
  $$UPDATE public.visitas SET estado_visita = 'en_progreso' WHERE id = 'f0000000-0000-0000-0000-000000000001'$$, 1);
SELECT public.t_filas('coordinador sigue escribiendo conv_informe_secciones',
  $$UPDATE public.conv_informe_secciones SET valor = 2 WHERE visita_id = 'f0000000-0000-0000-0000-000000000001'$$, 1);
SELECT public.t_error('coordinador no mueve fila a visita inexistente',
  $$UPDATE public.conv_mediciones SET visita_id = '99999999-9999-9999-9999-999999999999'
    WHERE visita_id = 'f0000000-0000-0000-0000-000000000001'$$, '23503');
SELECT public.t_filas('coordinador sigue haciendo DELETE fisico',
  $$DELETE FROM public.conv_mediciones WHERE visita_id = 'f0000000-0000-0000-0000-000000000002'$$, 1);
RESET ROLE;
SELECT public.t_ok('escrituras del coordinador SI se auditan (INSERT x19 por tabla)',
  (SELECT count(*) = 19 FROM public.auditoria_cambios
    WHERE operacion = 'INSERT' AND usuario_nombre = 'Coord' AND tabla = ANY (public.t_tablas_pruebas())));
SELECT public.t_ok('UPDATE del coordinador auditado con antes/despues (2 filas por tabla = 38)',
  (SELECT count(*) = 38 FROM public.auditoria_cambios
    WHERE operacion = 'UPDATE' AND usuario_nombre = 'Coord' AND tabla = ANY (public.t_tablas_pruebas()))
  AND EXISTS (SELECT 1 FROM public.auditoria_cambios
    WHERE tabla = 'conv_mediciones' AND operacion = 'UPDATE' AND rol = 'authenticated'
      AND cambios -> 'valor' ->> 'antes' = '1' AND cambios -> 'valor' ->> 'despues' = '2'));
SELECT public.t_ok('DELETE del coordinador auditado',
  (SELECT count(*) = 1 FROM public.auditoria_cambios
    WHERE tabla = 'conv_mediciones' AND operacion = 'DELETE' AND usuario_nombre = 'Coord'));
SELECT public.t_ok('sin filas de auditoria de tablas fuera de alcance',
  (SELECT count(*) = 0 FROM public.auditoria_cambios WHERE tabla IN ('conv_informe_secciones', 'visitas')));

-- ─── El técnico asignado vuelve a escribir tras la intervención del coordinador ──
SET ROLE authenticated;
SELECT public.t_jwt('10000000-0000-0000-0000-0000000000a1');
SELECT public.t_todas_update('tecnico asignado sigue editando', 'f0000000-0000-0000-0000-000000000001', 2);
RESET ROLE;
SELECT public.t_ok('esa edicion del tecnico no agrego filas de auditoria',
  (SELECT count(*) = 19 + 38 + 1 FROM public.auditoria_cambios WHERE tabla = ANY (public.t_tablas_pruebas())));
