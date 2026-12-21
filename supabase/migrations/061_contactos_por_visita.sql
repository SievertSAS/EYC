-- ============================================================
--  061 — Contactos por visita (#263)
--
--  Problema: Información General no tenía enlace visita → contacto. Mostraba
--  el primer contacto del CLIENTE con cada cargo y, al corregir el nombre,
--  EDITABA esa fila compartida: cambiar el médico en la visita A cambiaba
--  también la visita B (y todos los informes del cliente).
--
--  Cambio: cuatro FK nullables en `visitas`, una por cargo de Información
--  General (valores reales de `contactos.cargo`):
--    contacto_medico_responsable_id  → cargo 'medico_responsable'
--    contacto_tecnologo_id           → cargo 'tecnologo'
--    contacto_opr_id                 → cargo 'opr'
--    contacto_responsable_visita_id  → cargo 'responsable_visita'
--  ON DELETE SET NULL (el borrado normal es lógico, `deleted_at`; el DELETE
--  físico es solo del coordinador — 048). NULL = sin contacto en ese cargo.
--  Desde la visita el técnico ELIGE un contacto del cliente o crea uno nuevo;
--  nunca edita la fila del contacto.
--
--  Backfill: cada visita queda con el contacto que la app le muestra HOY
--  (`getContacto` de info-modulo = `contactoPorCargoLegacy`): de los
--  contactos NO borrados del cliente de la solicitud de la visita, el primero
--  con ese cargo en el orden de Dexie (índice `cliente_id` → orden por clave
--  primaria `id`). Acá: ORDER BY id LIMIT 1. El orden de `uuid` en Postgres es
--  el mismo que el del texto hexadecimal en minúsculas que ordena IndexedDB
--  (verificado en supabase/tests/061_contactos_por_visita.test.sql).
--
--  Impacto:
--   - Solo se tocan las visitas cuyo cliente tiene contacto en algún cargo; el
--     trigger `trg_visitas_modified` les sube `last_modified`, así que los
--     dispositivos las vuelven a bajar con el enlace (los informes no cambian:
--     el contacto enlazado es el mismo que ya mostraban).
--   - Escrituras: las políticas existentes de `visitas` ("Insertar visitas" /
--     "Actualizar visitas": técnico de la visita o is_admin()) cubren las
--     columnas nuevas; no hay GRANT por columna. Crear contactos desde la
--     visita ya lo permite `contactos_escritura_rol_insert` (048). Sin cambios
--     de RLS.
--   - Desplegar la app DESPUÉS de aplicar esta migración: la app nueva sube
--     estas columnas y PostgREST rechaza columnas inexistentes (PGRST204).
--
--  Idempotente y seguro en el SQL Editor (que confirma sentencia por
--  sentencia): todo va en UN bloque DO (una sola transacción). Cada columna se
--  crea y se rellena junto; si ya existe, no se toca — re-ejecutar no vuelve a
--  llenar un cargo que el técnico haya vaciado ni pisa uno elegido.
--
--  Pre-chequeo (visitas que se van a rellenar por cargo):
--
--    SELECT c.cargo, count(DISTINCT v.id) AS visitas
--      FROM public.visitas v
--      JOIN public.solicitudes s ON s.id = v.solicitud_id
--      JOIN public.contactos c ON c.cliente_id = s.cliente_id AND c.deleted_at IS NULL
--     WHERE c.cargo IN ('medico_responsable', 'tecnologo', 'opr', 'responsable_visita')
--     GROUP BY c.cargo ORDER BY c.cargo;
--
--  Rollback:
--
--    ALTER TABLE public.visitas DROP COLUMN IF EXISTS contacto_medico_responsable_id;
--    ALTER TABLE public.visitas DROP COLUMN IF EXISTS contacto_tecnologo_id;
--    ALTER TABLE public.visitas DROP COLUMN IF EXISTS contacto_opr_id;
--    ALTER TABLE public.visitas DROP COLUMN IF EXISTS contacto_responsable_visita_id;
--
--  (Con la app nueva ya desplegada, el rollback deja sus pushes de visitas en
--  error: revertir también la app.)
-- ============================================================

DO $$
DECLARE
  par text[];
  columna text;
  cargo text;
BEGIN
  FOREACH par SLICE 1 IN ARRAY ARRAY[
    ARRAY['contacto_medico_responsable_id', 'medico_responsable'],
    ARRAY['contacto_tecnologo_id', 'tecnologo'],
    ARRAY['contacto_opr_id', 'opr'],
    ARRAY['contacto_responsable_visita_id', 'responsable_visita']
  ] LOOP
    columna := par[1];
    cargo := par[2];

    CONTINUE WHEN EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'visitas' AND column_name = columna
    );

    EXECUTE format(
      'ALTER TABLE public.visitas ADD COLUMN %I uuid REFERENCES public.contactos(id) ON DELETE SET NULL',
      columna
    );

    EXECUTE format(
      $sql$
      UPDATE public.visitas v
         SET %1$I = elegido.id
        FROM (
          SELECT v2.id AS visita_id,
                 (SELECT c.id
                    FROM public.contactos c
                   WHERE c.cliente_id = s.cliente_id
                     AND c.cargo = %2$L
                     AND c.deleted_at IS NULL
                   ORDER BY c.id
                   LIMIT 1) AS id
            FROM public.visitas v2
            JOIN public.solicitudes s ON s.id = v2.solicitud_id
        ) elegido
       WHERE elegido.visita_id = v.id
         AND elegido.id IS NOT NULL
         AND v.%1$I IS NULL
      $sql$,
      columna, cargo
    );

    RAISE NOTICE '061: % agregada y rellenada', columna;
  END LOOP;
END $$;
