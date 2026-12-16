-- Prueba de la migración 058 sobre Postgres 16 con stubs mínimos (manual, no CI).
-- La ejecuta supabase/tests/run-058.sh. Los stubs replican el contrato de los
-- helpers reales (002/004/009/046/048); si esos cambian, actualizar aquí.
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
  auth_uid uuid UNIQUE, cargo text NOT NULL, activo boolean NOT NULL DEFAULT true
);
CREATE TABLE public.equipos (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE public.visitas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  equipo_id uuid REFERENCES public.equipos(id), tecnico_id uuid REFERENCES public.usuarios(id)
);
GRANT SELECT ON public.usuarios, public.equipos, public.visitas TO authenticated;

CREATE FUNCTION public.get_usuario_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT id FROM public.usuarios WHERE auth_uid = auth.uid() $$;
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT EXISTS (SELECT 1 FROM public.usuarios WHERE auth_uid = auth.uid() AND cargo IN ('coordinador', 'programador')) $$;
CREATE FUNCTION public.is_coordinador() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT EXISTS (SELECT 1 FROM public.usuarios WHERE auth_uid = auth.uid() AND activo AND cargo = 'coordinador') $$;
CREATE FUNCTION public.cargo_actual() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT cargo FROM public.usuarios WHERE auth_uid = auth.uid() AND activo $$;
CREATE FUNCTION public.tiene_cargo(p_cargos text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT COALESCE(public.cargo_actual() = ANY (p_cargos), false) $$;
CREATE FUNCTION public.tecnico_asignado_equipo(p_equipo uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT public.tiene_cargo(ARRAY['tecnico']) AND EXISTS (
     SELECT 1 FROM public.visitas v WHERE v.equipo_id = p_equipo AND v.tecnico_id = public.get_usuario_id()) $$;
CREATE FUNCTION public.update_last_modified() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN NEW.last_modified = NOW(); RETURN NEW; END $$;

-- ─── Aplicar 058 dos veces (idempotencia) ────────────────────
\i /work/058.sql
\i /work/058.sql

-- ─── Ayudantes de aserción ───────────────────────────────────
CREATE FUNCTION public.t_ok(nombre text, cond boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', nombre; END IF;
  RAISE NOTICE 'PASS: %', nombre;
END $$;
-- La sentencia debe fallar con ese SQLSTATE.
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
-- La sentencia debe afectar exactamente n filas (RLS silencia UPDATE/DELETE: 0 filas).
CREATE FUNCTION public.t_filas(nombre text, stmt text, n int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c int;
BEGIN
  EXECUTE stmt;
  GET DIAGNOSTICS c = ROW_COUNT;
  IF c <> n THEN RAISE EXCEPTION 'FAIL: % (% filas, esperadas %)', nombre, c, n; END IF;
  RAISE NOTICE 'PASS: %', nombre;
END $$;
CREATE FUNCTION public.t_jwt(uid uuid) RETURNS void LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claims',
     json_build_object('sub', uid, 'role', 'authenticated')::text, false) $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- ─── Datos ───────────────────────────────────────────────────
-- tec_a: visita V1 en E1. tec_b: visita V2 en E1 y V3 en E2. coord y prog: sin visitas.
INSERT INTO public.usuarios (id, auth_uid, cargo) VALUES
  ('00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'tecnico'),
  ('00000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1', 'tecnico'),
  ('00000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 'coordinador'),
  ('00000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1', 'programador');
INSERT INTO public.equipos (id) VALUES
  ('e0000000-0000-0000-0000-000000000001'), ('e0000000-0000-0000-0000-000000000002');
INSERT INTO public.visitas (id, equipo_id, tecnico_id) VALUES
  ('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1'),
  ('f0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1'),
  ('f0000000-0000-0000-0000-000000000003', 'e0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1');

-- ─── Restricciones (superusuario) ────────────────────────────
SELECT public.t_filas('CHECK acepta No_aplica',
  $$INSERT INTO public.peri_procesamiento (visita_id, resultado)
    VALUES ('f0000000-0000-0000-0000-000000000003', 'No_aplica')$$, 1);
SELECT public.t_error('CHECK rechaza Otro',
  $$INSERT INTO public.peri_procesamiento (visita_id, resultado)
    VALUES ('f0000000-0000-0000-0000-000000000002', 'Otro')$$, '23514');
SELECT public.t_error('UNIQUE visita_id en peri_procesamiento',
  $$INSERT INTO public.peri_procesamiento (visita_id)
    VALUES ('f0000000-0000-0000-0000-000000000003')$$, '23505');
INSERT INTO public.peri_colimacion (visita_id, last_modified)
  VALUES ('f0000000-0000-0000-0000-000000000003', '2000-01-01');
SELECT public.t_error('UNIQUE visita_id en peri_colimacion',
  $$INSERT INTO public.peri_colimacion (visita_id)
    VALUES ('f0000000-0000-0000-0000-000000000003')$$, '23505');
SELECT public.t_ok('trigger: INSERT ignora last_modified del cliente',
  (SELECT last_modified > '2020-01-01' FROM public.peri_colimacion
    WHERE visita_id = 'f0000000-0000-0000-0000-000000000003'));
UPDATE public.peri_colimacion SET last_modified = '2000-01-01' WHERE true;
UPDATE public.peri_colimacion SET tecnica_kv = 70 WHERE true;
SELECT public.t_ok('trigger: UPDATE avanza last_modified',
  (SELECT last_modified > '2020-01-01' FROM public.peri_colimacion
    WHERE visita_id = 'f0000000-0000-0000-0000-000000000003'));
INSERT INTO public.peri_valores_base (equipo_id, kerma_base_mgy)
  VALUES ('e0000000-0000-0000-0000-000000000002', 1.0);
SELECT public.t_error('UNIQUE equipo_id en peri_valores_base',
  $$INSERT INTO public.peri_valores_base (equipo_id)
    VALUES ('e0000000-0000-0000-0000-000000000002')$$, '23505');
DELETE FROM public.peri_colimacion; DELETE FROM public.peri_procesamiento; DELETE FROM public.peri_valores_base;

-- ─── RLS: técnico A (dueño de V1; asignado a E1, no a E2) ────
SET ROLE authenticated;
SELECT public.t_jwt('10000000-0000-0000-0000-0000000000a1');
SELECT public.t_filas('tecnico inserta colimacion en su visita',
  $$INSERT INTO public.peri_colimacion (visita_id) VALUES ('f0000000-0000-0000-0000-000000000001')$$, 1);
SELECT public.t_error('tecnico no inserta colimacion en visita ajena',
  $$INSERT INTO public.peri_colimacion (visita_id) VALUES ('f0000000-0000-0000-0000-000000000002')$$, '42501');
SELECT public.t_error('tecnico no inserta procesamiento en visita ajena',
  $$INSERT INTO public.peri_procesamiento (visita_id) VALUES ('f0000000-0000-0000-0000-000000000002')$$, '42501');
SELECT public.t_filas('tecnico inserta procesamiento en su visita',
  $$INSERT INTO public.peri_procesamiento (visita_id, resultado) VALUES ('f0000000-0000-0000-0000-000000000001', 'Visible')$$, 1);
SELECT public.t_filas('tecnico crea el valor base de su equipo',
  $$INSERT INTO public.peri_valores_base (equipo_id, kerma_base_mgy, tecnica_kv)
    VALUES ('e0000000-0000-0000-0000-000000000001', 1.5, 70)$$, 1);
SELECT public.t_error('tecnico no crea valor base de equipo no asignado',
  $$INSERT INTO public.peri_valores_base (equipo_id) VALUES ('e0000000-0000-0000-0000-000000000002')$$, '42501');
SELECT public.t_filas('re-push idempotente del valor base (mismos valores)',
  $$UPDATE public.peri_valores_base SET kerma_base_mgy = 1.5, tecnica_kv = 70
    WHERE equipo_id = 'e0000000-0000-0000-0000-000000000001'$$, 1);
SELECT public.t_error('tecnico no reinicia el valor base',
  $$UPDATE public.peri_valores_base SET kerma_base_mgy = 9
    WHERE equipo_id = 'e0000000-0000-0000-0000-000000000001'$$, '42501');
SELECT public.t_error('tecnico no borra suave el valor base',
  $$UPDATE public.peri_valores_base SET deleted_at = now()
    WHERE equipo_id = 'e0000000-0000-0000-0000-000000000001'$$, '42501');
SELECT public.t_filas('tecnico no hace DELETE fisico en colimacion', 'DELETE FROM public.peri_colimacion', 0);
SELECT public.t_filas('tecnico no hace DELETE fisico en procesamiento', 'DELETE FROM public.peri_procesamiento', 0);
SELECT public.t_filas('tecnico no hace DELETE fisico en valores_base', 'DELETE FROM public.peri_valores_base', 0);

-- ─── RLS: técnico B (ajeno a V1) ─────────────────────────────
SELECT public.t_jwt('10000000-0000-0000-0000-0000000000b1');
SELECT public.t_ok('lectura autenticada: B ve la fila de A',
  (SELECT count(*) = 1 FROM public.peri_colimacion WHERE visita_id = 'f0000000-0000-0000-0000-000000000001'));
SELECT public.t_filas('B no edita la colimacion de A',
  $$UPDATE public.peri_colimacion SET tecnica_kv = 1 WHERE visita_id = 'f0000000-0000-0000-0000-000000000001'$$, 0);
SELECT public.t_error('B (asignado a E1) no reinicia el valor base creado por A',
  $$UPDATE public.peri_valores_base SET kerma_base_mgy = 9
    WHERE equipo_id = 'e0000000-0000-0000-0000-000000000001'$$, '42501');

-- ─── RLS: admin no coordinador (programador) ─────────────────
SELECT public.t_jwt('10000000-0000-0000-0000-0000000000d1');
SELECT public.t_filas('admin inserta en visita ajena',
  $$INSERT INTO public.peri_colimacion (visita_id) VALUES ('f0000000-0000-0000-0000-000000000002')$$, 1);
SELECT public.t_filas('admin edita la colimacion de A',
  $$UPDATE public.peri_colimacion SET tecnica_kv = 65 WHERE visita_id = 'f0000000-0000-0000-0000-000000000001'$$, 1);
SELECT public.t_error('admin no coordinador no reinicia el valor base',
  $$UPDATE public.peri_valores_base SET kerma_base_mgy = 9
    WHERE equipo_id = 'e0000000-0000-0000-0000-000000000001'$$, '42501');
SELECT public.t_filas('admin no coordinador no hace DELETE fisico (RESTRICTIVE)', 'DELETE FROM public.peri_colimacion', 0);

-- ─── Coordinador ─────────────────────────────────────────────
SELECT public.t_jwt('10000000-0000-0000-0000-0000000000c1');
SELECT public.t_filas('coordinador reinicia el valor base',
  $$UPDATE public.peri_valores_base SET kerma_base_mgy = 2.5, tecnica_kv = 80
    WHERE equipo_id = 'e0000000-0000-0000-0000-000000000001'$$, 1);
SELECT public.t_filas('coordinador borra suave el valor base',
  $$UPDATE public.peri_valores_base SET deleted_at = now()
    WHERE equipo_id = 'e0000000-0000-0000-0000-000000000001'$$, 1);
SELECT public.t_filas('coordinador hace DELETE fisico en colimacion', 'DELETE FROM public.peri_colimacion', 2);
SELECT public.t_filas('coordinador hace DELETE fisico en procesamiento', 'DELETE FROM public.peri_procesamiento', 1);
SELECT public.t_filas('coordinador hace DELETE fisico en valores_base', 'DELETE FROM public.peri_valores_base', 1);
RESET ROLE;

-- ─── Catálogo: sin auditoría ni políticas _auth_* ────────────
SELECT public.t_ok('sin triggers de auditoria en peri_*',
  NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE NOT t.tgisinternal
    AND t.tgrelid IN ('public.peri_colimacion'::regclass, 'public.peri_procesamiento'::regclass,
                      'public.peri_valores_base'::regclass)
    AND t.tgname !~ '(_modified|solo_coordinador)$'));
SELECT public.t_ok('sin politicas _auth_* en peri_*',
  NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename LIKE 'peri\_%' AND policyname LIKE '%\_auth\_%'));
SELECT public.t_ok('3 politicas RESTRICTIVE de DELETE',
  (SELECT count(*) = 3 FROM pg_policies WHERE tablename LIKE 'peri\_%'
     AND policyname LIKE '%delete\_solo\_coordinador' AND permissive = 'RESTRICTIVE'));
