-- ============================================================
--  059 — Las PRUEBAS solo las escribe el técnico asignado (o el coordinador) (#275)
--
--  Problema: en las tablas de medición de las pruebas rige la política
--  "Escritura propio o admin" (009/010/058): FOR ALL para el técnico de la
--  visita O `is_admin()` (coordinador Y programador). Cualquier cuenta
--  admin, desde cualquier dispositivo, puede insertar/editar mediciones de
--  una visita ajena. Con el sembrado de filas por defecto de la app eso
--  produjo duplicados (609 filas en 13 visitas, 11 ya aprobadas).
--
--  Cambios:
--   1. Helper `puede_escribir_pruebas(visita)`: técnico asignado a esa
--      visita, o coordinador activo (`is_coordinador()`).
--   2. En las 19 tablas de medición de pruebas se reemplaza "Escritura
--      propio o admin" por dos políticas, INSERT y UPDATE, con ese helper
--      (UPDATE también en WITH CHECK: no se puede mover una fila a otra
--      visita). Programador y técnicos no asignados pierden la escritura.
--      Tablas: conv_mediciones, conv_levantamiento_setup,
--      conv_inspeccion_items, conv_elementos_proteccion,
--      conv_raysafe_setup, conv_raysafe_mediciones, conv_cae_setup,
--      conv_cae_mediciones, conv_ddi_mediciones, conv_cassette_inspeccion,
--      conv_uniformidad_cr, conv_colimacion, conv_uniformidad_detector,
--      conv_resolucion, conv_bajo_contraste, conv_mtf, conv_evidencias,
--      peri_colimacion, peri_procesamiento.
--      No se valida el estado de la visita: una edición offline hecha
--      antes de enviar a revisión debe poder subir después (un rechazo es
--      permanente, 42501). El bloqueo por estado lo aplica la app.
--   3. DELETE físico: sin cambios (solo coordinador). Como la política
--      FOR ALL anterior también cubría DELETE, aquí se recrean, con las
--      mismas definiciones de la 048/058, `{t}_coordinador_delete`
--      (permisiva) y `{t}_delete_solo_coordinador` (RESTRICTIVE).
--   4. Auditoría: cuando quien escribe NO es el técnico asignado de la
--      visita (en la práctica, el coordinador) se registra en
--      `auditoria_cambios` (055) con el trigger `trg_auditoria_pruebas_ajenas`.
--      Las escrituras del técnico asignado no se auditan: la 056 dejó
--      fuera las conv_* por volumen. La función es una copia de
--      `registrar_auditoria_cambios` con el filtro por técnico (una
--      función de trigger no se puede invocar desde otra).
--
--  NO cambia: SELECT (lectura autenticada), `visitas`, cliente/sede/
--  ubicación/equipo/tubos/colimadores/gantry/identificaciones (Información
--  General), conv_informe_secciones y conv_resultados_prueba (pre-informe),
--  informes / informe_versiones, conv_equipo_valores_base y peri_valores_base
--  (reglas de 048/058), ni los permisos del bucket `evidencias`
--  (046: técnico de la visita o is_admin(); un programador podría subir un
--  archivo pero su fila de conv_evidencias sería rechazada).
--
--  Requiere 009/010, 046 (is_coordinador), 048, 055 y 058. Aborta sin
--  cambios si falta alguna tabla o `auditoria_cambios`. Idempotente.
--
--  IMPACTO (leer antes de aplicar):
--   - Un programador ya no puede escribir pruebas en ninguna visita.
--   - El coordinador sigue escribiendo, pero toda escritura suya en
--     pruebas queda auditada. Si una visita debe trabajarla otra persona,
--     reasignar el técnico de la visita.
--   - Las subidas de RaySafe/CAE/DDI hechas con una cuenta programador
--     (o un técnico no asignado) serán rechazadas con 42501: error
--     PERMANENTE del sync (no se reintenta); quedan "failed" en el dispositivo.
--   - Visitas "huérfanas" (tecnico_id NULL) solo las escribe el coordinador.
--   - Antes de aplicar, inventariar políticas con otros nombres que sigan
--     sumando permisos:
--       SELECT tablename, policyname, permissive, cmd, qual
--       FROM pg_policies
--       WHERE schemaname = 'public'
--         AND (tablename LIKE 'conv\_%' OR tablename LIKE 'peri\_%')
--       ORDER BY tablename, cmd;
--
--  ROLLBACK (restaura el estado previo; ejecutar entero):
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
--        'conv_mtf','conv_evidencias','peri_colimacion','peri_procesamiento'
--      ] LOOP
--        EXECUTE format('DROP TRIGGER IF EXISTS trg_auditoria_pruebas_ajenas ON public.%I', t);
--        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_pruebas_insert', t);
--        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_pruebas_update', t);
--        EXECUTE format('DROP POLICY IF EXISTS "Escritura propio o admin" ON public.%I', t);
--        EXECUTE format($p$
--          CREATE POLICY "Escritura propio o admin" ON public.%1$I
--            FOR ALL TO authenticated
--            USING (EXISTS (SELECT 1 FROM public.visitas v
--                           WHERE v.id = %1$I.visita_id
--                             AND (v.tecnico_id = public.get_usuario_id() OR public.is_admin())))
--            WITH CHECK (EXISTS (SELECT 1 FROM public.visitas v
--                                WHERE v.id = %1$I.visita_id
--                                  AND (v.tecnico_id = public.get_usuario_id() OR public.is_admin())))
--        $p$, t);
--      END LOOP;
--    END $rb$;
--    DROP FUNCTION IF EXISTS public.registrar_auditoria_pruebas_ajenas();
--    DROP FUNCTION IF EXISTS public.puede_escribir_pruebas(UUID);
--
--  (Las políticas de DELETE recreadas aquí quedan; son idénticas a las
--  de la 048/058.)
-- ============================================================

BEGIN;

-- ─── 1. Helper ──────────────────────────────────────────────
--  SECURITY DEFINER: no depende de la RLS de `visitas`. Solo responde sobre
--  el usuario actual (auth.uid()).
CREATE OR REPLACE FUNCTION public.puede_escribir_pruebas(p_visita UUID)
RETURNS BOOLEAN AS $$
  SELECT public.is_coordinador() OR EXISTS (
    SELECT 1 FROM public.visitas v
    WHERE v.id = p_visita
      AND v.tecnico_id = public.get_usuario_id()
  )
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.puede_escribir_pruebas(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.puede_escribir_pruebas(UUID) TO authenticated;

-- ─── 2. Auditoría de escrituras ajenas al técnico asignado ──
CREATE OR REPLACE FUNCTION public.registrar_auditoria_pruebas_ajenas()
RETURNS TRIGGER AS $$
DECLARE
  -- Metadatos de sync: cambian en cada push y no son datos del negocio.
  ignorados CONSTANT TEXT[] := ARRAY['sync_status', 'last_modified'];
  v_old     JSONB := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
  v_new     JSONB := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
  v_cambios JSONB;
  v_uid     UUID  := auth.uid();
  v_usuario_id     UUID;
  v_usuario_nombre TEXT;
  v_visita  UUID  := (coalesce(v_new, v_old) ->> 'visita_id')::uuid;
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT id, nombre INTO v_usuario_id, v_usuario_nombre FROM public.usuarios WHERE auth_uid = v_uid LIMIT 1;
  END IF;

  -- El técnico asignado escribe a diario: no se audita (volumen).
  IF v_usuario_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.visitas v WHERE v.id = v_visita AND v.tecnico_id = v_usuario_id
  ) THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(n.key, jsonb_build_object('antes', o.value, 'despues', n.value))
      INTO v_cambios
      FROM jsonb_each(v_new) n
      JOIN jsonb_each(v_old) o ON o.key = n.key
     WHERE n.value IS DISTINCT FROM o.value
       AND n.key <> ALL (ignorados);

    IF v_cambios IS NULL THEN
      RETURN NULL;
    END IF;
  ELSE
    v_cambios := coalesce(v_new, v_old) - ignorados;
  END IF;

  INSERT INTO public.auditoria_cambios
    (tabla, registro_id, operacion, cambios, auth_uid, usuario_id, usuario_nombre, rol)
  VALUES (
    TG_TABLE_NAME,
    coalesce(v_new, v_old) ->> 'id',
    TG_OP,
    v_cambios,
    v_uid,
    v_usuario_id,
    v_usuario_nombre,
    auth.role()
  );

  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.registrar_auditoria_pruebas_ajenas() FROM PUBLIC;

-- ─── 3. Políticas y trigger por tabla ───────────────────────
DO $$
DECLARE
  t TEXT;
BEGIN
  IF to_regclass('public.auditoria_cambios') IS NULL THEN
    RAISE EXCEPTION '059 requiere la migración 055 (auditoria_cambios)';
  END IF;

  FOREACH t IN ARRAY ARRAY[
    'conv_mediciones', 'conv_levantamiento_setup', 'conv_inspeccion_items',
    'conv_elementos_proteccion', 'conv_raysafe_setup', 'conv_raysafe_mediciones',
    'conv_cae_setup', 'conv_cae_mediciones', 'conv_ddi_mediciones',
    'conv_cassette_inspeccion', 'conv_uniformidad_cr', 'conv_colimacion',
    'conv_uniformidad_detector', 'conv_resolucion', 'conv_bajo_contraste',
    'conv_mtf', 'conv_evidencias', 'peri_colimacion', 'peri_procesamiento'
  ] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE EXCEPTION '059: no existe la tabla public.% (¿falta aplicar la 058?)', t;
    END IF;

    -- Escritura: técnico asignado o coordinador. INSERT y UPDATE por separado:
    -- el DELETE físico no se concede aquí (solo coordinador, ver abajo).
    EXECUTE format('DROP POLICY IF EXISTS "Escritura propio o admin" ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_pruebas_insert', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated
         WITH CHECK (public.puede_escribir_pruebas(visita_id))',
      t || '_pruebas_insert', t
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_pruebas_update', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated
         USING (public.puede_escribir_pruebas(visita_id))
         WITH CHECK (public.puede_escribir_pruebas(visita_id))',
      t || '_pruebas_update', t
    );

    -- DELETE físico: igual que 048/058 (la FOR ALL que se quitó también lo cubría).
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_coordinador_delete', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_coordinador())',
      t || '_coordinador_delete', t
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_delete_solo_coordinador', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated
         USING (public.is_coordinador())',
      t || '_delete_solo_coordinador', t
    );

    EXECUTE format('DROP TRIGGER IF EXISTS trg_auditoria_pruebas_ajenas ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER trg_auditoria_pruebas_ajenas
         AFTER INSERT OR UPDATE OR DELETE ON public.%I
         FOR EACH ROW EXECUTE FUNCTION public.registrar_auditoria_pruebas_ajenas()',
      t
    );
  END LOOP;
END $$;

COMMIT;
