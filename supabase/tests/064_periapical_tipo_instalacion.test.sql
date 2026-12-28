-- Prueba de la migración 064 sobre Postgres 16 con stubs mínimos (manual, no CI).
-- La ejecuta supabase/tests/run-064.sh. Los stubs replican el contrato de
-- `equipos` (001/009 + 049 tipo_instalacion + 016 trigger last_modified) y de
-- `plantillas_informe` (045, solo las columnas que importan). Si cambian, actualizar aquí.
\set ON_ERROR_STOP on
\set QUIET on
SET client_min_messages = warning;

CREATE FUNCTION public.update_last_modified() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN NEW.last_modified = clock_timestamp(); RETURN NEW; END $$;

CREATE TABLE public.equipos (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_equipo      text,
  tipo_instalacion text NOT NULL DEFAULT 'fijo'
                   CONSTRAINT equipos_tipo_instalacion_check CHECK (tipo_instalacion IN ('fijo', 'portatil')),
  gen_marca        text,
  last_modified    timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz
);
CREATE TRIGGER trg_equipos_modified BEFORE INSERT OR UPDATE ON public.equipos
  FOR EACH ROW EXECUTE FUNCTION public.update_last_modified();

CREATE TABLE public.plantillas_informe (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_equipo text NOT NULL, estado text NOT NULL, version int,
  last_modified timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.equipos (id, tipo_equipo, tipo_instalacion, gen_marca, deleted_at) VALUES
  ('00000000-0000-0000-0000-000000000001', 'PERIAPICAL_PORTATIL', 'fijo',     'legacy-vivo',     NULL),
  ('00000000-0000-0000-0000-000000000002', 'PERIAPICAL_PORTATIL', 'portatil', 'legacy-portatil', NULL),
  ('00000000-0000-0000-0000-000000000003', 'PERIAPICAL_PORTATIL', 'fijo',     'legacy-borrado',  now()),
  ('00000000-0000-0000-0000-000000000004', 'PERIAPICAL',          'fijo',     'peri-fijo',       NULL),
  ('00000000-0000-0000-0000-000000000005', 'PERIAPICAL',          'portatil', 'peri-portatil',   NULL),
  ('00000000-0000-0000-0000-000000000006', 'CONVENCIONAL',        'portatil', 'conv-portatil',   NULL),
  ('00000000-0000-0000-0000-000000000007', NULL,                  'fijo',     'sin-tipo',        NULL);
INSERT INTO public.plantillas_informe (tipo_equipo, estado, version) VALUES
  ('PERIAPICAL_PORTATIL', 'publicada', 1), ('PERIAPICAL', 'publicada', 1);

-- Marca de agua conocida en el pasado (el trigger la pisa en cada UPDATE).
ALTER TABLE public.equipos DISABLE TRIGGER trg_equipos_modified;
UPDATE public.equipos SET last_modified = '2026-01-01T00:00:00Z';
ALTER TABLE public.equipos ENABLE TRIGGER trg_equipos_modified;
CREATE TABLE antes AS SELECT * FROM public.equipos;

-- ─── Primera corrida ─────────────────────────────────────────
\i /work/064.sql

DO $$
DECLARE r record;
BEGIN
  IF EXISTS (SELECT 1 FROM public.equipos WHERE tipo_equipo = 'PERIAPICAL_PORTATIL') THEN
    RAISE EXCEPTION 'quedaron equipos PERIAPICAL_PORTATIL';
  END IF;

  -- Legacy (vivos y borrados) -> PERIAPICAL + portatil, con last_modified avanzado.
  FOR r IN SELECT e.*, a.last_modified AS lm_antes
           FROM public.equipos e JOIN antes a USING (id)
           WHERE a.tipo_equipo = 'PERIAPICAL_PORTATIL' LOOP
    IF r.tipo_equipo <> 'PERIAPICAL' OR r.tipo_instalacion <> 'portatil' THEN
      RAISE EXCEPTION 'legacy % mal migrado: % / %', r.gen_marca, r.tipo_equipo, r.tipo_instalacion;
    END IF;
    IF r.last_modified <= r.lm_antes THEN
      RAISE EXCEPTION 'legacy % sin last_modified avanzado', r.gen_marca;
    END IF;
  END LOOP;
  IF (SELECT deleted_at FROM public.equipos WHERE gen_marca = 'legacy-borrado') IS NULL THEN
    RAISE EXCEPTION 'el borrado perdió su deleted_at';
  END IF;

  -- El resto queda intacto (ni tipo, ni instalación, ni last_modified).
  IF EXISTS (
    SELECT 1 FROM public.equipos e JOIN antes a USING (id)
    WHERE a.tipo_equipo IS DISTINCT FROM 'PERIAPICAL_PORTATIL'
      AND (e.tipo_equipo IS DISTINCT FROM a.tipo_equipo
           OR e.tipo_instalacion <> a.tipo_instalacion
           OR e.last_modified <> a.last_modified)
  ) THEN
    RAISE EXCEPTION 'se modificó un equipo que no era legacy';
  END IF;

  -- Las plantillas (versiones publicadas inmutables) no se tocan.
  IF (SELECT count(*) FROM public.plantillas_informe WHERE tipo_equipo = 'PERIAPICAL_PORTATIL') <> 1 THEN
    RAISE EXCEPTION 'se modificaron las plantillas';
  END IF;

  IF (SELECT count(*) FROM public.equipos WHERE tipo_equipo = 'PERIAPICAL' AND tipo_instalacion = 'portatil') <> 4 THEN
    RAISE EXCEPTION 'conteo final de PERIAPICAL portátil inesperado';
  END IF;
END $$;

-- ─── Segunda corrida: idempotente, no toca nada ──────────────
DROP TABLE antes;
CREATE TABLE antes AS SELECT * FROM public.equipos;
\i /work/064.sql

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.equipos e JOIN antes a USING (id)
    WHERE e.tipo_equipo IS DISTINCT FROM a.tipo_equipo
       OR e.tipo_instalacion <> a.tipo_instalacion
       OR e.last_modified <> a.last_modified
  ) THEN
    RAISE EXCEPTION 'la segunda corrida modificó filas';
  END IF;
END $$;

-- ─── Un cliente viejo todavía puede escribir el valor legacy ──
INSERT INTO public.equipos (tipo_equipo, gen_marca) VALUES ('PERIAPICAL_PORTATIL', 'cliente-viejo');
\i /work/064.sql
DO $$
BEGIN
  IF (SELECT tipo_equipo || '/' || tipo_instalacion FROM public.equipos WHERE gen_marca = 'cliente-viejo')
     <> 'PERIAPICAL/portatil' THEN
    RAISE EXCEPTION 're-correr no migró la fila escrita por un cliente viejo';
  END IF;
END $$;
