-- ============================================================
--  057 — Trigger de `last_modified` en conv_equipo_valores_base
--
--  Problema: la 016 creó `trg_<tabla>_modified` (BEFORE INSERT OR UPDATE →
--  update_last_modified()) en todas las tablas de sync que existían. La
--  034 creó `conv_equipo_valores_base` después y no lo agregó.
--
--  El push quita `last_modified` del registro (LOCAL_ONLY_FIELDS en
--  sync-engine.ts): esa columna la mantiene solo el servidor. Sin el
--  trigger, editar un valor base (MTF, dosis base 2.21, …) actualiza el
--  dato pero deja la fecha vieja, y el pull incremental de los demás
--  dispositivos (`last_modified > último sync`) nunca lo trae: cada
--  dispositivo sigue con su copia anterior.
--
--  Solución: el mismo trigger de la 016. Además se avanza `last_modified`
--  de las filas vivas para que los dispositivos traigan, en el próximo
--  pull, las ediciones hechas antes de esta migración.
--
--  Idempotente.
-- ============================================================

DROP TRIGGER IF EXISTS trg_conv_equipo_valores_base_modified
  ON public.conv_equipo_valores_base;

CREATE TRIGGER trg_conv_equipo_valores_base_modified
  BEFORE INSERT OR UPDATE ON public.conv_equipo_valores_base
  FOR EACH ROW EXECUTE FUNCTION update_last_modified();

-- Re-sincronizar lo editado antes del trigger: el UPDATE pasa por el
-- trigger y deja last_modified = now() en cada fila viva.
UPDATE public.conv_equipo_valores_base
SET last_modified = now()
WHERE deleted_at IS NULL;
