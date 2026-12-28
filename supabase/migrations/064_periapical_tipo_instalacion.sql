-- ============================================================
--  064 — Periapical: un solo tipo con `tipo_instalacion` (#295)
--
--  Problema: el periapical tenía dos tipos de equipo (`PERIAPICAL` y
--  `PERIAPICAL_PORTATIL`) idénticos en catálogo, configuración, módulos,
--  plantilla y PDF (supuesto 19). Desde #295 la app trata el periapical
--  como el convencional (#187): un solo tipo `PERIAPICAL` con selector
--  Fijo/Portátil en `equipos.tipo_instalacion` (049).
--
--  Qué hace: los equipos con `tipo_equipo = 'PERIAPICAL_PORTATIL'` pasan a
--  `tipo_equipo = 'PERIAPICAL'` + `tipo_instalacion = 'portatil'`.
--   - Incluye las filas soft-borradas (deleted_at), para que restaurar una
--     no traiga de vuelta el tipo legacy. No hay DELETE físico.
--   - `trg_equipos_modified` (016, BEFORE UPDATE) avanza `last_modified` de
--     cada fila actualizada: los dispositivos traen el cambio en el próximo
--     pull incremental. `equipos` no está auditada (055).
--   - Idempotente: una segunda corrida no encuentra filas legacy (0 filas,
--     no toca `last_modified`).
--
--  Restricciones: `equipos.tipo_equipo` no tiene CHECK (es TEXT libre) y
--  `equipos_tipo_instalacion_check` (049) admite 'fijo' y 'portatil'. NO se
--  agrega ningún CHECK que excluya 'PERIAPICAL_PORTATIL': un cliente viejo
--  (service worker sin actualizar) todavía puede escribirlo, y la app nueva
--  lo sigue entendiendo como alias legacy (`esPeriapicalPortatil`).
--
--  Otras tablas con tipo de equipo (revisadas, sin cambios):
--   - `plantillas_informe.tipo_equipo` (045): las versiones publicadas son
--     inmutables (trigger 045) y quedan como historia. Tras esta migración
--     el periapical portátil resuelve la plantilla de `PERIAPICAL` (la
--     misma FT-LEC-6a, sin variante portátil) y la app ya no ofrece editar
--     la de `PERIAPICAL_PORTATIL`. Si el pre-check muestra una versión
--     publicada de `PERIAPICAL_PORTATIL` con textos propios, publicar esos
--     textos en la plantilla `PERIAPICAL` ANTES de aplicar esta migración.
--   - `grupo_pruebas.tipo_equipo` / `prueba_definiciones.tipos_equipo_aplicables`:
--     catálogo legacy; el periapical guarda sus pruebas en tablas propias
--     (`pruebasEnTablasPropias`), así que no se usan para este tipo.
--   - `solicitudes`, `visitas`, `informes`, `informe_versiones`: no guardan
--     el tipo de equipo (lo leen del equipo). Los PDF oficiales ya
--     publicados (con hash) no cambian.
--
--  Impacto en el PDF de un equipo migrado: el informe periapical ya usa
--  `tipo_instalacion` (identificación "…intraoral portátil" y foco grueso
--  vacío = "No aplica"). Un equipo legacy que tenía 'fijo' (default de la
--  049, el formulario no lo capturaba) pasa a imprimirse como portátil, que
--  es lo que es. Catálogo, pruebas y evaluación no cambian.
--
--  Orden recomendado: desplegar la app (#295) primero y aplicar después;
--  la app entiende ambos valores, así que cualquier orden es seguro. Volver
--  a correrla unos días después atrapa filas escritas por clientes viejos.
--
--  Pre-check (SQL Editor, antes y después):
--    SELECT tipo_equipo, tipo_instalacion, (deleted_at IS NOT NULL) AS borrado, count(*)
--    FROM public.equipos
--    WHERE tipo_equipo IN ('PERIAPICAL', 'PERIAPICAL_PORTATIL')
--    GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;
--
--    SELECT tipo_equipo, estado, count(*), max(version) AS ultima_version
--    FROM public.plantillas_informe
--    WHERE tipo_equipo IN ('PERIAPICAL', 'PERIAPICAL_PORTATIL') AND deleted_at IS NULL
--    GROUP BY 1, 2 ORDER BY 1, 2;
--
--    SELECT tipo_equipo, count(*) FROM public.grupo_pruebas
--    WHERE tipo_equipo IN ('PERIAPICAL', 'PERIAPICAL_PORTATIL') GROUP BY 1;
--
--  Rollback (imperfecto): no se puede distinguir un legacy migrado de un
--  PERIAPICAL que luego se marque portátil en el formulario. La aproximación
--  devuelve TODOS los PERIAPICAL portátiles al tipo legacy (y no recupera el
--  'fijo' que tenían antes, que era el default sin capturar):
--    UPDATE public.equipos SET tipo_equipo = 'PERIAPICAL_PORTATIL'
--    WHERE tipo_equipo = 'PERIAPICAL' AND tipo_instalacion = 'portatil';
--  Para un rollback exacto, guardar antes los ids:
--    SELECT id FROM public.equipos WHERE tipo_equipo = 'PERIAPICAL_PORTATIL';
-- ============================================================

DO $$
DECLARE
  n integer;
BEGIN
  UPDATE public.equipos
  SET tipo_equipo = 'PERIAPICAL',
      tipo_instalacion = 'portatil'
  WHERE tipo_equipo = 'PERIAPICAL_PORTATIL';
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE '064: % equipo(s) PERIAPICAL_PORTATIL -> PERIAPICAL + portatil', n;
END $$;
