-- ============================================================
--  055 — Auditoría de cambios en datos maestros (server-side)
--
--  Problema: desde Información General de una visita se editan
--  directamente el cliente, la sede, la ubicación y los contactos
--  (registros compartidos por todas sus visitas). Esas ediciones no
--  dejaban rastro: `change_logs` vive solo en el IndexedDB de cada
--  dispositivo (no está en el sync) y estos caminos ni siquiera lo usan.
--  Caso real (2026-12-10): un cliente y su sede aparecieron renombrados y
--  no hubo forma de saber quién ni cuándo.
--
--  Solución: un trigger AFTER INSERT/UPDATE/DELETE escribe en
--  `auditoria_cambios`. El autor sale del JWT de la request
--  (`auth.uid()`), así que no depende del cliente ni se puede falsificar,
--  y cubre cualquier camino de escritura (sync push, formularios, SQL).
--
--   - UPDATE: solo los campos que realmente cambiaron, como
--     {"campo": {"antes": ..., "despues": ...}}. Un re-push sin cambios
--     reales (solo `sync_status` / `last_modified`) no deja fila.
--   - INSERT / DELETE: snapshot de la fila (sin metadatos de sync).
--   - `fecha` es la hora en que el cambio llegó al servidor, no la de la
--     edición offline en el dispositivo.
--   - Ediciones sin JWT (SQL Editor, service role) quedan con autor NULL
--     y `rol` = 'anon'/'service_role' según el contexto.
--
--  Seguridad: los clientes no pueden insertar, modificar ni borrar filas
--  de auditoría (sin GRANT de escritura y sin políticas); solo
--  `is_admin()` (coordinador / programador) puede leerla. El trigger es
--  SECURITY DEFINER para poder escribir pese a eso.
--
--  Para auditar otra tabla, agregarla a la lista del bloque 4.
--  Idempotente.
--
--  Consulta típica:
--    SELECT fecha, usuario_nombre, operacion, cambios
--    FROM auditoria_cambios
--    WHERE tabla = 'clientes' AND registro_id = '<id>'
--    ORDER BY fecha DESC;
-- ============================================================

-- ─── 1. Tabla ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.auditoria_cambios (
  id             BIGSERIAL PRIMARY KEY,
  tabla          TEXT        NOT NULL,
  registro_id    TEXT        NOT NULL,
  operacion      TEXT        NOT NULL CHECK (operacion IN ('INSERT', 'UPDATE', 'DELETE')),
  cambios        JSONB       NOT NULL,
  -- Autor tal como llegó en el JWT. Sin FK a propósito: la auditoría debe
  -- sobrevivir aunque el usuario cambie o se borre.
  auth_uid       UUID,
  usuario_id     UUID,
  usuario_nombre TEXT,
  rol            TEXT,
  fecha          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auditoria_cambios_registro
  ON public.auditoria_cambios (tabla, registro_id, fecha DESC);
CREATE INDEX IF NOT EXISTS idx_auditoria_cambios_fecha
  ON public.auditoria_cambios (fecha DESC);

-- ─── 2. Permisos ────────────────────────────────────────────

ALTER TABLE public.auditoria_cambios ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.auditoria_cambios FROM anon, authenticated;
GRANT SELECT ON public.auditoria_cambios TO authenticated;

DROP POLICY IF EXISTS "Lectura auditoria admin" ON public.auditoria_cambios;
CREATE POLICY "Lectura auditoria admin" ON public.auditoria_cambios
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- ─── 3. Función del trigger ─────────────────────────────────

CREATE OR REPLACE FUNCTION public.registrar_auditoria_cambios()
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
BEGIN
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

  IF v_uid IS NOT NULL THEN
    SELECT id, nombre INTO v_usuario_id, v_usuario_nombre FROM public.usuarios WHERE auth_uid = v_uid LIMIT 1;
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

REVOKE ALL ON FUNCTION public.registrar_auditoria_cambios() FROM PUBLIC;

-- ─── 4. Tablas auditadas ────────────────────────────────────
--  Las editables desde Información General de la visita.

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['clientes', 'sedes', 'ubicaciones_rx', 'contactos'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_auditoria_cambios ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER trg_auditoria_cambios
         AFTER INSERT OR UPDATE OR DELETE ON public.%I
         FOR EACH ROW EXECUTE FUNCTION public.registrar_auditoria_cambios()',
      t
    );
  END LOOP;
END $$;
