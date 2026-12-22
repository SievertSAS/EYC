-- Prueba de la migración 062 sobre Postgres 16 con stubs mínimos (manual, no CI).
-- La ejecuta supabase/tests/run-062.sh. Los stubs replican las columnas y CHECK
-- reales de `informes` (009) y `conv_informe_secciones` (010/023/038/041); si
-- esos cambian, actualizar aquí.
\set ON_ERROR_STOP on
\set QUIET on
SET client_min_messages = notice;

-- ─── Stubs ───────────────────────────────────────────────────
CREATE TABLE public.visitas (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE public.informes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visita_id         uuid REFERENCES public.visitas(id),
  numero_informe    text NOT NULL,
  concepto_general  text CHECK (concepto_general IN ('FAVORABLE','NO_FAVORABLE'))
);
CREATE TABLE public.conv_informe_secciones (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visita_id              uuid NOT NULL REFERENCES public.visitas(id) ON DELETE CASCADE,
  prueba_codigo          text NOT NULL,
  orden                  int NOT NULL,
  incluida               boolean NOT NULL DEFAULT true,
  concepto               text,
  acciones_correctivas   text,
  observaciones          text,
  metodologia_no_aplica  text,
  deleted_at             timestamptz,
  UNIQUE (visita_id, prueba_codigo)
);
ALTER TABLE public.conv_informe_secciones ADD CONSTRAINT conv_informe_secciones_concepto_check
  CHECK (concepto IN ('Conforme', 'No_conforme', 'No_aplica', 'No_favorable_no_ejecutada'));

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

-- ─── Datos previos (históricos) ──────────────────────────────
INSERT INTO public.visitas (id) VALUES ('d0000000-0000-0000-0000-000000000001');
INSERT INTO public.informes (id, visita_id, numero_informe, concepto_general) VALUES
  ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'EYC-2026-001', 'NO_FAVORABLE'),
  ('e0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'EYC-2026-002', 'FAVORABLE');
INSERT INTO public.conv_informe_secciones (id, visita_id, prueba_codigo, orden, concepto) VALUES
  ('f0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', '2.11', 11, 'No_favorable_no_ejecutada');

SELECT public.t_error('antes de la 062 el CHECK rechaza CONDICIONADO',
  $q$INSERT INTO public.informes (numero_informe, concepto_general) VALUES ('X', 'CONDICIONADO')$q$, '23514');

-- ─── Aplicar dos veces (idempotencia) ────────────────────────
\i /work/062.sql
\i /work/062.sql

SELECT public.t_ok('queda un solo CHECK sobre concepto_general, con nombre fijo',
  (SELECT count(*) = 1 AND bool_and(conname = 'informes_concepto_general_check')
     FROM pg_constraint
    WHERE conrelid = 'public.informes'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%concepto_general%'));
INSERT INTO public.informes (numero_informe, concepto_general) VALUES ('EYC-2026-003', 'CONDICIONADO');
INSERT INTO public.informes (numero_informe, concepto_general) VALUES ('EYC-2026-004', NULL);
SELECT public.t_ok('CONDICIONADO y NULL insertados',
  (SELECT count(*) = 2 FROM public.informes WHERE numero_informe IN ('EYC-2026-003', 'EYC-2026-004')));
SELECT public.t_error('sigue rechazando valores fuera del dominio',
  $q$INSERT INTO public.informes (numero_informe, concepto_general) VALUES ('Y', 'PENDIENTE')$q$, '23514');
SELECT public.t_ok('los conceptos históricos no se reescriben',
  (SELECT concepto_general = 'NO_FAVORABLE' FROM public.informes
    WHERE id = 'e0000000-0000-0000-0000-000000000001')
  AND (SELECT concepto_general = 'FAVORABLE' FROM public.informes
    WHERE id = 'e0000000-0000-0000-0000-000000000002'));

SELECT public.t_ok('columnas de motivo creadas como text nullable',
  (SELECT count(*) = 2 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'conv_informe_secciones'
      AND column_name IN ('motivo_no_ejecutada', 'motivo_no_ejecutada_detalle')
      AND data_type = 'text' AND is_nullable = 'YES'));
SELECT public.t_ok('la fila existente queda con motivo NULL (= falla de componente en la app)',
  (SELECT motivo_no_ejecutada IS NULL AND motivo_no_ejecutada_detalle IS NULL
     FROM public.conv_informe_secciones WHERE id = 'f0000000-0000-0000-0000-000000000001'));

DO $$
DECLARE m text;
BEGIN
  FOREACH m IN ARRAY ARRAY['falla_componente', 'equipo_no_disponible', 'falta_accesorios',
                           'condiciones_instalacion', 'otro']
  LOOP
    UPDATE public.conv_informe_secciones SET motivo_no_ejecutada = m
     WHERE id = 'f0000000-0000-0000-0000-000000000001';
  END LOOP;
END $$;
UPDATE public.conv_informe_secciones SET motivo_no_ejecutada_detalle = 'Texto libre del ingeniero'
 WHERE id = 'f0000000-0000-0000-0000-000000000001';
SELECT public.t_ok('acepta los cinco motivos y el detalle libre',
  (SELECT motivo_no_ejecutada = 'otro' AND motivo_no_ejecutada_detalle = 'Texto libre del ingeniero'
     FROM public.conv_informe_secciones WHERE id = 'f0000000-0000-0000-0000-000000000001'));
SELECT public.t_error('rechaza un motivo fuera del dominio',
  $q$UPDATE public.conv_informe_secciones SET motivo_no_ejecutada = 'cualquiera'
      WHERE id = 'f0000000-0000-0000-0000-000000000001'$q$, '23514');
UPDATE public.conv_informe_secciones SET motivo_no_ejecutada = NULL
 WHERE id = 'f0000000-0000-0000-0000-000000000001';
SELECT public.t_ok('vuelve a NULL',
  (SELECT motivo_no_ejecutada IS NULL FROM public.conv_informe_secciones
    WHERE id = 'f0000000-0000-0000-0000-000000000001'));
