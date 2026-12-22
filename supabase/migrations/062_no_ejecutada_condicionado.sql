-- ============================================================
--  062 — Concepto general CONDICIONADO y motivo de la prueba no ejecutada (#267)
--
--  Problema: una prueba marcada "No se pudo ejecutar" (#120,
--  `conv_informe_secciones.concepto = 'No_favorable_no_ejecutada'`) se
--  trataba distinto en cada lado: el concepto general guardado la contaba
--  como NO_FAVORABLE, el PDF como PENDIENTE (y la versión oficial no se
--  generaba nunca: #243), y la leyenda del PDF siempre decía "falla de un
--  componente", fuera cual fuera la causa real.
--
--  Cambio (decisión del área de física):
--   a) `informes.concepto_general` admite 'CONDICIONADO': ningún No conforme,
--      pero al menos una prueba aplicable no se pudo ejecutar. Regla para
--      todos los tipos de equipo: No conforme -> NO_FAVORABLE; si no, no
--      ejecutada -> CONDICIONADO; si no, FAVORABLE. Es la única columna que
--      guarda el concepto general (`informe_versiones` no lo guarda).
--   b) `conv_informe_secciones` gana el motivo de la no ejecutada, elegido en
--      el editor del pre-informe:
--        motivo_no_ejecutada          text  NULL | 'falla_componente' |
--                                     'equipo_no_disponible' | 'falta_accesorios' |
--                                     'condiciones_instalacion' | 'otro'
--        motivo_no_ejecutada_detalle  text  (texto libre para 'otro')
--      NULL = filas anteriores: la app las trata como 'falla_componente'.
--      La tabla es compartida (CONVENCIONAL y PERIAPICAL guardan sus secciones
--      aquí); las dos columnas significan lo mismo para ambos tipos (excepción
--      registrada en PERMITIDAS de src/lib/equipos/tablas-compartidas.ts).
--
--  Impacto:
--   - Datos: ninguna fila se modifica. Los conceptos NO_FAVORABLE ya guardados
--     por una prueba no ejecutada NO se reescriben (son históricos: así se
--     emitieron); solo los informes nuevos o re-aprobados usan la regla nueva.
--   - El CHECK nuevo es un superconjunto del anterior: no invalida filas.
--   - Columnas nuevas nullables, sin default: no reescriben la tabla.
--   - RLS: las políticas existentes de `conv_informe_secciones` e `informes`
--     cubren las columnas nuevas (sin GRANT por columna). Sin cambios de RLS.
--
--  ORDEN DE DESPLIEGUE: aplicar ESTA migración ANTES de mergear/desplegar la
--  app. La app nueva sube las columnas nuevas (PostgREST rechaza columnas
--  inexistentes: PGRST204) y puede escribir 'CONDICIONADO' (el CHECK viejo lo
--  rechaza: 23514).
--
--  Idempotente y seguro en el SQL Editor: todo va en UN bloque DO (una sola
--  transacción), con sentencias estáticas (el guard de tablas compartidas
--  prohíbe ADD COLUMN dinámico dentro de EXECUTE).
--
--  Rollback (solo si no hay filas con los valores nuevos; revertir también la app):
--
--    UPDATE public.informes SET concepto_general = 'NO_FAVORABLE'
--     WHERE concepto_general = 'CONDICIONADO';   -- decidir con física antes
--    ALTER TABLE public.informes DROP CONSTRAINT IF EXISTS informes_concepto_general_check;
--    ALTER TABLE public.informes ADD CONSTRAINT informes_concepto_general_check
--      CHECK (concepto_general IN ('FAVORABLE', 'NO_FAVORABLE'));
--    ALTER TABLE public.conv_informe_secciones DROP COLUMN IF EXISTS motivo_no_ejecutada_detalle;
--    ALTER TABLE public.conv_informe_secciones DROP COLUMN IF EXISTS motivo_no_ejecutada;
-- ============================================================

DO $$
DECLARE
  r record;
BEGIN
  -- a) CHECK de informes.concepto_general. El original era un CHECK en línea
  --    (nombre automático `informes_concepto_general_check`, 009); se borra
  --    cualquier CHECK de la tabla que mencione la columna, por si tuviera
  --    otro nombre, y se crea con nombre fijo.
  FOR r IN
    SELECT con.conname
      FROM pg_constraint con
     WHERE con.conrelid = 'public.informes'::regclass
       AND con.contype = 'c'
       AND pg_get_constraintdef(con.oid) ILIKE '%concepto_general%'
  LOOP
    EXECUTE format('ALTER TABLE public.informes DROP CONSTRAINT %I', r.conname);
  END LOOP;

  ALTER TABLE public.informes
    ADD CONSTRAINT informes_concepto_general_check
    CHECK (concepto_general IN ('FAVORABLE', 'NO_FAVORABLE', 'CONDICIONADO'));

  -- b) Motivo de la prueba no ejecutada.
  ALTER TABLE public.conv_informe_secciones
    ADD COLUMN IF NOT EXISTS motivo_no_ejecutada text;
  ALTER TABLE public.conv_informe_secciones
    ADD COLUMN IF NOT EXISTS motivo_no_ejecutada_detalle text;

  ALTER TABLE public.conv_informe_secciones
    DROP CONSTRAINT IF EXISTS conv_informe_secciones_motivo_no_ejecutada_check;
  ALTER TABLE public.conv_informe_secciones
    ADD CONSTRAINT conv_informe_secciones_motivo_no_ejecutada_check
    CHECK (motivo_no_ejecutada IN (
      'falla_componente',
      'equipo_no_disponible',
      'falta_accesorios',
      'condiciones_instalacion',
      'otro'
    ));

  RAISE NOTICE '062: concepto_general admite CONDICIONADO; motivo_no_ejecutada listo';
END $$;
