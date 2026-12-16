import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const RUTA = join(process.cwd(), "supabase/migrations/058_periapical_datos.sql");
const sql = readFileSync(RUTA, "utf8");
const sqlSinComentarios = sql.replace(/--.*$/gm, "");

const TABLAS = [
  { tabla: "peri_colimacion", clave: "visita_id" },
  { tabla: "peri_procesamiento", clave: "visita_id" },
  { tabla: "peri_valores_base", clave: "equipo_id" },
] as const;

/** Sentencias CREATE TABLE ... ( ... ); de una tabla. */
function crearTabla(tabla: string): string {
  const m = sqlSinComentarios.match(
    new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tabla}\\s*\\(([\\s\\S]*?)\\n\\);`)
  );
  return m?.[1] ?? "";
}

describe("migración 058 (peri_*)", () => {
  it("termina con NOTIFY pgrst", () => {
    expect(sqlSinComentarios.trim()).toMatch(/NOTIFY pgrst, 'reload schema';$/);
  });

  it("documenta el rollback en la cabecera", () => {
    expect(sql).toMatch(/DROP TABLE IF EXISTS public\.peri_colimacion/);
  });

  it("no crea políticas _auth_* ni triggers de auditoría", () => {
    expect(sqlSinComentarios).not.toMatch(/_auth_insert|_auth_update|_auth_select/);
    expect(sqlSinComentarios).not.toMatch(/auditoria|audit/i);
  });

  it("no toca tablas compartidas conv_*", () => {
    expect(sqlSinComentarios).not.toMatch(/\bconv_[a-z_]+/);
  });

  describe.each(TABLAS)("$tabla", ({ tabla, clave }) => {
    it("define columnas base, deleted_at y clave UNIQUE", () => {
      const cuerpo = crearTabla(tabla);
      expect(cuerpo).toMatch(/id\s+UUID PRIMARY KEY DEFAULT gen_random_uuid\(\)/i);
      expect(cuerpo).toMatch(/deleted_at\s+TIMESTAMPTZ/i);
      expect(cuerpo).toMatch(/sync_status\s+TEXT NOT NULL DEFAULT 'synced'/i);
      expect(cuerpo).toMatch(/last_modified\s+TIMESTAMPTZ NOT NULL DEFAULT NOW\(\)/i);
      expect(cuerpo).toMatch(new RegExp(`${clave}\\s+UUID NOT NULL UNIQUE REFERENCES`, "i"));
    });

    it("crea trigger BEFORE INSERT OR UPDATE de last_modified", () => {
      expect(sqlSinComentarios).toMatch(
        new RegExp(
          `CREATE TRIGGER trg_${tabla}_modified\\s+BEFORE INSERT OR UPDATE ON public\\.${tabla}\\s+FOR EACH ROW EXECUTE FUNCTION update_last_modified\\(\\)`
        )
      );
    });

    it("habilita RLS con lectura y escritura", () => {
      expect(sqlSinComentarios).toMatch(
        new RegExp(`ALTER TABLE public\\.${tabla} ENABLE ROW LEVEL SECURITY`)
      );
      expect(sqlSinComentarios).toMatch(
        new RegExp(`CREATE POLICY "Lectura autenticada" ON public\\.${tabla}\\s+FOR SELECT`)
      );
      expect(sqlSinComentarios).toMatch(
        new RegExp(
          `CREATE POLICY "[^"]*[Ee]scritura[^"]*" ON public\\.${tabla}\\s+FOR (ALL|INSERT)`
        )
      );
    });

    it("restringe el DELETE físico al coordinador (RESTRICTIVE)", () => {
      expect(sqlSinComentarios).toMatch(
        new RegExp(
          `CREATE POLICY "${tabla}_delete_solo_coordinador"\\s+ON public\\.${tabla}\\s+AS RESTRICTIVE FOR DELETE`
        )
      );
      expect(sqlSinComentarios).toMatch(new RegExp(`CREATE POLICY "${tabla}_coordinador_delete"`));
    });

    it("otorga GRANTs explícitos", () => {
      expect(sqlSinComentarios).toMatch(
        new RegExp(`GRANT SELECT, INSERT, UPDATE, DELETE ON public\\.${tabla} TO authenticated`)
      );
      expect(sqlSinComentarios).toMatch(
        new RegExp(`GRANT ALL ON public\\.${tabla} TO service_role`)
      );
    });

    it("crea el índice de sync_status", () => {
      expect(sqlSinComentarios).toMatch(
        new RegExp(
          `CREATE INDEX IF NOT EXISTS ${tabla}_sync_idx\\s+ON public\\.${tabla} \\(sync_status\\)`
        )
      );
    });
  });

  it("peri_procesamiento restringe resultado", () => {
    expect(crearTabla("peri_procesamiento")).toMatch(
      /CHECK \(resultado IN \('Visible', 'No_visible', 'No_aplica'\)\)/
    );
  });

  it("peri_valores_base: visita_origen_id SET NULL y trigger de reinicio", () => {
    expect(crearTabla("peri_valores_base")).toMatch(
      /visita_origen_id\s+UUID REFERENCES public\.visitas\(id\) ON DELETE SET NULL/i
    );
    expect(sqlSinComentarios).toMatch(/FUNCTION public\.peri_valores_base_solo_coordinador\(\)/);
    expect(sqlSinComentarios).toMatch(
      /CREATE TRIGGER trg_peri_valores_base_solo_coordinador\s+BEFORE UPDATE ON public\.peri_valores_base/
    );
    expect(sqlSinComentarios).toMatch(/ERRCODE = '42501'/);
    expect(sqlSinComentarios).toMatch(/tecnico_asignado_equipo\(equipo_id\)/);
  });
});
