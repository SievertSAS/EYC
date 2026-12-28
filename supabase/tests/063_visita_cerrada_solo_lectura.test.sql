-- Prueba de la migración 063 sobre Postgres 16 con stubs mínimos (manual, no CI).
-- La ejecuta supabase/tests/run-063.sh. Los stubs replican el contrato de los
-- helpers reales (009/046) y de `visitas` (009/016/023); las permisivas de las
-- tablas de datos se simulan abiertas (USING true) para comprobar que la
-- RESTRICTIVE de la 063 bloquea por sí sola. Si esos contratos cambian, actualizar aquí.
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
GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;

CREATE TABLE public.usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_uid uuid UNIQUE, nombre text, cargo text NOT NULL, activo boolean NOT NULL DEFAULT true
);
CREATE TABLE public.visitas (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tecnico_id             uuid REFERENCES public.usuarios(id),
  estado_visita          text NOT NULL DEFAULT 'en_progreso',
  temperatura_c          numeric(6,2),
  observaciones          text,
  observaciones_revision text,
  devuelto_en            timestamptz,
  sync_status            text NOT NULL DEFAULT 'synced',
  last_modified          timestamptz NOT NULL DEFAULT now(),
  creado_en              timestamptz NOT NULL DEFAULT now(),
  deleted_at             timestamptz
);
-- 016: estampa last_modified en cada escritura (corre junto al trigger de la 063).
CREATE FUNCTION public.update_last_modified() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN NEW.last_modified = now(); RETURN NEW; END $$;
CREATE TRIGGER trg_visitas_modified BEFORE INSERT OR UPDATE ON public.visitas
  FOR EACH ROW EXECUTE FUNCTION public.update_last_modified();

CREATE FUNCTION public.get_usuario_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT id FROM public.usuarios WHERE auth_uid = auth.uid() $$;
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT EXISTS (SELECT 1 FROM public.usuarios WHERE auth_uid = auth.uid() AND cargo IN ('coordinador', 'programador')) $$;
CREATE FUNCTION public.is_coordinador() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT EXISTS (SELECT 1 FROM public.usuarios WHERE auth_uid = auth.uid() AND activo AND cargo = 'coordinador') $$;

-- Tablas de datos de la visita que la 063 cubre (las heredadas son opcionales:
-- `elementos_proteccion` NO se crea aquí para probar que la 063 la omite).
CREATE FUNCTION public.t_tablas_datos() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY[
    'conv_mediciones', 'conv_levantamiento_setup', 'conv_inspeccion_items',
    'conv_elementos_proteccion', 'conv_raysafe_setup', 'conv_raysafe_mediciones',
    'conv_cae_setup', 'conv_cae_mediciones', 'conv_ddi_mediciones',
    'conv_cassette_inspeccion', 'conv_uniformidad_cr', 'conv_colimacion',
    'conv_uniformidad_detector', 'conv_resolucion', 'conv_bajo_contraste',
    'conv_mtf', 'conv_evidencias', 'conv_informe_secciones', 'conv_resultados_prueba',
    'peri_colimacion', 'peri_procesamiento',
    'grupo_resultados', 'prueba_resultados', 'mediciones_radiometricas', 'evidencias'
  ] $$;
-- Fuera de alcance: informes/versiones y maestras compartidas.
CREATE FUNCTION public.t_tablas_libres() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['informes', 'informe_versiones', 'equipos', 'tubos', 'ubicaciones_rx',
               'clientes', 'sedes', 'contactos', 'conv_equipo_valores_base', 'peri_valores_base'] $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY public.t_tablas_datos() || ARRAY['informes', 'informe_versiones'] LOOP
    EXECUTE format('CREATE TABLE public.%I (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      visita_id uuid NOT NULL REFERENCES public.visitas(id) ON DELETE CASCADE,
      valor int, sync_status text, last_modified timestamptz DEFAULT now(), deleted_at timestamptz)', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['equipos', 'tubos', 'ubicaciones_rx', 'clientes', 'sedes', 'contactos',
                           'conv_equipo_valores_base', 'peri_valores_base'] LOOP
    EXECUTE format('CREATE TABLE public.%I (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), valor int)', t);
  END LOOP;
  FOREACH t IN ARRAY public.t_tablas_datos() || public.t_tablas_libres() LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('CREATE POLICY "abierta" ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;

ALTER TABLE public.visitas ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.visitas TO authenticated;
GRANT SELECT ON public.usuarios TO authenticated;
CREATE POLICY "Lectura autenticada" ON public.visitas FOR SELECT TO authenticated USING (true);
CREATE POLICY "Insertar visitas" ON public.visitas FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Actualizar visitas" ON public.visitas FOR UPDATE TO authenticated
  USING (tecnico_id = public.get_usuario_id() OR public.is_admin());
CREATE POLICY visitas_coordinador_delete ON public.visitas FOR DELETE TO authenticated
  USING (public.is_coordinador());

-- ─── Aplicar 063 (dos veces: idempotencia) ───────────────────
\i /work/063.sql
\i /work/063.sql

-- ─── Ayudantes de aserción ───────────────────────────────────
CREATE FUNCTION public.t_ok(nombre text, cond boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', nombre; END IF;
  RAISE NOTICE 'PASS: %', nombre;
END $$;
CREATE FUNCTION public.t_error(nombre text, stmt text, estado text, mensaje text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE stmt;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = estado AND (mensaje IS NULL OR SQLERRM = mensaje) THEN
      RAISE NOTICE 'PASS: %', nombre; RETURN;
    END IF;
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
-- Aplica la plantilla (%1$I = tabla, %2$L = visita) en todas las tablas de datos.
-- estado NULL: debe afectar `filas` filas; si no: debe fallar con ese SQLSTATE.
CREATE FUNCTION public.t_todas(nombre text, plantilla text, visita uuid, filas int, estado text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY public.t_tablas_datos() LOOP
    IF estado IS NULL THEN
      PERFORM public.t_filas(nombre || ' / ' || t, format(plantilla, t, visita), filas);
    ELSE
      PERFORM public.t_error(nombre || ' / ' || t, format(plantilla, t, visita), estado);
    END IF;
  END LOOP;
END $$;
CREATE FUNCTION public.t_jwt(uid uuid) RETURNS void LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claims',
     CASE WHEN uid IS NULL THEN '' ELSE json_build_object('sub', uid, 'role', 'authenticated')::text END, false) $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- ─── Datos ───────────────────────────────────────────────────
-- tec: técnico asignado a TODAS las visitas (el caso más fuerte: él sí podía escribir).
INSERT INTO public.usuarios (id, auth_uid, nombre, cargo) VALUES
  ('00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'Tec', 'tecnico'),
  ('00000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 'Coord', 'coordinador'),
  ('00000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1', 'Prog', 'programador');
-- VA*: aprobadas · VE*: enviadas · VP: en progreso · VR: en revisión · VD: aprobada y borrada
INSERT INTO public.visitas (id, tecnico_id, estado_visita, temperatura_c, deleted_at) VALUES
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'aprobada', 20, NULL),
  ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'aprobada', 20, NULL),
  ('a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a1', 'aprobada', 20, NULL),
  ('e0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'enviada', 20, NULL),
  ('e0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'enviada', 20, NULL),
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'en_progreso', 20, NULL),
  ('c0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'en_revision', 20, NULL),
  ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'aprobada', 20, now());
-- Una fila por tabla de datos en VA1, VE1 y VP (siembra como superusuario, sin JWT).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY public.t_tablas_datos() || ARRAY['informes', 'informe_versiones'] LOOP
    EXECUTE format('INSERT INTO public.%I (visita_id, valor) VALUES
      (''a0000000-0000-0000-0000-000000000001'', 1),
      (''e0000000-0000-0000-0000-000000000001'', 1),
      (''b0000000-0000-0000-0000-000000000001'', 1),
      (''d0000000-0000-0000-0000-000000000001'', 1)', t);
  END LOOP;
END $$;
INSERT INTO public.equipos (valor) VALUES (1);
INSERT INTO public.conv_equipo_valores_base (valor) VALUES (1);
INSERT INTO public.peri_valores_base (valor) VALUES (1);

-- ─── Catálogo ────────────────────────────────────────────────
SELECT public.t_ok('helper visita_cerrada existe y es SECURITY DEFINER',
  EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'visita_cerrada' AND prosecdef));
SELECT public.t_ok('3 restrictivas (insert/update/delete) en cada tabla de datos presente',
  (SELECT count(*) = 3 * cardinality(public.t_tablas_datos()) FROM pg_policies
    WHERE schemaname = 'public' AND permissive = 'RESTRICTIVE'
      AND policyname LIKE '%\_visita\_cerrada\_%' AND tablename = ANY (public.t_tablas_datos())));
SELECT public.t_ok('ninguna restrictiva de la 063 en informes ni maestras',
  NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
    AND policyname LIKE '%\_visita\_cerrada\_%' AND tablename = ANY (public.t_tablas_libres())));
SELECT public.t_ok('elementos_proteccion (heredada ausente) se omite sin error',
  to_regclass('public.elementos_proteccion') IS NULL);
SELECT public.t_ok('trigger de visitas cerradas instalado (UPDATE y DELETE)',
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_visita_cerrada_solo_transiciones' AND NOT tgisinternal));
SELECT public.t_ok('visita_cerrada: aprobada y enviada sí; en progreso, en revisión y borrada no',
  public.visita_cerrada('a0000000-0000-0000-0000-000000000001')
  AND public.visita_cerrada('e0000000-0000-0000-0000-000000000001')
  AND NOT public.visita_cerrada('b0000000-0000-0000-0000-000000000001')
  AND NOT public.visita_cerrada('c0000000-0000-0000-0000-000000000001')
  AND NOT public.visita_cerrada('d0000000-0000-0000-0000-000000000001')
  AND NOT public.visita_cerrada('99999999-9999-9999-9999-999999999999'));

-- ─── Datos de la visita: nadie escribe con la visita cerrada ─
CREATE FUNCTION public.t_datos_por_rol(rol text, uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.t_jwt(uid);
  PERFORM public.t_todas(rol || ' no inserta en visita aprobada',
    'INSERT INTO public.%1$I (visita_id, valor) VALUES (%2$L, 2)', 'a0000000-0000-0000-0000-000000000001', 1, '42501');
  PERFORM public.t_todas(rol || ' no inserta en visita enviada',
    'INSERT INTO public.%1$I (visita_id, valor) VALUES (%2$L, 2)', 'e0000000-0000-0000-0000-000000000001', 1, '42501');
  PERFORM public.t_todas(rol || ' no edita en visita aprobada (0 filas)',
    'UPDATE public.%1$I SET valor = valor + 1 WHERE visita_id = %2$L', 'a0000000-0000-0000-0000-000000000001', 0, NULL);
  PERFORM public.t_todas(rol || ' no hace borrado suave en visita enviada (0 filas)',
    'UPDATE public.%1$I SET deleted_at = now() WHERE visita_id = %2$L', 'e0000000-0000-0000-0000-000000000001', 0, NULL);
  PERFORM public.t_todas(rol || ' no hace DELETE fisico en visita aprobada (0 filas)',
    'DELETE FROM public.%1$I WHERE visita_id = %2$L', 'a0000000-0000-0000-0000-000000000001', 0, NULL);
  PERFORM public.t_todas(rol || ' no hace upsert sobre fila existente de visita aprobada',
    'INSERT INTO public.%1$I (id, visita_id, valor)
       SELECT id, visita_id, 9 FROM public.%1$I WHERE visita_id = %2$L
     ON CONFLICT (id) DO UPDATE SET valor = EXCLUDED.valor', 'a0000000-0000-0000-0000-000000000001', 1, '42501');
  PERFORM public.t_todas(rol || ' no mueve una fila de la visita abierta a la aprobada',
    'UPDATE public.%1$I SET visita_id = ''a0000000-0000-0000-0000-000000000001'' WHERE visita_id = %2$L',
    'b0000000-0000-0000-0000-000000000001', 1, '42501');
  PERFORM public.t_todas(rol || ' inserta en visita en progreso',
    'INSERT INTO public.%1$I (visita_id, valor) VALUES (%2$L, 2)', 'b0000000-0000-0000-0000-000000000001', 1, NULL);
  PERFORM public.t_todas(rol || ' edita en visita en progreso',
    'UPDATE public.%1$I SET valor = 3 WHERE visita_id = %2$L AND valor = 2', 'b0000000-0000-0000-0000-000000000001', 1, NULL);
  PERFORM public.t_todas(rol || ' borra su fila nueva en visita en progreso',
    'DELETE FROM public.%1$I WHERE visita_id = %2$L AND valor = 3', 'b0000000-0000-0000-0000-000000000001', 1, NULL);
  PERFORM public.t_todas(rol || ' edita datos de una visita aprobada pero borrada (descartada)',
    'UPDATE public.%1$I SET valor = valor WHERE visita_id = %2$L', 'd0000000-0000-0000-0000-000000000001', 1, NULL);
END $$;
SET ROLE authenticated;
SELECT public.t_datos_por_rol('tecnico asignado', '10000000-0000-0000-0000-0000000000a1');
SELECT public.t_datos_por_rol('coordinador', '10000000-0000-0000-0000-0000000000c1');
SELECT public.t_datos_por_rol('programador', '10000000-0000-0000-0000-0000000000d1');
RESET ROLE;
SELECT public.t_ok('las filas de las visitas cerradas siguen intactas',
  (SELECT count(*) = 1 AND min(valor) = 1 AND bool_and(deleted_at IS NULL)
     FROM public.conv_mediciones WHERE visita_id = 'a0000000-0000-0000-0000-000000000001')
  AND (SELECT count(*) = 1 AND min(valor) = 1 AND bool_and(deleted_at IS NULL)
     FROM public.conv_mediciones WHERE visita_id = 'e0000000-0000-0000-0000-000000000001'));

-- ─── Informes y maestras: sin cambios tras aprobar ───────────
SET ROLE authenticated;
SELECT public.t_jwt('10000000-0000-0000-0000-0000000000c1');
SELECT public.t_filas('coordinador inserta informe_versiones de visita aprobada',
  $$INSERT INTO public.informe_versiones (visita_id, valor) VALUES ('a0000000-0000-0000-0000-000000000001', 2)$$, 1);
SELECT public.t_filas('coordinador actualiza informes de visita enviada',
  $$UPDATE public.informes SET valor = 3 WHERE visita_id = 'e0000000-0000-0000-0000-000000000001'$$, 1);
SELECT public.t_filas('maestras: equipos editable', 'UPDATE public.equipos SET valor = 2', 1);
SELECT public.t_filas('maestras: conv_equipo_valores_base editable', 'UPDATE public.conv_equipo_valores_base SET valor = 2', 1);
SELECT public.t_filas('maestras: peri_valores_base editable', 'UPDATE public.peri_valores_base SET valor = 2', 1);

-- ─── visitas: solo transiciones con la visita cerrada ────────
SELECT public.t_error('coordinador no cambia otra columna de visita aprobada',
  $$UPDATE public.visitas SET temperatura_c = 21 WHERE id = 'a0000000-0000-0000-0000-000000000001'$$,
  '42501', 'visita_cerrada');
SELECT public.t_error('coordinador no cambia observaciones_revision sin transición',
  $$UPDATE public.visitas SET observaciones_revision = 'x' WHERE id = 'a0000000-0000-0000-0000-000000000001'$$,
  '42501', 'visita_cerrada');
SELECT public.t_error('coordinador no hace borrado suave de visita enviada',
  $$UPDATE public.visitas SET deleted_at = now() WHERE id = 'e0000000-0000-0000-0000-000000000001'$$,
  '42501', 'visita_cerrada');
SELECT public.t_error('coordinador no borra fisicamente una visita aprobada',
  $$DELETE FROM public.visitas WHERE id = 'a0000000-0000-0000-0000-000000000001'$$, '42501', 'visita_cerrada');
SELECT public.t_error('transición a un estado no previsto (aprobada → en_revision) rechazada',
  $$UPDATE public.visitas SET estado_visita = 'en_revision' WHERE id = 'a0000000-0000-0000-0000-000000000001'$$,
  '42501', 'visita_cerrada');
SELECT public.t_error('transición válida pero con otra columna cambiada rechazada',
  $$UPDATE public.visitas SET estado_visita = 'enviada', temperatura_c = 22
    WHERE id = 'a0000000-0000-0000-0000-000000000001'$$, '42501', 'visita_cerrada');
SELECT public.t_filas('cambio solo de metadatos de sync en visita cerrada pasa',
  $$UPDATE public.visitas SET sync_status = 'pending' WHERE id = 'a0000000-0000-0000-0000-000000000001'$$, 1);
SELECT public.t_filas('upsert de fila completa sin cambios (cliente viejo) pasa',
  $$INSERT INTO public.visitas (id, tecnico_id, estado_visita, temperatura_c)
    VALUES ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'aprobada', 20)
    ON CONFLICT (id) DO UPDATE SET tecnico_id = EXCLUDED.tecnico_id,
      estado_visita = EXCLUDED.estado_visita, temperatura_c = EXCLUDED.temperatura_c$$, 1);
SELECT public.t_filas('reabrir (coordinador): estado + observaciones + devuelto_en',
  $$UPDATE public.visitas SET estado_visita = 'en_progreso', observaciones_revision = 'corregir kV',
      devuelto_en = now() WHERE id = 'a0000000-0000-0000-0000-000000000002'$$, 1);

SELECT public.t_jwt('10000000-0000-0000-0000-0000000000d1');
SELECT public.t_error('programador no puede reabrir (aprobada → en_progreso)',
  $$UPDATE public.visitas SET estado_visita = 'en_progreso' WHERE id = 'a0000000-0000-0000-0000-000000000003'$$,
  '42501', 'visita_cerrada');
SELECT public.t_filas('marcar enviado (programador): upsert de fila completa con estado nuevo',
  $$INSERT INTO public.visitas (id, tecnico_id, estado_visita, temperatura_c)
    VALUES ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'enviada', 20)
    ON CONFLICT (id) DO UPDATE SET tecnico_id = EXCLUDED.tecnico_id,
      estado_visita = EXCLUDED.estado_visita, temperatura_c = EXCLUDED.temperatura_c$$, 1);
SELECT public.t_filas('solicitar ajustes (programador): enviada → en_progreso con motivo',
  $$UPDATE public.visitas SET estado_visita = 'en_progreso', observaciones_revision = 'cliente pide ajuste',
      devuelto_en = now() WHERE id = 'e0000000-0000-0000-0000-000000000002'$$, 1);

SELECT public.t_jwt('10000000-0000-0000-0000-0000000000a1');
SELECT public.t_error('tecnico asignado no puede marcar enviada',
  $$UPDATE public.visitas SET estado_visita = 'enviada' WHERE id = 'a0000000-0000-0000-0000-000000000003'$$,
  '42501', 'visita_cerrada');
SELECT public.t_error('tecnico asignado no puede reabrir',
  $$UPDATE public.visitas SET estado_visita = 'en_progreso' WHERE id = 'a0000000-0000-0000-0000-000000000003'$$,
  '42501', 'visita_cerrada');
SELECT public.t_filas('visita en progreso: el tecnico edita cualquier columna',
  $$UPDATE public.visitas SET temperatura_c = 25, observaciones = 'ok'
    WHERE id = 'b0000000-0000-0000-0000-000000000001'$$, 1);
SELECT public.t_filas('aprobar (en_revision → aprobada) con otras columnas: OLD abierta, pasa',
  $$UPDATE public.visitas SET estado_visita = 'aprobada', temperatura_c = 26
    WHERE id = 'c0000000-0000-0000-0000-000000000001'$$, 1);
SELECT public.t_todas('tras reabrir, el tecnico vuelve a escribir datos',
  'INSERT INTO public.%1$I (visita_id, valor) VALUES (%2$L, 5)', 'a0000000-0000-0000-0000-000000000002', 1, NULL);
RESET ROLE;

SELECT public.t_ok('estados finales: VA1 enviada, VA2 y VE2 en progreso, VA3 aprobada, VR aprobada',
  (SELECT estado_visita FROM public.visitas WHERE id = 'a0000000-0000-0000-0000-000000000001') = 'enviada'
  AND (SELECT estado_visita FROM public.visitas WHERE id = 'a0000000-0000-0000-0000-000000000002') = 'en_progreso'
  AND (SELECT estado_visita FROM public.visitas WHERE id = 'e0000000-0000-0000-0000-000000000002') = 'en_progreso'
  AND (SELECT estado_visita FROM public.visitas WHERE id = 'a0000000-0000-0000-0000-000000000003') = 'aprobada'
  AND (SELECT estado_visita FROM public.visitas WHERE id = 'c0000000-0000-0000-0000-000000000001') = 'aprobada');
SELECT public.t_ok('VA1 conserva su temperatura (ningún cambio colado)',
  (SELECT temperatura_c FROM public.visitas WHERE id = 'a0000000-0000-0000-0000-000000000001') = 20);

-- ─── SQL Editor / mantenimiento (sin auth.uid): sin cambios ──
SELECT public.t_jwt(NULL);
SELECT public.t_filas('mantenimiento edita una visita cerrada',
  $$UPDATE public.visitas SET temperatura_c = 30 WHERE id = 'a0000000-0000-0000-0000-000000000003'$$, 1);
SELECT public.t_filas('mantenimiento edita datos de una visita cerrada',
  $$UPDATE public.conv_mediciones SET valor = 7 WHERE visita_id = 'e0000000-0000-0000-0000-000000000001'$$, 1);
SELECT public.t_filas('mantenimiento borra una visita cerrada',
  $$DELETE FROM public.visitas WHERE id = 'a0000000-0000-0000-0000-000000000003'$$, 1);
