import { readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { describe, expect, it } from "vitest";

// ============================================================
//  Guarda de arquitectura de imports (periapical-catalogo, PR1)
//
//  R1  pruebas/** solo importa rutas relativas dentro de pruebas/ (o el alias
//      @/lib/equipos/pruebas/*): sin Dexie, React, @/lib/db ni paquetes.
//  R2  pruebas/** no contiene literales de código de prueba ("2.4", "3.A.4").
//  R3  periapical/** no importa convencional/ (salvo PERMITIDAS_IMPORT).
//  R4  convencional/** no importa periapical/.
//
//  `analizarImports` es pura (texto + ruta relativa a src/lib/equipos); el
//  escaneo real recorre el árbol con readdirSync.
// ============================================================

const DIR_EQUIPOS = join(process.cwd(), "src/lib/equipos");
const ALIAS_EQUIPOS = "@/lib/equipos/";

export interface ImportPermitido {
  /** Ruta relativa a src/lib/equipos. */
  archivo: string;
  /** Especificador exacto tal como aparece en el código. */
  importacion: string;
  motivo: string;
}

/** Excepciones a R3/R4. Cada una exige un motivo no vacío. */
export const PERMITIDAS_IMPORT: readonly ImportPermitido[] = [
  {
    archivo: "periapical/db/types.ts",
    importacion: "@/lib/equipos/convencional/db/types",
    motivo:
      "Solo tipos: las tablas conv_* son compartidas con PERIAPICAL (tablas-compartidas.ts) y sus interfaces viven en convencional/db/types.",
  },
];

export interface Violacion {
  archivo: string;
  importacion: string;
  regla: "R1" | "R2" | "R3" | "R4";
  mensaje: string;
}

const RE_IMPORT = [
  /\bfrom\s*["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\bimport\s*["']([^"']+)["']/g,
];
const RE_CODIGO = /["'`](\d+\.\d+|\d+\.[A-Z]\.\d+)["'`]/;

/** Ruta del import relativa a src/lib/equipos, o null si apunta fuera. */
function resolverEquipos(archivo: string, spec: string): string | null {
  if (spec.startsWith(ALIAS_EQUIPOS)) return posix.normalize(spec.slice(ALIAS_EQUIPOS.length));
  if (spec.startsWith(".")) {
    const r = posix.normalize(posix.join(posix.dirname(archivo), spec));
    return r.startsWith("..") ? null : r;
  }
  return null;
}

function enCarpeta(ruta: string | null, carpeta: string): boolean {
  return ruta !== null && (ruta === carpeta || ruta.startsWith(`${carpeta}/`));
}

export function analizarImports(src: string, archivo: string): Violacion[] {
  const out: Violacion[] = [];
  const specs = new Set<string>();
  for (const re of RE_IMPORT) for (const m of src.matchAll(re)) specs.add(m[1]);

  const esPruebas = archivo.startsWith("pruebas/");
  const esPeri = archivo.startsWith("periapical/");
  const esConv = archivo.startsWith("convencional/");

  for (const spec of specs) {
    const destino = resolverEquipos(archivo, spec);
    if (esPruebas && !enCarpeta(destino, "pruebas")) {
      out.push({
        archivo,
        importacion: spec,
        regla: "R1",
        mensaje: `${archivo} importa "${spec}": pruebas/ solo puede importar desde pruebas/`,
      });
    }
    const permitida = PERMITIDAS_IMPORT.some(
      (p) => p.archivo === archivo && p.importacion === spec && p.motivo.trim() !== ""
    );
    if (esPeri && enCarpeta(destino, "convencional") && !permitida) {
      out.push({
        archivo,
        importacion: spec,
        regla: "R3",
        mensaje: `${archivo} importa "${spec}": periapical/ no puede importar convencional/`,
      });
    }
    if (esConv && enCarpeta(destino, "periapical")) {
      out.push({
        archivo,
        importacion: spec,
        regla: "R4",
        mensaje: `${archivo} importa "${spec}": convencional/ no puede importar periapical/`,
      });
    }
  }

  if (esPruebas) {
    const lit = RE_CODIGO.exec(src);
    if (lit) {
      out.push({
        archivo,
        importacion: lit[0],
        regla: "R2",
        mensaje: `${archivo} contiene el literal de código ${lit[0]}: el core no ramifica por código`,
      });
    }
  }
  return out;
}

describe("analizarImports (fixtures)", () => {
  it("R1: pruebas/ importando convencional/ falla nombrando archivo e import", () => {
    const v = analizarImports(
      'import { CHR_MIN } from "../../convencional/config-pruebas";',
      "pruebas/raysafe/chr.ts"
    );
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({
      regla: "R1",
      archivo: "pruebas/raysafe/chr.ts",
      importacion: "../../convencional/config-pruebas",
    });
    expect(v[0].mensaje).toContain("pruebas/raysafe/chr.ts");
    expect(v[0].mensaje).toContain("../../convencional/config-pruebas");
    // Un nivel menos: desde pruebas/x.ts, "../convencional/..." sale de pruebas/.
    expect(
      analizarImports('import { a } from "../convencional/config-pruebas";', "pruebas/x.ts")
    ).toHaveLength(1);
  });

  it("R1: bloquea alias de convencional, db, dexie, react y paquetes", () => {
    for (const spec of [
      "@/lib/equipos/convencional/evaluacion",
      "@/lib/db",
      "dexie",
      "react",
      "@/components/x",
    ]) {
      const v = analizarImports(`import x from "${spec}";`, "pruebas/a.ts");
      expect(v.map((x) => x.regla)).toEqual(["R1"]);
    }
  });

  it("R1: bloquea import dinámico y export-from", () => {
    expect(analizarImports('const m = await import("dexie");', "pruebas/a.ts")).toHaveLength(1);
    expect(analizarImports('export * from "../convencional/x";', "pruebas/a.ts")).toHaveLength(1);
  });

  it("R1: permite relativos y alias dentro de pruebas/", () => {
    const src = [
      'import { promedio } from "./estadistica";',
      'import type { Concepto } from "../tipos";',
      'import { x } from "@/lib/equipos/pruebas/tipos";',
    ].join("\n");
    expect(analizarImports(src, "pruebas/raysafe/kv.ts")).toEqual([]);
  });

  it("R2: literal de código en pruebas/ falla; números sueltos no", () => {
    expect(analizarImports('if (c === "2.4") return 1;', "pruebas/a.ts")[0]).toMatchObject({
      regla: "R2",
    });
    expect(analizarImports("if (c === '3.A.4') return 1;", "pruebas/a.ts")[0]).toMatchObject({
      regla: "R2",
    });
    expect(analizarImports("const x = 2.4; const y = 1.5;", "pruebas/a.ts")).toEqual([]);
  });

  it("R3: periapical/ importando convencional/ falla", () => {
    const v = analizarImports(
      'import { x } from "../convencional/config-pruebas";',
      "periapical/evaluacion.ts"
    );
    expect(v.map((x) => x.regla)).toEqual(["R3"]);
    expect(
      analizarImports('import { x } from "@/lib/equipos/convencional/a";', "periapical/b.ts")
    ).toHaveLength(1);
  });

  it("R3: la excepción de db/types.ts solo vale para su archivo e import", () => {
    const spec = "@/lib/equipos/convencional/db/types";
    expect(analizarImports(`import type { A } from "${spec}";`, "periapical/db/types.ts")).toEqual(
      []
    );
    expect(analizarImports(`import type { A } from "${spec}";`, "periapical/otro.ts")).toHaveLength(
      1
    );
    expect(
      analizarImports(
        'import { A } from "@/lib/equipos/convencional/evaluacion";',
        "periapical/db/types.ts"
      )
    ).toHaveLength(1);
  });

  it("R3: periapical/ puede importar pruebas/", () => {
    expect(
      analizarImports('import { x } from "../pruebas/kv";', "periapical/evaluacion.ts")
    ).toEqual([]);
  });

  it("R4: convencional/ importando periapical/ falla; pruebas/ no", () => {
    const v = analizarImports('import { x } from "../periapical/index";', "convencional/a.ts");
    expect(v.map((x) => x.regla)).toEqual(["R4"]);
    expect(analizarImports('import { x } from "../pruebas/kv";', "convencional/a.ts")).toEqual([]);
  });

  it("PERMITIDAS_IMPORT: cada entrada tiene motivo no vacío", () => {
    expect(PERMITIDAS_IMPORT.length).toBeGreaterThan(0);
    for (const p of PERMITIDAS_IMPORT) expect(p.motivo.trim()).not.toBe("");
  });
});

function listarFuentes(carpeta: string): string[] {
  return readdirSync(join(DIR_EQUIPOS, carpeta), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => posix.join(carpeta, f.split("\\").join("/")));
}

describe("escaneo real del árbol", () => {
  for (const carpeta of ["pruebas", "convencional", "periapical"]) {
    it(`${carpeta}/ cumple las reglas de import`, () => {
      const archivos = listarFuentes(carpeta);
      expect(archivos.length).toBeGreaterThan(0);
      const violaciones = archivos.flatMap((a) =>
        analizarImports(readFileSync(join(DIR_EQUIPOS, a), "utf8"), a)
      );
      expect(violaciones.map((v) => v.mensaje)).toEqual([]);
    });
  }
});
