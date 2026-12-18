-- ============================================================
--  Script: limpieza del cliente de prueba de PERIAPICAL (soft-delete)
--
--  Uso: correr en Supabase -> SQL Editor tras la prueba manual de la vista
--  previa de PR4. Reemplazar el UNICO placeholder de abajo por el id (uuid)
--  del cliente de prueba sintetico. No commitear el id real.
--  El nombre del cliente de prueba DEBE contener "PRUEBA" (guardia contra
--  pegar por error el id de un cliente real).
--  Dos pasos: (1) correr tal cual -> termina en ROLLBACK (simulacion) y
--  muestra filas por tabla y archivos de Storage; (2) si los conteos son los
--  esperados, cambiar la ultima linea ROLLBACK por COMMIT y volver a correr.
--
--  - Solo `UPDATE ... SET deleted_at = now() WHERE deleted_at IS NULL`.
--    NUNCA DELETE fisico. Reversible poniendo `deleted_at = NULL`.
--  - Una sola transaccion: si algo falla, no queda nada a medias.
--  - SQL Editor corre sin JWT (auth.uid() IS NULL): la migracion 058
--    (linea ~218, trigger peri_valores_base_solo_coordinador) deja pasar el
--    soft-delete de peri_valores_base. Desde la app como tecnico fallaria
--    con 42501.
--  - Orden hijo -> padre: datos de visita, visitas, solicitudes, datos por
--    equipo (incl. peri_valores_base), equipos, ubicaciones, sedes,
--    contactos, cliente.
--
--  Tablas SIN columna `deleted_at` (verificado contra supabase/migrations;
--  omitidas, NO se tocan): informes, informe_versiones, change_logs,
--  cotizaciones, elementos_proteccion, partes_equipo, tecnicos. La tabla
--  sala_dimensiones ya no existe (eliminada en la migracion 009). Los PDFs
--  de informes/informe_versiones quedan sin marcar: el SELECT final lista
--  sus rutas para borrarlos a mano en Storage. Las filas de
--  informes/informe_versiones del cliente quedan huerfanas de su visita
--  (que si queda con deleted_at) y son inofensivas para la app.
--
--  Los archivos de Storage (bucket `informes/` y `evidencias/`) NO se
--  borran aqui: eliminarlos manualmente con las rutas del ultimo SELECT.
-- ============================================================

BEGIN;

-- >>> UNICO PLACEHOLDER: id del cliente de prueba <<<
CREATE TEMP TABLE _objetivo ON COMMIT DROP AS
SELECT '<ID_CLIENTE_PRUEBA>'::uuid AS id;

-- Guardia: el cliente debe existir y estar activo.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM clientes c JOIN _objetivo o ON o.id = c.id WHERE c.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Cliente de prueba no encontrado o ya eliminado';
  END IF;
  -- Protección contra pegar el id de un cliente real: el nombre debe decir PRUEBA.
  IF NOT EXISTS (
    SELECT 1 FROM clientes c JOIN _objetivo o ON o.id = c.id
    WHERE c.nombre_cliente ILIKE '%PRUEBA%'
  ) THEN
    RAISE EXCEPTION 'El cliente no es de prueba: su nombre debe contener PRUEBA';
  END IF;
END $$;

-- Alcance (solo filas activas)
CREATE TEMP TABLE _objetivo_ubicaciones ON COMMIT DROP AS
SELECT u.id FROM ubicaciones_rx u
JOIN sedes s ON s.id = u.sede_id
WHERE s.cliente_id = (SELECT id FROM _objetivo);

CREATE TEMP TABLE _objetivo_equipos ON COMMIT DROP AS
SELECT e.id FROM equipos e
WHERE e.ubicacion_id IN (SELECT id FROM _objetivo_ubicaciones);

CREATE TEMP TABLE _objetivo_visitas ON COMMIT DROP AS
SELECT v.id FROM visitas v
WHERE v.equipo_id IN (SELECT id FROM _objetivo_equipos)
   OR v.solicitud_id IN (SELECT id FROM solicitudes WHERE cliente_id = (SELECT id FROM _objetivo));

-- ------------------------------------------------------------
--  Vista previa: filas activas que se marcaran, por tabla
-- ------------------------------------------------------------
CREATE TEMP TABLE _reporte (tabla text, filas bigint) ON COMMIT DROP;
INSERT INTO _reporte (tabla, filas)
SELECT 'conv_levantamiento_setup' AS tabla, count(*) AS filas FROM conv_levantamiento_setup WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_mediciones' AS tabla, count(*) AS filas FROM conv_mediciones WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_inspeccion_items' AS tabla, count(*) AS filas FROM conv_inspeccion_items WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_elementos_proteccion' AS tabla, count(*) AS filas FROM conv_elementos_proteccion WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_raysafe_setup' AS tabla, count(*) AS filas FROM conv_raysafe_setup WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_raysafe_mediciones' AS tabla, count(*) AS filas FROM conv_raysafe_mediciones WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_cae_setup' AS tabla, count(*) AS filas FROM conv_cae_setup WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_cae_mediciones' AS tabla, count(*) AS filas FROM conv_cae_mediciones WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_ddi_mediciones' AS tabla, count(*) AS filas FROM conv_ddi_mediciones WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_cassette_inspeccion' AS tabla, count(*) AS filas FROM conv_cassette_inspeccion WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_uniformidad_cr' AS tabla, count(*) AS filas FROM conv_uniformidad_cr WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_colimacion' AS tabla, count(*) AS filas FROM conv_colimacion WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_uniformidad_detector' AS tabla, count(*) AS filas FROM conv_uniformidad_detector WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_resolucion' AS tabla, count(*) AS filas FROM conv_resolucion WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_bajo_contraste' AS tabla, count(*) AS filas FROM conv_bajo_contraste WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_mtf' AS tabla, count(*) AS filas FROM conv_mtf WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_informe_secciones' AS tabla, count(*) AS filas FROM conv_informe_secciones WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_resultados_prueba' AS tabla, count(*) AS filas FROM conv_resultados_prueba WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'conv_evidencias' AS tabla, count(*) AS filas FROM conv_evidencias WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'grupo_resultados' AS tabla, count(*) AS filas FROM grupo_resultados WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'prueba_resultados' AS tabla, count(*) AS filas FROM prueba_resultados WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'mediciones_radiometricas' AS tabla, count(*) AS filas FROM mediciones_radiometricas WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'evidencias' AS tabla, count(*) AS filas FROM evidencias WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'peri_colimacion' AS tabla, count(*) AS filas FROM peri_colimacion WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'peri_procesamiento' AS tabla, count(*) AS filas FROM peri_procesamiento WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'visitas' AS tabla, count(*) AS filas FROM visitas WHERE deleted_at IS NULL AND id IN (SELECT id FROM _objetivo_visitas)
UNION ALL
SELECT 'solicitudes' AS tabla, count(*) AS filas FROM solicitudes WHERE deleted_at IS NULL AND cliente_id = (SELECT id FROM _objetivo)
UNION ALL
SELECT 'peri_valores_base' AS tabla, count(*) AS filas FROM peri_valores_base WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos)
UNION ALL
SELECT 'conv_equipo_valores_base' AS tabla, count(*) AS filas FROM conv_equipo_valores_base WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos)
UNION ALL
SELECT 'equipo_identificaciones' AS tabla, count(*) AS filas FROM equipo_identificaciones WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos)
UNION ALL
SELECT 'equipo_movimientos' AS tabla, count(*) AS filas FROM equipo_movimientos WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos)
UNION ALL
SELECT 'tubos' AS tabla, count(*) AS filas FROM tubos WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos)
UNION ALL
SELECT 'colimadores' AS tabla, count(*) AS filas FROM colimadores WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos)
UNION ALL
SELECT 'gantry' AS tabla, count(*) AS filas FROM gantry WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos)
UNION ALL
SELECT 'equipos' AS tabla, count(*) AS filas FROM equipos WHERE deleted_at IS NULL AND id IN (SELECT id FROM _objetivo_equipos)
UNION ALL
SELECT 'ubicaciones_rx' AS tabla, count(*) AS filas FROM ubicaciones_rx WHERE deleted_at IS NULL AND id IN (SELECT id FROM _objetivo_ubicaciones)
UNION ALL
SELECT 'sedes' AS tabla, count(*) AS filas FROM sedes WHERE deleted_at IS NULL AND cliente_id = (SELECT id FROM _objetivo)
UNION ALL
SELECT 'contactos' AS tabla, count(*) AS filas FROM contactos WHERE deleted_at IS NULL AND cliente_id = (SELECT id FROM _objetivo)
UNION ALL
SELECT 'clientes' AS tabla, count(*) AS filas FROM clientes WHERE deleted_at IS NULL AND id = (SELECT id FROM _objetivo);

-- ------------------------------------------------------------
--  Soft-delete (hijos primero)
-- ------------------------------------------------------------
UPDATE conv_levantamiento_setup SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_mediciones SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_inspeccion_items SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_elementos_proteccion SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_raysafe_setup SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_raysafe_mediciones SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_cae_setup SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_cae_mediciones SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_ddi_mediciones SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_cassette_inspeccion SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_uniformidad_cr SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_colimacion SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_uniformidad_detector SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_resolucion SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_bajo_contraste SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_mtf SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_informe_secciones SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_resultados_prueba SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE conv_evidencias SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE grupo_resultados SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE prueba_resultados SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE mediciones_radiometricas SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE evidencias SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE peri_colimacion SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE peri_procesamiento SET deleted_at = now() WHERE deleted_at IS NULL AND visita_id IN (SELECT id FROM _objetivo_visitas);
UPDATE visitas SET deleted_at = now() WHERE deleted_at IS NULL AND id IN (SELECT id FROM _objetivo_visitas);
UPDATE solicitudes SET deleted_at = now() WHERE deleted_at IS NULL AND cliente_id = (SELECT id FROM _objetivo);
UPDATE peri_valores_base SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos);
UPDATE conv_equipo_valores_base SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos);
UPDATE equipo_identificaciones SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos);
UPDATE equipo_movimientos SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos);
UPDATE tubos SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos);
UPDATE colimadores SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos);
UPDATE gantry SET deleted_at = now() WHERE deleted_at IS NULL AND equipo_id IN (SELECT id FROM _objetivo_equipos);
UPDATE equipos SET deleted_at = now() WHERE deleted_at IS NULL AND id IN (SELECT id FROM _objetivo_equipos);
UPDATE ubicaciones_rx SET deleted_at = now() WHERE deleted_at IS NULL AND id IN (SELECT id FROM _objetivo_ubicaciones);
UPDATE sedes SET deleted_at = now() WHERE deleted_at IS NULL AND cliente_id = (SELECT id FROM _objetivo);
UPDATE contactos SET deleted_at = now() WHERE deleted_at IS NULL AND cliente_id = (SELECT id FROM _objetivo);
UPDATE clientes SET deleted_at = now() WHERE deleted_at IS NULL AND id = (SELECT id FROM _objetivo);

-- ------------------------------------------------------------
--  Archivos de Storage a borrar a mano (Dashboard -> Storage)
-- ------------------------------------------------------------
CREATE TEMP TABLE _archivos (origen text, ruta text) ON COMMIT DROP;
INSERT INTO _archivos (origen, ruta)
SELECT 'conv_evidencias' AS origen, COALESCE(storage_path, url_storage) AS ruta
FROM conv_evidencias WHERE visita_id IN (SELECT id FROM _objetivo_visitas)
  AND COALESCE(storage_path, url_storage) IS NOT NULL
UNION ALL
SELECT 'evidencias', COALESCE(storage_path, url_storage)
FROM evidencias WHERE visita_id IN (SELECT id FROM _objetivo_visitas)
  AND COALESCE(storage_path, url_storage) IS NOT NULL
UNION ALL
SELECT 'equipo_identificaciones', url_storage
FROM equipo_identificaciones WHERE equipo_id IN (SELECT id FROM _objetivo_equipos)
  AND url_storage IS NOT NULL
UNION ALL
SELECT 'informe_versiones (PDF)', iv.pdf_url
FROM informe_versiones iv JOIN informes i ON i.id = iv.informe_id
WHERE i.visita_id IN (SELECT id FROM _objetivo_visitas) AND iv.pdf_url IS NOT NULL;

-- ------------------------------------------------------------
--  Resultado (el SQL Editor muestra solo la última consulta):
--  filas por tabla (antes de marcar) + archivos de Storage a borrar a mano.
-- ------------------------------------------------------------
SELECT tabla AS origen, filas::text AS filas, NULL AS ruta FROM _reporte WHERE filas > 0
UNION ALL
SELECT origen, NULL, ruta FROM _archivos;

-- PASO 1 (simulación, por defecto): ROLLBACK no aplica nada; revisar el resultado.
-- PASO 2: si los conteos son los esperados, cambiar ROLLBACK por COMMIT y correr de nuevo.
ROLLBACK;
