-- ============================================================
--  056 — Auditoría de cambios: tablas de prioridad alta
--
--  Extiende el trigger de la 055 (`registrar_auditoria_cambios`) a:
--   - Equipo y sus partes: equipos, tubos, colimadores, gantry,
--     equipo_identificaciones.
--   - Flujo de trabajo: visitas (estado, técnico, fechas) y solicitudes
--     (cliente asignado, pipeline). El `change_logs` de solicitudes vive
--     solo en el IndexedDB del dispositivo, así que no sirve de rastro.
--   - Seguridad: usuarios (cargo, activo) y rol_permisos.
--   - Configuración global: configuracion_informe y valores_referencia
--     (afectan todos los informes y criterios de conformidad).
--
--  Requiere la 055. Mismo comportamiento: autor desde el JWT, solo campos
--  que cambiaron, sin filas por re-push de metadatos de sync.
--  Las tablas conv_* (mediciones de campo) quedan fuera a propósito hasta
--  medir el crecimiento de `auditoria_cambios`.
--
--  Idempotente.
-- ============================================================

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'equipos',
    'tubos',
    'colimadores',
    'gantry',
    'equipo_identificaciones',
    'visitas',
    'solicitudes',
    'usuarios',
    'rol_permisos',
    'configuracion_informe',
    'valores_referencia'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_auditoria_cambios ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER trg_auditoria_cambios
         AFTER INSERT OR UPDATE OR DELETE ON public.%I
         FOR EACH ROW EXECUTE FUNCTION public.registrar_auditoria_cambios()',
      t
    );
  END LOOP;
END $$;
