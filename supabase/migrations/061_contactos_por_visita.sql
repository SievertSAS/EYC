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
BEGIN
  -- medico_responsable
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'visitas'
       AND column_name = 'contacto_medico_responsable_id'
  ) THEN
    ALTER TABLE public.visitas
      ADD COLUMN contacto_medico_responsable_id uuid REFERENCES public.contactos(id) ON DELETE SET NULL;

    UPDATE public.visitas v
       SET contacto_medico_responsable_id = (
             SELECT c.id
               FROM public.solicitudes s
               JOIN public.contactos c ON c.cliente_id = s.cliente_id
              WHERE s.id = v.solicitud_id
                AND c.cargo = 'medico_responsable'
                AND c.deleted_at IS NULL
              ORDER BY c.id
              LIMIT 1)
     WHERE v.contacto_medico_responsable_id IS NULL
       AND EXISTS (
             SELECT 1
               FROM public.solicitudes s
               JOIN public.contactos c ON c.cliente_id = s.cliente_id
              WHERE s.id = v.solicitud_id
                AND c.cargo = 'medico_responsable'
                AND c.deleted_at IS NULL);

    RAISE NOTICE '061: contacto_medico_responsable_id agregada y rellenada';
  END IF;

  -- tecnologo
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'visitas'
       AND column_name = 'contacto_tecnologo_id'
  ) THEN
    ALTER TABLE public.visitas
      ADD COLUMN contacto_tecnologo_id uuid REFERENCES public.contactos(id) ON DELETE SET NULL;

    UPDATE public.visitas v
       SET contacto_tecnologo_id = (
             SELECT c.id
               FROM public.solicitudes s
               JOIN public.contactos c ON c.cliente_id = s.cliente_id
              WHERE s.id = v.solicitud_id
                AND c.cargo = 'tecnologo'
                AND c.deleted_at IS NULL
              ORDER BY c.id
              LIMIT 1)
     WHERE v.contacto_tecnologo_id IS NULL
       AND EXISTS (
             SELECT 1
               FROM public.solicitudes s
               JOIN public.contactos c ON c.cliente_id = s.cliente_id
              WHERE s.id = v.solicitud_id
                AND c.cargo = 'tecnologo'
                AND c.deleted_at IS NULL);

    RAISE NOTICE '061: contacto_tecnologo_id agregada y rellenada';
  END IF;

  -- opr
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'visitas'
       AND column_name = 'contacto_opr_id'
  ) THEN
    ALTER TABLE public.visitas
      ADD COLUMN contacto_opr_id uuid REFERENCES public.contactos(id) ON DELETE SET NULL;

    UPDATE public.visitas v
       SET contacto_opr_id = (
             SELECT c.id
               FROM public.solicitudes s
               JOIN public.contactos c ON c.cliente_id = s.cliente_id
              WHERE s.id = v.solicitud_id
                AND c.cargo = 'opr'
                AND c.deleted_at IS NULL
              ORDER BY c.id
              LIMIT 1)
     WHERE v.contacto_opr_id IS NULL
       AND EXISTS (
             SELECT 1
               FROM public.solicitudes s
               JOIN public.contactos c ON c.cliente_id = s.cliente_id
              WHERE s.id = v.solicitud_id
                AND c.cargo = 'opr'
                AND c.deleted_at IS NULL);

    RAISE NOTICE '061: contacto_opr_id agregada y rellenada';
  END IF;

  -- responsable_visita
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'visitas'
       AND column_name = 'contacto_responsable_visita_id'
  ) THEN
    ALTER TABLE public.visitas
      ADD COLUMN contacto_responsable_visita_id uuid REFERENCES public.contactos(id) ON DELETE SET NULL;

    UPDATE public.visitas v
       SET contacto_responsable_visita_id = (
             SELECT c.id
               FROM public.solicitudes s
               JOIN public.contactos c ON c.cliente_id = s.cliente_id
              WHERE s.id = v.solicitud_id
                AND c.cargo = 'responsable_visita'
                AND c.deleted_at IS NULL
              ORDER BY c.id
              LIMIT 1)
     WHERE v.contacto_responsable_visita_id IS NULL
       AND EXISTS (
             SELECT 1
               FROM public.solicitudes s
               JOIN public.contactos c ON c.cliente_id = s.cliente_id
              WHERE s.id = v.solicitud_id
                AND c.cargo = 'responsable_visita'
                AND c.deleted_at IS NULL);

    RAISE NOTICE '061: contacto_responsable_visita_id agregada y rellenada';
  END IF;
END $$;
