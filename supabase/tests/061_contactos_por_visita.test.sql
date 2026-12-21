-- Prueba de la migración 061 sobre Postgres 16 con stubs mínimos (manual, no CI).
-- La ejecuta supabase/tests/run-061.sh. Los stubs replican el contrato de las
-- tablas, helpers y políticas reales (009/023/048); si esos cambian, actualizar aquí.
--
-- Regla que replica el backfill (igual que `contactoPorCargoLegacy` de la app,
-- src/lib/contactos/contactos-visita.ts): por cada visita, el contacto NO borrado
-- del cliente de su solicitud con ese cargo y el MENOR id.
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
CREATE TABLE public.clientes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nombre_cliente text);
CREATE TABLE public.solicitudes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES public.clientes(id)
);
CREATE TABLE public.contactos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  nombre text NOT NULL,
  cargo text,
  para_programar boolean NOT NULL DEFAULT false,
  creado_en timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE TABLE public.visitas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitud_id uuid NOT NULL REFERENCES public.solicitudes(id),
  tecnico_id uuid REFERENCES public.usuarios(id),
  estado_visita text NOT NULL DEFAULT 'asignada',
  last_modified timestamptz NOT NULL DEFAULT now()
);

-- Trigger real de la 001: todo UPDATE de visitas toca last_modified.
CREATE FUNCTION public.update_last_modified() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.last_modified = now(); RETURN NEW; END $$;
CREATE TRIGGER trg_visitas_modified BEFORE UPDATE ON public.visitas
  FOR EACH ROW EXECUTE FUNCTION public.update_last_modified();

-- Helpers (009 / 048).
CREATE FUNCTION public.get_usuario_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT id FROM public.usuarios WHERE auth_uid = auth.uid() $$;
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT EXISTS (SELECT 1 FROM public.usuarios WHERE auth_uid = auth.uid() AND cargo IN ('coordinador', 'programador')) $$;
CREATE FUNCTION public.cargo_actual() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT cargo FROM public.usuarios WHERE auth_uid = auth.uid() AND activo $$;
CREATE FUNCTION public.tiene_cargo(p_cargos text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
$$ SELECT COALESCE(public.cargo_actual() = ANY (p_cargos), false) $$;
CREATE FUNCTION public.tecnico_asignado_cliente(p_cliente uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT public.tiene_cargo(ARRAY['tecnico']) AND EXISTS (
    SELECT 1 FROM public.visitas v
    JOIN public.solicitudes s ON s.id = v.solicitud_id
    WHERE s.cliente_id = p_cliente AND v.tecnico_id = public.get_usuario_id()
  ) $$;

-- Políticas de producción: visitas (009) y contactos (009 "Escritura admin" + 048).
ALTER TABLE public.visitas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contactos ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.visitas, public.contactos TO authenticated;
GRANT SELECT ON public.usuarios, public.solicitudes, public.clientes TO authenticated;
CREATE POLICY "Lectura visitas" ON public.visitas FOR SELECT TO authenticated USING (true);
CREATE POLICY "Insertar visitas" ON public.visitas FOR INSERT TO authenticated
  WITH CHECK (tecnico_id = public.get_usuario_id() OR public.is_admin());
CREATE POLICY "Actualizar visitas" ON public.visitas FOR UPDATE TO authenticated
  USING (tecnico_id = public.get_usuario_id() OR public.is_admin());
CREATE POLICY "Lectura autenticada" ON public.contactos FOR SELECT TO authenticated USING (true);
CREATE POLICY "Escritura admin" ON public.contactos FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "contactos_escritura_rol_insert" ON public.contactos FOR INSERT TO authenticated
  WITH CHECK (public.tiene_cargo(ARRAY['comercial']) OR public.tecnico_asignado_cliente(cliente_id));
CREATE POLICY "contactos_escritura_rol_update" ON public.contactos FOR UPDATE TO authenticated
  USING (public.tiene_cargo(ARRAY['comercial']) OR public.tecnico_asignado_cliente(cliente_id))
  WITH CHECK (public.tiene_cargo(ARRAY['comercial']) OR public.tecnico_asignado_cliente(cliente_id));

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
CREATE FUNCTION public.t_jwt(uid uuid) RETURNS void LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claims',
     json_build_object('sub', uid, 'role', 'authenticated')::text, false) $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- ─── 0. Orden de uuid = orden del texto en minúsculas ────────
-- La app (Dexie/IndexedDB) ordena los ids como texto; el backfill ordena uuid.
-- Si coinciden, "el menor id" es el mismo contacto en ambos lados.
SELECT public.t_ok('el orden de uuid coincide con el del texto hexadecimal en minúsculas',
  (SELECT array_agg(u ORDER BY u) = array_agg(u ORDER BY u::text COLLATE "C")
     FROM (SELECT gen_random_uuid() AS u FROM generate_series(1, 5000)) s));
SELECT public.t_ok('uuid::text sale en minúsculas',
  (SELECT 'C0000000-0000-0000-0000-00000000000A'::uuid::text = 'c0000000-0000-0000-0000-00000000000a'));

-- ─── Datos ───────────────────────────────────────────────────
-- tec_a: dueño de V1 y V2 (cliente C1). tec_b: dueño de V3 (cliente C2).
INSERT INTO public.usuarios (id, auth_uid, nombre, cargo) VALUES
  ('10000000-0000-0000-0000-0000000000a0', '10000000-0000-0000-0000-0000000000a1', 'Tec A', 'tecnico'),
  ('10000000-0000-0000-0000-0000000000b0', '10000000-0000-0000-0000-0000000000b1', 'Tec B', 'tecnico');
INSERT INTO public.clientes (id, nombre_cliente) VALUES
  ('a0000000-0000-0000-0000-000000000001', 'C1'),
  ('a0000000-0000-0000-0000-000000000002', 'C2'),
  ('a0000000-0000-0000-0000-000000000003', 'C3 sin contactos');
INSERT INTO public.solicitudes (id, cliente_id) VALUES
  ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002'),
  ('b0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000003');

-- C1 / médico: el de menor id está BORRADO; el siguiente (…0b) se creó DESPUÉS
-- que …0c: gana por id, no por fecha de creación. `0b` > `09` y < `0c`.
INSERT INTO public.contactos (id, cliente_id, nombre, cargo, creado_en, deleted_at) VALUES
  ('c0000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000001', 'Med borrado', 'medico_responsable', '2026-01-01', '2026-02-01'),
  ('c0000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-000000000001', 'Med viejo', 'medico_responsable', '2026-01-02', NULL),
  ('c0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-000000000001', 'Med nuevo', 'medico_responsable', '2026-03-01', NULL),
-- C1 / tecnólogo: solo uno borrado → NULL.
  ('c0000000-0000-0000-0000-000000000020', 'a0000000-0000-0000-0000-000000000001', 'Tec borrado', 'tecnologo', '2026-01-01', '2026-02-01'),
-- C1 / responsable de la visita: uno.
  ('c0000000-0000-0000-0000-000000000030', 'a0000000-0000-0000-0000-000000000001', 'Resp C1', 'responsable_visita', '2026-01-01', NULL),
-- C1 / otro cargo y sin cargo: nunca se enlazan.
  ('c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Rep C1', 'representante', '2026-01-01', NULL),
  ('c0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'Sin cargo', NULL, '2026-01-01', NULL),
-- C2 / OPR (C1 no tiene OPR: el de C2 no se cruza).
  ('c0000000-0000-0000-0000-000000000040', 'a0000000-0000-0000-0000-000000000002', 'OPR C2', 'opr', '2026-01-01', NULL),
  ('c0000000-0000-0000-0000-000000000041', 'a0000000-0000-0000-0000-000000000002', 'Med C2', 'medico_responsable', '2026-01-01', NULL);

INSERT INTO public.visitas (id, solicitud_id, tecnico_id, last_modified) VALUES
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a0', '2026-01-01'),
  ('d0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000a0', '2026-01-01'),
  ('d0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000b0', '2026-01-01'),
  ('d0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-0000000000b0', '2026-01-01');

-- ─── 1. Aplicar la 061 ───────────────────────────────────────
\i /work/061.sql

SELECT public.t_ok('agrega las 4 columnas uuid nullables',
  (SELECT count(*) = 4 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'visitas' AND data_type = 'uuid'
      AND is_nullable = 'YES' AND column_name IN (
        'contacto_medico_responsable_id', 'contacto_tecnologo_id',
        'contacto_opr_id', 'contacto_responsable_visita_id')));
SELECT public.t_ok('las 4 FK apuntan a contactos con ON DELETE SET NULL',
  (SELECT count(*) = 4 FROM pg_constraint
    WHERE conrelid = 'public.visitas'::regclass AND contype = 'f'
      AND confrelid = 'public.contactos'::regclass AND confdeltype = 'n'));

-- ─── 2. Backfill = regla de la app ───────────────────────────
SELECT public.t_ok('médico: menor id NO borrado (gana …0b aunque se creó después)',
  (SELECT contacto_medico_responsable_id = 'c0000000-0000-0000-0000-00000000000b'
     FROM public.visitas WHERE id = 'd0000000-0000-0000-0000-000000000001'));
SELECT public.t_ok('dos visitas del mismo cliente reciben el mismo contacto',
  (SELECT count(DISTINCT contacto_medico_responsable_id) = 1 AND count(*) = 2
     FROM public.visitas WHERE solicitud_id = 'b0000000-0000-0000-0000-000000000001'));
SELECT public.t_ok('tecnólogo: solo hay uno borrado → queda NULL',
  (SELECT contacto_tecnologo_id IS NULL FROM public.visitas WHERE id = 'd0000000-0000-0000-0000-000000000001'));
SELECT public.t_ok('responsable de la visita enlazado',
  (SELECT contacto_responsable_visita_id = 'c0000000-0000-0000-0000-000000000030'
     FROM public.visitas WHERE id = 'd0000000-0000-0000-0000-000000000001'));
SELECT public.t_ok('OPR de otro cliente no se cruza',
  (SELECT contacto_opr_id IS NULL FROM public.visitas WHERE id = 'd0000000-0000-0000-0000-000000000001'));
SELECT public.t_ok('visita de C2 recibe los contactos de C2',
  (SELECT contacto_opr_id = 'c0000000-0000-0000-0000-000000000040'
      AND contacto_medico_responsable_id = 'c0000000-0000-0000-0000-000000000041'
      AND contacto_tecnologo_id IS NULL AND contacto_responsable_visita_id IS NULL
     FROM public.visitas WHERE id = 'd0000000-0000-0000-0000-000000000003'));
SELECT public.t_ok('cliente sin contactos: todo NULL y la visita no se toca (last_modified igual)',
  (SELECT contacto_medico_responsable_id IS NULL AND contacto_tecnologo_id IS NULL
      AND contacto_opr_id IS NULL AND contacto_responsable_visita_id IS NULL
      AND last_modified = '2026-01-01'::timestamptz
     FROM public.visitas WHERE id = 'd0000000-0000-0000-0000-000000000004'));
SELECT public.t_ok('visita rellenada: last_modified avanza (los dispositivos la vuelven a bajar)',
  (SELECT last_modified > '2026-01-01'::timestamptz
     FROM public.visitas WHERE id = 'd0000000-0000-0000-0000-000000000001'));

-- ─── 3. Re-ejecución: no pisa lo que la visita ya tenga ──────
-- V1: el técnico vació el médico (NULL explícito). V2: eligió otro contacto.
UPDATE public.visitas SET contacto_medico_responsable_id = NULL
 WHERE id = 'd0000000-0000-0000-0000-000000000001';
UPDATE public.visitas SET contacto_medico_responsable_id = 'c0000000-0000-0000-0000-00000000000c'
 WHERE id = 'd0000000-0000-0000-0000-000000000002';
\i /work/061.sql
SELECT public.t_ok('re-ejecutar no vuelve a llenar un cargo vaciado por el técnico',
  (SELECT contacto_medico_responsable_id IS NULL FROM public.visitas WHERE id = 'd0000000-0000-0000-0000-000000000001'));
SELECT public.t_ok('re-ejecutar no pisa un contacto elegido',
  (SELECT contacto_medico_responsable_id = 'c0000000-0000-0000-0000-00000000000c'
     FROM public.visitas WHERE id = 'd0000000-0000-0000-0000-000000000002'));
SELECT public.t_ok('re-ejecutar no duplica las FK',
  (SELECT count(*) = 4 FROM pg_constraint
    WHERE conrelid = 'public.visitas'::regclass AND contype = 'f'
      AND confrelid = 'public.contactos'::regclass));

-- ─── 4. Integridad ───────────────────────────────────────────
SELECT public.t_error('no se puede enlazar un contacto inexistente',
  $q$UPDATE public.visitas SET contacto_opr_id = 'c0000000-0000-0000-0000-0000000000ff'
      WHERE id = 'd0000000-0000-0000-0000-000000000001'$q$, '23503');
DELETE FROM public.contactos WHERE id = 'c0000000-0000-0000-0000-000000000030';
SELECT public.t_ok('DELETE físico del contacto deja el enlace en NULL (ON DELETE SET NULL)',
  (SELECT contacto_responsable_visita_id IS NULL FROM public.visitas WHERE id = 'd0000000-0000-0000-0000-000000000001'));

-- ─── 5. RLS: el técnico asignado enlaza y crea contactos ─────
SET ROLE authenticated;
SELECT public.t_jwt('10000000-0000-0000-0000-0000000000a1');
SELECT public.t_filas('técnico asignado enlaza un contacto en SU visita',
  $q$UPDATE public.visitas SET contacto_tecnologo_id = 'c0000000-0000-0000-0000-000000000001'
      WHERE id = 'd0000000-0000-0000-0000-000000000001'$q$, 1);
SELECT public.t_filas('técnico no enlaza en la visita de otro técnico (0 filas)',
  $q$UPDATE public.visitas SET contacto_tecnologo_id = NULL
      WHERE id = 'd0000000-0000-0000-0000-000000000003'$q$, 0);
SELECT public.t_filas('técnico asignado crea un contacto del cliente de su visita',
  $q$INSERT INTO public.contactos (id, cliente_id, nombre, cargo)
     VALUES ('c0000000-0000-0000-0000-000000000050', 'a0000000-0000-0000-0000-000000000001', 'Nuevo', 'opr')$q$, 1);
SELECT public.t_filas('…y lo enlaza a su visita',
  $q$UPDATE public.visitas SET contacto_opr_id = 'c0000000-0000-0000-0000-000000000050'
      WHERE id = 'd0000000-0000-0000-0000-000000000001'$q$, 1);
SELECT public.t_error('técnico no crea contactos de un cliente sin visita suya',
  $q$INSERT INTO public.contactos (cliente_id, nombre, cargo)
     VALUES ('a0000000-0000-0000-0000-000000000002', 'Ajeno', 'opr')$q$, '42501');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', false);

SELECT public.t_ok('el enlace nuevo no cambió la otra visita del cliente',
  (SELECT contacto_opr_id IS NULL AND contacto_tecnologo_id IS NULL
     FROM public.visitas WHERE id = 'd0000000-0000-0000-0000-000000000002'));
