import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PERMITIDAS, TABLAS_COMPARTIDAS } from "@/lib/equipos/tablas-compartidas";

const DIR_MIGRACIONES = join(process.cwd(), "supabase/migrations");
const PRIMERA_MIGRACION_ESCANEADA = 58;

type Regla = "ADD_COLUMN" | "DATOS_SIN_TIPO_EQUIPO";
interface Violacion {
  regla: Regla;
  fragmento: string;
}

function sinComentarios(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");
}

/**
 * Reglas 1 y 2 de la spec `shared-test-tables`, sobre el texto de una migración:
 * 1. ALTER TABLE <compartida> ... ADD COLUMN, o EXECUTE format(... ADD COLUMN ...)
 *    (SQL dinámico: no se puede saber la tabla, se marca siempre).
 * 2. UPDATE / DELETE FROM / INSERT INTO ... SELECT sobre una compartida sin
 *    predicado `tipo_equipo` en la misma sentencia.
 */
function analizarMigracion(sqlCrudo: string, tablas: readonly string[]): Violacion[] {
  const sql = sinComentarios(sqlCrudo);
  const violaciones: Violacion[] = [];
  const alt = tablas.join("|");

  const add = new RegExp(
    `ALTER\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?(?:ONLY\\s+)?(?:public\\.)?(?:${alt})\\b[^;]*?ADD\\s+COLUMN`,
    "gi"
  );
  for (const m of sql.matchAll(add)) violaciones.push({ regla: "ADD_COLUMN", fragmento: m[0] });

  for (const m of sql.matchAll(/EXECUTE\s+format\s*\([^;]*?ADD\s+COLUMN[^;]*/gi)) {
    violaciones.push({ regla: "ADD_COLUMN", fragmento: m[0] });
  }

  const datos = new RegExp(
    `(?:\\bUPDATE\\s+(?:public\\.)?(?:${alt})\\b|\\bDELETE\\s+FROM\\s+(?:public\\.)?(?:${alt})\\b|\\bINSERT\\s+INTO\\s+(?:public\\.)?(?:${alt})\\b)[^;]*`,
    "gi"
  );
  for (const m of sql.matchAll(datos)) {
    const esInsertValues = /^INSERT/i.test(m[0]) && !/\bSELECT\b/i.test(m[0]);
    if (esInsertValues) continue;
    if (!/tipo_equipo/i.test(m[0])) {
      violaciones.push({ regla: "DATOS_SIN_TIPO_EQUIPO", fragmento: m[0] });
    }
  }
  return violaciones;
}

describe("parser de reglas de tablas compartidas (fixtures)", () => {
  it("marca ALTER TABLE ... ADD COLUMN sobre una tabla compartida", () => {
    const v = analizarMigracion(
      "ALTER TABLE public.conv_mediciones ADD COLUMN IF NOT EXISTS solo_peri numeric;",
      TABLAS_COMPARTIDAS
    );
    expect(v.map((x) => x.regla)).toEqual(["ADD_COLUMN"]);
  });

  it("marca ADD COLUMN dentro de EXECUTE format", () => {
    const v = analizarMigracion(
      `DO $$ BEGIN EXECUTE format('ALTER TABLE %I ADD COLUMN x int', t); END $$;`,
      TABLAS_COMPARTIDAS
    );
    expect(v.map((x) => x.regla)).toEqual(["ADD_COLUMN"]);
  });

  it("marca UPDATE y DELETE sin tipo_equipo", () => {
    const v = analizarMigracion(
      "UPDATE public.conv_resultados_prueba SET x = 1;\nDELETE FROM conv_evidencias WHERE x;",
      TABLAS_COMPARTIDAS
    );
    expect(v.map((x) => x.regla)).toEqual(["DATOS_SIN_TIPO_EQUIPO", "DATOS_SIN_TIPO_EQUIPO"]);
  });

  it("marca INSERT ... SELECT sin tipo_equipo", () => {
    const v = analizarMigracion(
      "INSERT INTO conv_mediciones (id) SELECT id FROM visitas;",
      TABLAS_COMPARTIDAS
    );
    expect(v.map((x) => x.regla)).toEqual(["DATOS_SIN_TIPO_EQUIPO"]);
  });

  it("acepta UPDATE con predicado tipo_equipo", () => {
    const v = analizarMigracion(
      `UPDATE conv_resultados_prueba r SET x = 1 FROM visitas vi
       JOIN equipos e ON e.id = vi.equipo_id WHERE e.tipo_equipo = 'CONVENCIONAL';`,
      TABLAS_COMPARTIDAS
    );
    expect(v).toEqual([]);
  });

  it("ignora comentarios, tablas propias y policies FOR UPDATE", () => {
    const v = analizarMigracion(
      `-- ALTER TABLE conv_mediciones ADD COLUMN x int;
       ALTER TABLE public.peri_colimacion ADD COLUMN x int;
       CREATE POLICY p ON public.conv_mediciones FOR UPDATE TO authenticated USING (true);
       CREATE TRIGGER t BEFORE INSERT OR UPDATE ON public.conv_mediciones FOR EACH ROW EXECUTE FUNCTION f();`,
      TABLAS_COMPARTIDAS
    );
    expect(v).toEqual([]);
  });
});

describe("cumplimiento de las migraciones >= 058", () => {
  const archivos = readdirSync(DIR_MIGRACIONES)
    .filter((f) => f.endsWith(".sql"))
    .filter((f) => Number.parseInt(f.slice(0, 3), 10) >= PRIMERA_MIGRACION_ESCANEADA);

  it("escanea al menos la 058", () => {
    expect(archivos.some((f) => f.startsWith("058_"))).toBe(true);
  });

  it("ninguna migración viola las reglas sin entrada justificada en PERMITIDAS", () => {
    const sinPermiso: string[] = [];
    for (const archivo of archivos) {
      const sql = readFileSync(join(DIR_MIGRACIONES, archivo), "utf8");
      for (const v of analizarMigracion(sql, TABLAS_COMPARTIDAS)) {
        const permitida = PERMITIDAS.some((p) => p.archivo === archivo && p.regla === v.regla);
        if (!permitida) sinPermiso.push(`${archivo} [${v.regla}] ${v.fragmento.slice(0, 80)}`);
      }
    }
    expect(sinPermiso).toEqual([]);
  });

  it("toda entrada de PERMITIDAS trae una justificación no vacía", () => {
    for (const p of PERMITIDAS) expect(p.motivo.trim().length).toBeGreaterThan(0);
  });
});

describe("TABLAS_COMPARTIDAS", () => {
  it("declara las 9 tablas compartidas, todas conv_*", () => {
    expect([...TABLAS_COMPARTIDAS].sort()).toEqual(
      [
        "conv_levantamiento_setup",
        "conv_mediciones",
        "conv_inspeccion_items",
        "conv_elementos_proteccion",
        "conv_raysafe_setup",
        "conv_raysafe_mediciones",
        "conv_informe_secciones",
        "conv_resultados_prueba",
        "conv_evidencias",
      ].sort()
    );
  });

  it("las columnas de cada tabla compartida (types.ts) coinciden con el snapshot", () => {
    const types = readFileSync(join(process.cwd(), "src/lib/supabase/types.ts"), "utf8");
    const columnas: Record<string, string[]> = {};
    for (const tabla of [...TABLAS_COMPARTIDAS].sort()) {
      const m = types.match(
        new RegExp(`\\n {6}${tabla}: \\{\\n {8}Row: \\{\\n([\\s\\S]*?)\\n {8}\\};`)
      );
      columnas[tabla] = (m?.[1] ?? "")
        .split("\n")
        .map((l) => l.trim().split(":")[0])
        .filter(Boolean);
    }
    expect(columnas).toMatchSnapshot();
  });
});
