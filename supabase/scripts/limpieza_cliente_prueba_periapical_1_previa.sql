-- ============================================================
--  Limpieza del cliente de prueba de PERIAPICAL (soft-delete) — 1/2: VISTA PREVIA (solo lectura)
--
--  Reemplazar el ÚNICO placeholder '<ID_CLIENTE_PRUEBA>' por el uuid del cliente
--  de prueba. Su nombre DEBE contener "PRUEBA" (guardia contra un cliente real):
--  si no lo contiene, el alcance queda vacío y no se toca nada.
--
--  Una sola instrucción, sin tablas temporales ni BEGIN/ROLLBACK (el SQL Editor
--  de Supabase confirma cada instrucción por separado). Solo `deleted_at`,
--  nunca DELETE. Corre sin JWT: la migración 058 (trigger de peri_valores_base)
--  deja pasar el cambio cuando auth.uid() IS NULL.
--
--  Tablas sin `deleted_at` (no se tocan): informes, informe_versiones,
--  change_logs, cotizaciones, elementos_proteccion, partes_equipo, tecnicos.
--  Los archivos de Storage (buckets informes/ y evidencias/) se borran a mano
--  con las rutas que lista el resultado.
-- ============================================================
-- Muestra cuántas filas activas se marcarían por tabla y los archivos a borrar a mano.
WITH objetivo AS (
  SELECT c.id FROM clientes c
  WHERE c.id = '<ID_CLIENTE_PRUEBA>'::uuid
    AND c.deleted_at IS NULL
    AND c.nombre_cliente ILIKE '%PRUEBA%'   -- guardia: nunca un cliente real
),
ubicaciones_obj AS (
  SELECT u.id FROM ubicaciones_rx u JOIN sedes s ON s.id = u.sede_id
  WHERE s.cliente_id IN (SELECT id FROM objetivo)
),
equipos_obj AS (
  SELECT e.id FROM equipos e WHERE e.ubicacion_id IN (SELECT id FROM ubicaciones_obj)
),
visitas_obj AS (
  SELECT v.id FROM visitas v
  WHERE v.equipo_id IN (SELECT id FROM equipos_obj)
     OR v.solicitud_id IN (SELECT id FROM solicitudes WHERE cliente_id IN (SELECT id FROM objetivo))
)
SELECT * FROM (
SELECT 'conv_levantamiento_setup' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_levantamiento_setup WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_mediciones' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_mediciones WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_inspeccion_items' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_inspeccion_items WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_elementos_proteccion' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_elementos_proteccion WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_raysafe_setup' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_raysafe_setup WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_raysafe_mediciones' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_raysafe_mediciones WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_cae_setup' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_cae_setup WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_cae_mediciones' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_cae_mediciones WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_ddi_mediciones' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_ddi_mediciones WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_cassette_inspeccion' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_cassette_inspeccion WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_uniformidad_cr' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_uniformidad_cr WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_colimacion' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_colimacion WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_uniformidad_detector' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_uniformidad_detector WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_resolucion' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_resolucion WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_bajo_contraste' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_bajo_contraste WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_mtf' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_mtf WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_informe_secciones' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_informe_secciones WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_resultados_prueba' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_resultados_prueba WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'conv_evidencias' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_evidencias WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'grupo_resultados' AS tabla, count(*) AS filas, NULL::text AS ruta FROM grupo_resultados WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'prueba_resultados' AS tabla, count(*) AS filas, NULL::text AS ruta FROM prueba_resultados WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'mediciones_radiometricas' AS tabla, count(*) AS filas, NULL::text AS ruta FROM mediciones_radiometricas WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'evidencias' AS tabla, count(*) AS filas, NULL::text AS ruta FROM evidencias WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'peri_colimacion' AS tabla, count(*) AS filas, NULL::text AS ruta FROM peri_colimacion WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'peri_procesamiento' AS tabla, count(*) AS filas, NULL::text AS ruta FROM peri_procesamiento WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'visitas' AS tabla, count(*) AS filas, NULL::text AS ruta FROM visitas WHERE deleted_at IS NULL AND id IN (SELECT id FROM visitas_obj)
UNION ALL
SELECT 'solicitudes' AS tabla, count(*) AS filas, NULL::text AS ruta FROM solicitudes WHERE deleted_at IS NULL AND cliente_id IN (SELECT id FROM objetivo)
UNION ALL
SELECT 'peri_valores_base' AS tabla, count(*) AS filas, NULL::text AS ruta FROM peri_valores_base WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj)
UNION ALL
SELECT 'conv_equipo_valores_base' AS tabla, count(*) AS filas, NULL::text AS ruta FROM conv_equipo_valores_base WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj)
UNION ALL
SELECT 'equipo_identificaciones' AS tabla, count(*) AS filas, NULL::text AS ruta FROM equipo_identificaciones WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj)
UNION ALL
SELECT 'equipo_movimientos' AS tabla, count(*) AS filas, NULL::text AS ruta FROM equipo_movimientos WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj)
UNION ALL
SELECT 'tubos' AS tabla, count(*) AS filas, NULL::text AS ruta FROM tubos WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj)
UNION ALL
SELECT 'colimadores' AS tabla, count(*) AS filas, NULL::text AS ruta FROM colimadores WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj)
UNION ALL
SELECT 'gantry' AS tabla, count(*) AS filas, NULL::text AS ruta FROM gantry WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj)
UNION ALL
SELECT 'equipos' AS tabla, count(*) AS filas, NULL::text AS ruta FROM equipos WHERE deleted_at IS NULL AND id IN (SELECT id FROM equipos_obj)
UNION ALL
SELECT 'ubicaciones_rx' AS tabla, count(*) AS filas, NULL::text AS ruta FROM ubicaciones_rx WHERE deleted_at IS NULL AND id IN (SELECT id FROM ubicaciones_obj)
UNION ALL
SELECT 'sedes' AS tabla, count(*) AS filas, NULL::text AS ruta FROM sedes WHERE deleted_at IS NULL AND cliente_id IN (SELECT id FROM objetivo)
UNION ALL
SELECT 'contactos' AS tabla, count(*) AS filas, NULL::text AS ruta FROM contactos WHERE deleted_at IS NULL AND cliente_id IN (SELECT id FROM objetivo)
UNION ALL
SELECT 'clientes' AS tabla, count(*) AS filas, NULL::text AS ruta FROM clientes WHERE deleted_at IS NULL AND id IN (SELECT id FROM objetivo)
) conteos WHERE filas > 0
UNION ALL
SELECT 'archivo: conv_evidencias' AS tabla, NULL::bigint AS filas, url_storage AS ruta
FROM conv_evidencias WHERE visita_id IN (SELECT id FROM visitas_obj) AND url_storage IS NOT NULL
UNION ALL
SELECT 'archivo: evidencias', NULL, COALESCE(storage_path, url_storage)
FROM evidencias WHERE visita_id IN (SELECT id FROM visitas_obj) AND COALESCE(storage_path, url_storage) IS NOT NULL
UNION ALL
SELECT 'archivo: equipo_identificaciones', NULL, url_storage
FROM equipo_identificaciones WHERE equipo_id IN (SELECT id FROM equipos_obj) AND url_storage IS NOT NULL
UNION ALL
SELECT 'archivo: informe_versiones (PDF)', NULL, iv.pdf_url
FROM informe_versiones iv JOIN informes i ON i.id = iv.informe_id
WHERE i.visita_id IN (SELECT id FROM visitas_obj) AND iv.pdf_url IS NOT NULL;
