-- ============================================================
--  Limpieza del cliente de prueba de PERIAPICAL (soft-delete) — 2/2: APLICAR (modifica datos)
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
-- Correr solo después de revisar la vista previa (paso 1). Devuelve las filas marcadas por tabla.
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
),
u0 AS (UPDATE conv_levantamiento_setup SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u1 AS (UPDATE conv_mediciones SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u2 AS (UPDATE conv_inspeccion_items SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u3 AS (UPDATE conv_elementos_proteccion SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u4 AS (UPDATE conv_raysafe_setup SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u5 AS (UPDATE conv_raysafe_mediciones SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u6 AS (UPDATE conv_cae_setup SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u7 AS (UPDATE conv_cae_mediciones SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u8 AS (UPDATE conv_ddi_mediciones SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u9 AS (UPDATE conv_cassette_inspeccion SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u10 AS (UPDATE conv_uniformidad_cr SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u11 AS (UPDATE conv_colimacion SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u12 AS (UPDATE conv_uniformidad_detector SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u13 AS (UPDATE conv_resolucion SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u14 AS (UPDATE conv_bajo_contraste SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u15 AS (UPDATE conv_mtf SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u16 AS (UPDATE conv_informe_secciones SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u17 AS (UPDATE conv_resultados_prueba SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u18 AS (UPDATE conv_evidencias SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u19 AS (UPDATE grupo_resultados SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u20 AS (UPDATE prueba_resultados SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u21 AS (UPDATE mediciones_radiometricas SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u22 AS (UPDATE evidencias SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u23 AS (UPDATE peri_colimacion SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u24 AS (UPDATE peri_procesamiento SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM visitas_obj) RETURNING 1),
u25 AS (UPDATE visitas SET deleted_at = now() WHERE deleted_at IS NULL AND id IN (SELECT id FROM visitas_obj) RETURNING 1),
u26 AS (UPDATE solicitudes SET deleted_at = now() WHERE deleted_at IS NULL AND cliente_id IN (SELECT id FROM objetivo) RETURNING 1),
u27 AS (UPDATE peri_valores_base SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj) RETURNING 1),
u28 AS (UPDATE conv_equipo_valores_base SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj) RETURNING 1),
u29 AS (UPDATE equipo_identificaciones SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj) RETURNING 1),
u30 AS (UPDATE equipo_movimientos SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj) RETURNING 1),
u31 AS (UPDATE tubos SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj) RETURNING 1),
u32 AS (UPDATE colimadores SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj) RETURNING 1),
u33 AS (UPDATE gantry SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM equipos_obj) RETURNING 1),
u34 AS (UPDATE equipos SET deleted_at = now() WHERE deleted_at IS NULL AND id IN (SELECT id FROM equipos_obj) RETURNING 1),
u35 AS (UPDATE ubicaciones_rx SET deleted_at = now() WHERE deleted_at IS NULL AND id IN (SELECT id FROM ubicaciones_obj) RETURNING 1),
u36 AS (UPDATE sedes SET deleted_at = now() WHERE deleted_at IS NULL AND cliente_id IN (SELECT id FROM objetivo) RETURNING 1),
u37 AS (UPDATE contactos SET deleted_at = now() WHERE deleted_at IS NULL AND cliente_id IN (SELECT id FROM objetivo) RETURNING 1),
u38 AS (UPDATE clientes SET deleted_at = now() WHERE deleted_at IS NULL AND id IN (SELECT id FROM objetivo) RETURNING 1)
SELECT * FROM (
SELECT 'conv_levantamiento_setup' AS tabla, count(*) AS filas_marcadas FROM u0
UNION ALL
SELECT 'conv_mediciones' AS tabla, count(*) AS filas_marcadas FROM u1
UNION ALL
SELECT 'conv_inspeccion_items' AS tabla, count(*) AS filas_marcadas FROM u2
UNION ALL
SELECT 'conv_elementos_proteccion' AS tabla, count(*) AS filas_marcadas FROM u3
UNION ALL
SELECT 'conv_raysafe_setup' AS tabla, count(*) AS filas_marcadas FROM u4
UNION ALL
SELECT 'conv_raysafe_mediciones' AS tabla, count(*) AS filas_marcadas FROM u5
UNION ALL
SELECT 'conv_cae_setup' AS tabla, count(*) AS filas_marcadas FROM u6
UNION ALL
SELECT 'conv_cae_mediciones' AS tabla, count(*) AS filas_marcadas FROM u7
UNION ALL
SELECT 'conv_ddi_mediciones' AS tabla, count(*) AS filas_marcadas FROM u8
UNION ALL
SELECT 'conv_cassette_inspeccion' AS tabla, count(*) AS filas_marcadas FROM u9
UNION ALL
SELECT 'conv_uniformidad_cr' AS tabla, count(*) AS filas_marcadas FROM u10
UNION ALL
SELECT 'conv_colimacion' AS tabla, count(*) AS filas_marcadas FROM u11
UNION ALL
SELECT 'conv_uniformidad_detector' AS tabla, count(*) AS filas_marcadas FROM u12
UNION ALL
SELECT 'conv_resolucion' AS tabla, count(*) AS filas_marcadas FROM u13
UNION ALL
SELECT 'conv_bajo_contraste' AS tabla, count(*) AS filas_marcadas FROM u14
UNION ALL
SELECT 'conv_mtf' AS tabla, count(*) AS filas_marcadas FROM u15
UNION ALL
SELECT 'conv_informe_secciones' AS tabla, count(*) AS filas_marcadas FROM u16
UNION ALL
SELECT 'conv_resultados_prueba' AS tabla, count(*) AS filas_marcadas FROM u17
UNION ALL
SELECT 'conv_evidencias' AS tabla, count(*) AS filas_marcadas FROM u18
UNION ALL
SELECT 'grupo_resultados' AS tabla, count(*) AS filas_marcadas FROM u19
UNION ALL
SELECT 'prueba_resultados' AS tabla, count(*) AS filas_marcadas FROM u20
UNION ALL
SELECT 'mediciones_radiometricas' AS tabla, count(*) AS filas_marcadas FROM u21
UNION ALL
SELECT 'evidencias' AS tabla, count(*) AS filas_marcadas FROM u22
UNION ALL
SELECT 'peri_colimacion' AS tabla, count(*) AS filas_marcadas FROM u23
UNION ALL
SELECT 'peri_procesamiento' AS tabla, count(*) AS filas_marcadas FROM u24
UNION ALL
SELECT 'visitas' AS tabla, count(*) AS filas_marcadas FROM u25
UNION ALL
SELECT 'solicitudes' AS tabla, count(*) AS filas_marcadas FROM u26
UNION ALL
SELECT 'peri_valores_base' AS tabla, count(*) AS filas_marcadas FROM u27
UNION ALL
SELECT 'conv_equipo_valores_base' AS tabla, count(*) AS filas_marcadas FROM u28
UNION ALL
SELECT 'equipo_identificaciones' AS tabla, count(*) AS filas_marcadas FROM u29
UNION ALL
SELECT 'equipo_movimientos' AS tabla, count(*) AS filas_marcadas FROM u30
UNION ALL
SELECT 'tubos' AS tabla, count(*) AS filas_marcadas FROM u31
UNION ALL
SELECT 'colimadores' AS tabla, count(*) AS filas_marcadas FROM u32
UNION ALL
SELECT 'gantry' AS tabla, count(*) AS filas_marcadas FROM u33
UNION ALL
SELECT 'equipos' AS tabla, count(*) AS filas_marcadas FROM u34
UNION ALL
SELECT 'ubicaciones_rx' AS tabla, count(*) AS filas_marcadas FROM u35
UNION ALL
SELECT 'sedes' AS tabla, count(*) AS filas_marcadas FROM u36
UNION ALL
SELECT 'contactos' AS tabla, count(*) AS filas_marcadas FROM u37
UNION ALL
SELECT 'clientes' AS tabla, count(*) AS filas_marcadas FROM u38
) r WHERE filas_marcadas > 0;
