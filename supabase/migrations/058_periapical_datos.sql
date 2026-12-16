-- ============================================================
--  058 — PERIAPICAL: capa de datos (fase 2 de 5)
--
--  Tres tablas propias del módulo cerrado PERIAPICAL (prefijo `peri_*`).
--  Las pruebas compartidas (levantamiento, inspección, RaySafe, informe,
--  resultados, evidencias) reutilizan las `conv_*` tal cual: esta migración
--  NO altera ni migra datos de ninguna tabla compartida.
--
--  1. peri_colimacion    (3.A.3)  una fila por visita (visita_id UNIQUE).
--  2. peri_procesamiento (3.A.9)  una fila por visita; `resultado` con CHECK.
--  3. peri_valores_base           una fila por equipo (equipo_id UNIQUE):
--     kerma base y técnica con la que se midió.
--
--  Sin CHECK numéricos: offline-first, una fila rechazada quedaría `failed`
--  para siempre; los valores se validan en la UI (Zod), igual que `conv_*`.
--
--  RLS (patrón 010/048/050, escrito tabla por tabla):
--   - Lectura: autenticados.
--   - Tablas por visita: escritura del técnico de la visita o is_admin().
--   - peri_valores_base: is_admin() o técnico asignado al equipo (048). Un
--     trigger (050) deja a un no coordinador fijar el valor base solo
--     mientras es NULL: cambiar uno ya fijado o `deleted_at` exige
--     coordinador (42501). Reinicio del valor base = solo coordinador.
--   - DELETE físico: solo coordinador (política + RESTRICTIVE, 048).
--   - Sin políticas `_auth_*` (017) ni triggers de auditoría (055/056).
--
--  Requiere 057 aplicada antes en producción (orden: 057, luego 058);
--  no depende de ella. Idempotente.
--
--  ROLLBACK (el repo no tiene archivos down):
--    DROP TABLE IF EXISTS public.peri_colimacion, public.peri_procesamiento,
--      public.peri_valores_base CASCADE;
--    DROP FUNCTION IF EXISTS public.peri_valores_base_solo_coordinador();
--    NOTIFY pgrst, 'reload schema';
-- ============================================================

-- ─── 1. peri_colimacion (3.A.3) ──────────────────────────────

CREATE TABLE IF NOT EXISTS public.peri_colimacion (
  id                                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visita_id                           UUID NOT NULL UNIQUE REFERENCES public.visitas(id) ON DELETE CASCADE,
  distancia_foco_piel_min_cm          NUMERIC,
  tecnica_kv                          NUMERIC,
  tecnica_ma                          NUMERIC,
  tecnica_tiempo_s                    NUMERIC,
  tecnica_mas                         NUMERIC,
  diametro_cono_interno_nominal_cm    NUMERIC,
  diametro_cono_externo_nominal_cm    NUMERIC,
  diametro_campo_medido_cm            NUMERIC,
  sync_status                         TEXT NOT NULL DEFAULT 'synced',
  last_modified                       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  creado_en                           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at                          TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS peri_colimacion_sync_idx
  ON public.peri_colimacion (sync_status);

DROP TRIGGER IF EXISTS trg_peri_colimacion_modified ON public.peri_colimacion;
CREATE TRIGGER trg_peri_colimacion_modified
  BEFORE INSERT OR UPDATE ON public.peri_colimacion
  FOR EACH ROW EXECUTE FUNCTION update_last_modified();

ALTER TABLE public.peri_colimacion ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura autenticada" ON public.peri_colimacion;
CREATE POLICY "Lectura autenticada" ON public.peri_colimacion
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Escritura propio o admin" ON public.peri_colimacion;
CREATE POLICY "Escritura propio o admin" ON public.peri_colimacion
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.visitas v
      WHERE v.id = peri_colimacion.visita_id
        AND (v.tecnico_id = public.get_usuario_id() OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.visitas v
      WHERE v.id = peri_colimacion.visita_id
        AND (v.tecnico_id = public.get_usuario_id() OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS "peri_colimacion_coordinador_delete" ON public.peri_colimacion;
CREATE POLICY "peri_colimacion_coordinador_delete" ON public.peri_colimacion
  FOR DELETE TO authenticated USING (public.is_coordinador());

DROP POLICY IF EXISTS "peri_colimacion_delete_solo_coordinador" ON public.peri_colimacion;
CREATE POLICY "peri_colimacion_delete_solo_coordinador"
  ON public.peri_colimacion
  AS RESTRICTIVE FOR DELETE TO authenticated USING (public.is_coordinador());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.peri_colimacion TO authenticated;
GRANT ALL ON public.peri_colimacion TO service_role;

-- ─── 2. peri_procesamiento (3.A.9) ───────────────────────────

CREATE TABLE IF NOT EXISTS public.peri_procesamiento (
  id                                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visita_id                           UUID NOT NULL UNIQUE REFERENCES public.visitas(id) ON DELETE CASCADE,
  tecnica_kv                          NUMERIC,
  tecnica_ma                          NUMERIC,
  tecnica_tiempo_s                    NUMERIC,
  tecnica_mas                         NUMERIC,
  distancia_foco_pelicula_cm          NUMERIC,
  resultado                           TEXT CHECK (resultado IN ('Visible', 'No_visible', 'No_aplica')),
  sync_status                         TEXT NOT NULL DEFAULT 'synced',
  last_modified                       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  creado_en                           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at                          TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS peri_procesamiento_sync_idx
  ON public.peri_procesamiento (sync_status);

DROP TRIGGER IF EXISTS trg_peri_procesamiento_modified ON public.peri_procesamiento;
CREATE TRIGGER trg_peri_procesamiento_modified
  BEFORE INSERT OR UPDATE ON public.peri_procesamiento
  FOR EACH ROW EXECUTE FUNCTION update_last_modified();

ALTER TABLE public.peri_procesamiento ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura autenticada" ON public.peri_procesamiento;
CREATE POLICY "Lectura autenticada" ON public.peri_procesamiento
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Escritura propio o admin" ON public.peri_procesamiento;
CREATE POLICY "Escritura propio o admin" ON public.peri_procesamiento
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.visitas v
      WHERE v.id = peri_procesamiento.visita_id
        AND (v.tecnico_id = public.get_usuario_id() OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.visitas v
      WHERE v.id = peri_procesamiento.visita_id
        AND (v.tecnico_id = public.get_usuario_id() OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS "peri_procesamiento_coordinador_delete" ON public.peri_procesamiento;
CREATE POLICY "peri_procesamiento_coordinador_delete" ON public.peri_procesamiento
  FOR DELETE TO authenticated USING (public.is_coordinador());

DROP POLICY IF EXISTS "peri_procesamiento_delete_solo_coordinador" ON public.peri_procesamiento;
CREATE POLICY "peri_procesamiento_delete_solo_coordinador"
  ON public.peri_procesamiento
  AS RESTRICTIVE FOR DELETE TO authenticated USING (public.is_coordinador());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.peri_procesamiento TO authenticated;
GRANT ALL ON public.peri_procesamiento TO service_role;

-- ─── 3. peri_valores_base ────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.peri_valores_base (
  id                                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  equipo_id                           UUID NOT NULL UNIQUE REFERENCES public.equipos(id) ON DELETE CASCADE,
  kerma_base_mgy                      NUMERIC,
  tecnica_kv                          NUMERIC,
  tecnica_ma                          NUMERIC,
  tecnica_tiempo_s                    NUMERIC,
  tecnica_mas                         NUMERIC,
  distancia_foco_sensor_cm            NUMERIC,
  visita_origen_id                    UUID REFERENCES public.visitas(id) ON DELETE SET NULL,
  sync_status                         TEXT NOT NULL DEFAULT 'synced',
  last_modified                       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  creado_en                           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at                          TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS peri_valores_base_sync_idx
  ON public.peri_valores_base (sync_status);

DROP TRIGGER IF EXISTS trg_peri_valores_base_modified ON public.peri_valores_base;
CREATE TRIGGER trg_peri_valores_base_modified
  BEFORE INSERT OR UPDATE ON public.peri_valores_base
  FOR EACH ROW EXECUTE FUNCTION update_last_modified();

ALTER TABLE public.peri_valores_base ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura autenticada" ON public.peri_valores_base;
CREATE POLICY "Lectura autenticada" ON public.peri_valores_base
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Escritura admin" ON public.peri_valores_base;
CREATE POLICY "Escritura admin" ON public.peri_valores_base
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "peri_valores_base_escritura_tecnico_insert" ON public.peri_valores_base;
CREATE POLICY "peri_valores_base_escritura_tecnico_insert" ON public.peri_valores_base
  FOR INSERT TO authenticated
  WITH CHECK (public.tecnico_asignado_equipo(equipo_id));

DROP POLICY IF EXISTS "peri_valores_base_escritura_tecnico_update" ON public.peri_valores_base;
CREATE POLICY "peri_valores_base_escritura_tecnico_update" ON public.peri_valores_base
  FOR UPDATE TO authenticated
  USING (public.tecnico_asignado_equipo(equipo_id))
  WITH CHECK (public.tecnico_asignado_equipo(equipo_id));

-- Reinicio del valor base (p. ej. tras cambio de tubo): solo coordinador.
-- El técnico crea el primer valor (valor base NULL -> valor) y el re-push
-- idempotente de la misma fila pasa; cambiar un valor ya fijado o tocar
-- `deleted_at` se rechaza. Sin JWT de usuario (service role / SQL Editor)
-- no aplica.
CREATE OR REPLACE FUNCTION public.peri_valores_base_solo_coordinador()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_coordinador() THEN
    RETURN NEW;
  END IF;
  IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
     OR (
       OLD.kerma_base_mgy IS NOT NULL
       AND (
         NEW.kerma_base_mgy IS DISTINCT FROM OLD.kerma_base_mgy
         OR NEW.tecnica_kv IS DISTINCT FROM OLD.tecnica_kv
         OR NEW.tecnica_ma IS DISTINCT FROM OLD.tecnica_ma
         OR NEW.tecnica_tiempo_s IS DISTINCT FROM OLD.tecnica_tiempo_s
         OR NEW.tecnica_mas IS DISTINCT FROM OLD.tecnica_mas
         OR NEW.distancia_foco_sensor_cm IS DISTINCT FROM OLD.distancia_foco_sensor_cm
         OR NEW.visita_origen_id IS DISTINCT FROM OLD.visita_origen_id
       )
     ) THEN
    RAISE EXCEPTION 'Solo el coordinador puede reiniciar el valor base del equipo'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_peri_valores_base_solo_coordinador ON public.peri_valores_base;
CREATE TRIGGER trg_peri_valores_base_solo_coordinador
  BEFORE UPDATE ON public.peri_valores_base
  FOR EACH ROW EXECUTE FUNCTION public.peri_valores_base_solo_coordinador();

DROP POLICY IF EXISTS "peri_valores_base_coordinador_delete" ON public.peri_valores_base;
CREATE POLICY "peri_valores_base_coordinador_delete" ON public.peri_valores_base
  FOR DELETE TO authenticated USING (public.is_coordinador());

DROP POLICY IF EXISTS "peri_valores_base_delete_solo_coordinador" ON public.peri_valores_base;
CREATE POLICY "peri_valores_base_delete_solo_coordinador"
  ON public.peri_valores_base
  AS RESTRICTIVE FOR DELETE TO authenticated USING (public.is_coordinador());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.peri_valores_base TO authenticated;
GRANT ALL ON public.peri_valores_base TO service_role;

NOTIFY pgrst, 'reload schema';
