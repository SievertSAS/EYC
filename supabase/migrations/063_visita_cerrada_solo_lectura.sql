-- ============================================================
--  063 — Visita APROBADA o ENVIADA: sus datos son de solo lectura en el servidor (#214)
--
--  Problema: la app ya deja la visita en solo lectura al aprobarla (#271,
--  `visitaCerrada()`), pero el servidor no: las políticas de 059 (técnico
--  asignado o coordinador) y las "Escritura propio o admin" (pre-informe y
--  tablas heredadas) no miran el estado. Una edición sin conexión hecha
--  antes de la aprobación, un cliente viejo o una llamada directa a la API
--  pueden cambiar los datos de una visita cuyo informe oficial ya se emitió.
--
--  Decisión (#214): con la visita aprobada o enviada NADIE escribe sus datos,
--  tampoco el coordinador. Para corregir se usa "Reabrir visita" (#271) o
--  "Solicitar ajustes (cliente)", que la devuelven a en_progreso.
--
--  Cambios:
--   1. Helper `visita_cerrada(visita)` (SECURITY DEFINER, no depende de la
--      RLS de `visitas`): estado_visita IN ('aprobada','enviada') y
--      deleted_at IS NULL. Una visita borrada (suave) no cuenta como cerrada:
--      ya no es un registro vigente y sus filas hijas deben poder limpiarse.
--      Con este trigger la app no puede borrar una visita cerrada, así que
--      eso solo ocurre por mantenimiento.
--   2. Políticas RESTRICTIVE `{t}_visita_cerrada_insert/_update/_delete`
--      (`NOT visita_cerrada(visita_id)`; UPDATE en USING y WITH CHECK: no se
--      puede mover una fila a una visita cerrada) en los datos de la visita:
--        obligatorias (aborta si falta alguna): conv_mediciones,
--        conv_levantamiento_setup, conv_inspeccion_items,
--        conv_elementos_proteccion, conv_raysafe_setup,
--        conv_raysafe_mediciones, conv_cae_setup, conv_cae_mediciones,
--        conv_ddi_mediciones, conv_cassette_inspeccion, conv_uniformidad_cr,
--        conv_colimacion, conv_uniformidad_detector, conv_resolucion,
--        conv_bajo_contraste, conv_mtf, conv_evidencias,
--        conv_informe_secciones, conv_resultados_prueba, peri_colimacion,
--        peri_procesamiento;
--        heredadas (009, se omiten con NOTICE si no existen o no tienen
--        visita_id): grupo_resultados, prueba_resultados,
--        mediciones_radiometricas, evidencias, elementos_proteccion.
--      Se combinan con AND con las permisivas existentes: no conceden nada.
--   3. `visitas`: trigger BEFORE UPDATE OR DELETE
--      `trg_visita_cerrada_solo_transiciones`. Si OLD está aprobada/enviada
--      y quien escribe es un usuario de la API (auth.uid() no nulo):
--        - UPDATE: solo puede cambiar las columnas de la lista permitida, y
--          solo con una transición real de la máquina de estados:
--            aprobada → enviada     (marcar_enviado: coordinador/programador)
--            aprobada → en_progreso (reabrir: solo coordinador)
--            enviada  → en_progreso (solicitar_ajustes_cliente: coordinador/programador)
--          Lista permitida con transición: estado_visita,
--          observaciones_revision, devuelto_en, last_modified, sync_status.
--          Sin transición solo los metadatos de sync (last_modified,
--          sync_status). Un upsert de fila completa con los mismos valores
--          (cliente viejo) pasa: lo que no cambia no cuenta.
--          El borrado suave (deleted_at) de una visita cerrada queda
--          rechazado: hay que reabrirla primero.
--        - DELETE físico: rechazado.
--      Rechazo: ERRCODE 42501, MESSAGE 'visita_cerrada' (la app lo traduce).
--   NO cambia: SELECT; quién escribe con la visita abierta (009/048/059);
--   INSERT en `visitas`; informes / informe_versiones (el PDF oficial se
--   publica DESPUÉS de aprobar); datos maestros compartidos (clientes,
--   sedes, contactos, ubicaciones_rx, equipos, tubos, colimadores, gantry,
--   equipo_identificaciones, conv_equipo_valores_base, peri_valores_base);
--   el bucket `evidencias` de Storage (un archivo podría subirse, pero su
--   fila de conv_evidencias es rechazada). SQL Editor y service_role (sin
--   auth.uid()) quedan sin restricción para mantenimiento. Las cascadas de
--   claves foráneas no pasan por RLS.
--
--  Requiere 009/010, 023 (deleted_at), 046 (is_coordinador), 048, 058 y 059.
--  Idempotente.
--
--  IMPACTO (leer antes de aplicar):
--   - Toda escritura de datos de una visita aprobada/enviada falla, para
--     técnico, coordinador y programador. INSERT → 42501; UPDATE/DELETE por
--     RLS → 0 filas (el upsert de respaldo de la app → 42501). La app deja
--     la fila "failed" en el dispositivo con el mensaje "La visita ya está
--     aprobada o enviada: el cambio no se subió. Para corregirla, reabre la
--     visita." (no se pierde; tras reabrir se reintenta desde Sincronización).
--   - Ediciones sin conexión hechas ANTES de la aprobación que todavía no
--     subieron quedarán rechazadas al aplicar esta migración.
--   - Correcciones hechas hoy por el coordinador directamente sobre visitas
--     aprobadas (sin reabrir) dejan de funcionar: usar "Reabrir visita".
--   - Un técnico ya no puede cambiar el estado de una visita cerrada por la
--     API (en la app nunca pudo).
--
--  PRE-CHECKS (SQL Editor, antes de aplicar):
--    -- visitas cerradas que quedarán congeladas
--    SELECT estado_visita, count(*) FROM public.visitas
--     WHERE deleted_at IS NULL AND estado_visita IN ('aprobada','enviada')
--     GROUP BY 1;
--    -- escrituras recientes (7 días) en datos de visitas cerradas: quién
--    -- corrige hoy sin reabrir (esas correcciones dejarán de funcionar)
--    SELECT 'conv_mediciones' AS tabla, count(*) FROM public.conv_mediciones m
--      JOIN public.visitas v ON v.id = m.visita_id
--     WHERE v.estado_visita IN ('aprobada','enviada') AND v.deleted_at IS NULL
--       AND m.last_modified > v.last_modified AND m.last_modified > now() - interval '7 days';
--    -- (repetir con otras tablas conv_* si hace falta)
--    -- políticas con este nombre ya existentes (debe dar 0)
--    SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND policyname LIKE '%\_visita\_cerrada\_%';
--
--  ROLLBACK (ejecutar entero):
--
--    DO $rb$
--    DECLARE t TEXT;
--    BEGIN
--      FOREACH t IN ARRAY ARRAY[
--        'conv_mediciones','conv_levantamiento_setup','conv_inspeccion_items',
--        'conv_elementos_proteccion','conv_raysafe_setup','conv_raysafe_mediciones',
--        'conv_cae_setup','conv_cae_mediciones','conv_ddi_mediciones',
--        'conv_cassette_inspeccion','conv_uniformidad_cr','conv_colimacion',
--        'conv_uniformidad_detector','conv_resolucion','conv_bajo_contraste',
--        'conv_mtf','conv_evidencias','conv_informe_secciones','conv_resultados_prueba',
--        'peri_colimacion','peri_procesamiento','grupo_resultados','prueba_resultados',
--        'mediciones_radiometricas','evidencias','elementos_proteccion'
--      ] LOOP
--        IF to_regclass('public.' || t) IS NOT NULL THEN
--          EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_visita_cerrada_insert', t);
--          EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_visita_cerrada_update', t);
--          EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_visita_cerrada_delete', t);
--        END IF;
--      END LOOP;
--    END $rb$;
--    DROP TRIGGER IF EXISTS trg_visita_cerrada_solo_transiciones ON public.visitas;
--    DROP FUNCTION IF EXISTS public.visitas_cerradas_solo_transiciones();
--    DROP FUNCTION IF EXISTS public.visita_cerrada(UUID);
-- ============================================================

BEGIN;

-- ─── 1. Helper ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.visita_cerrada(p_visita UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.visitas v
    WHERE v.id = p_visita
      AND v.estado_visita IN ('aprobada', 'enviada')
      AND v.deleted_at IS NULL
  )
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.visita_cerrada(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.visita_cerrada(UUID) TO authenticated;

-- ─── 2. Datos de la visita: RESTRICTIVE por estado ──────────
DO $$
DECLARE
  obligatorias CONSTANT TEXT[] := ARRAY[
    'conv_mediciones', 'conv_levantamiento_setup', 'conv_inspeccion_items',
    'conv_elementos_proteccion', 'conv_raysafe_setup', 'conv_raysafe_mediciones',
    'conv_cae_setup', 'conv_cae_mediciones', 'conv_ddi_mediciones',
    'conv_cassette_inspeccion', 'conv_uniformidad_cr', 'conv_colimacion',
    'conv_uniformidad_detector', 'conv_resolucion', 'conv_bajo_contraste',
    'conv_mtf', 'conv_evidencias', 'conv_informe_secciones', 'conv_resultados_prueba',
    'peri_colimacion', 'peri_procesamiento'
  ];
  heredadas CONSTANT TEXT[] := ARRAY[
    'grupo_resultados', 'prueba_resultados', 'mediciones_radiometricas',
    'evidencias', 'elementos_proteccion'
  ];
  t TEXT;
BEGIN
  FOREACH t IN ARRAY obligatorias LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE EXCEPTION '063: no existe la tabla public.% (¿falta aplicar la 058?)', t;
    END IF;
  END LOOP;

  FOREACH t IN ARRAY obligatorias || heredadas LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = t AND column_name = 'visita_id'
    ) THEN
      RAISE NOTICE '063: se omite public.% (no existe o no tiene visita_id)', t;
      CONTINUE;
    END IF;

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_visita_cerrada_insert', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated
         WITH CHECK (NOT public.visita_cerrada(visita_id))',
      t || '_visita_cerrada_insert', t
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_visita_cerrada_update', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated
         USING (NOT public.visita_cerrada(visita_id))
         WITH CHECK (NOT public.visita_cerrada(visita_id))',
      t || '_visita_cerrada_update', t
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_visita_cerrada_delete', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated
         USING (NOT public.visita_cerrada(visita_id))',
      t || '_visita_cerrada_delete', t
    );
  END LOOP;
END $$;

-- ─── 3. visitas: con la visita cerrada, solo transiciones ───
CREATE OR REPLACE FUNCTION public.visitas_cerradas_solo_transiciones()
RETURNS TRIGGER AS $$
DECLARE
  -- Metadatos de sync: cambian en cada push (016 estampa last_modified).
  solo_sync    CONSTANT TEXT[] := ARRAY['last_modified', 'sync_status'];
  -- Lo que escriben las transiciones (executeTransition: estado + motivo).
  transicion   CONSTANT TEXT[] := ARRAY['estado_visita', 'observaciones_revision', 'devuelto_en'];
  transicion_ok BOOLEAN;
BEGIN
  IF auth.uid() IS NULL OR OLD.estado_visita NOT IN ('aprobada', 'enviada') THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'visita_cerrada',
      DETAIL = 'Una visita aprobada o enviada no se borra; reabrirla primero.';
  END IF;

  IF NEW.estado_visita IS DISTINCT FROM OLD.estado_visita THEN
    transicion_ok := CASE
      WHEN OLD.estado_visita = 'aprobada' AND NEW.estado_visita = 'enviada' THEN public.is_admin()
      WHEN OLD.estado_visita = 'aprobada' AND NEW.estado_visita = 'en_progreso' THEN public.is_coordinador()
      WHEN OLD.estado_visita = 'enviada' AND NEW.estado_visita = 'en_progreso' THEN public.is_admin()
      ELSE false
    END;
    IF transicion_ok
       AND (to_jsonb(NEW) - (solo_sync || transicion)) = (to_jsonb(OLD) - (solo_sync || transicion)) THEN
      RETURN NEW;
    END IF;
  ELSIF (to_jsonb(NEW) - solo_sync) = (to_jsonb(OLD) - solo_sync) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'visita_cerrada',
    DETAIL = 'La visita está aprobada o enviada: solo admite marcar enviada, reabrir o solicitar ajustes.';
END;
$$ LANGUAGE plpgsql SET search_path = public;

REVOKE ALL ON FUNCTION public.visitas_cerradas_solo_transiciones() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_visita_cerrada_solo_transiciones ON public.visitas;
CREATE TRIGGER trg_visita_cerrada_solo_transiciones
  BEFORE UPDATE OR DELETE ON public.visitas
  FOR EACH ROW EXECUTE FUNCTION public.visitas_cerradas_solo_transiciones();

COMMIT;
