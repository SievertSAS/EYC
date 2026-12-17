import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ============================================================
//  Guarda de aislamiento (periapical-captura): los módulos PERIAPICAL no
//  importan nada de CONVENCIONAL ni de las pantallas grupo-*-modulo. Los
//  átomos compartidos viven en ../compartido; las tablas conv_* compartidas
//  se acceden por db, no por imports de convencional/.
//  (La guarda R3 de arquitectura.test.ts solo escanea src/lib/equipos.)
// ============================================================

const DIR = join(process.cwd(), "src/components/visita-modulos/periapical");

const RE_IMPORT = [
  /\bfrom\s*["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\bimport\s*["']([^"']+)["']/g,
];

function importsProhibidos(src: string): string[] {
  const specs = new Set<string>();
  for (const re of RE_IMPORT) for (const m of src.matchAll(re)) specs.add(m[1]);
  return [...specs].filter(
    (s) =>
      /(^|\/)equipos\/convencional(\/|$)/.test(s) ||
      /(^|\/)grupo-[a-e]-modulo$/.test(s) ||
      /(^|\/)(info|pre-informe)-modulo$/.test(s)
  );
}

function archivos(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(dir, e.name);
    if (e.isDirectory()) return archivos(ruta);
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.(ts|tsx)$/.test(e.name) ? [ruta] : [];
  });
}

describe("aislamiento de módulos PERIAPICAL", () => {
  it("detecta imports prohibidos (self-test de la guarda)", () => {
    expect(importsProhibidos(`import x from "@/lib/equipos/convencional/db/types";`)).toHaveLength(
      1
    );
    expect(importsProhibidos(`import { A } from "../grupo-a-modulo";`)).toHaveLength(1);
    expect(importsProhibidos(`import("../info-modulo")`)).toHaveLength(1);
    expect(importsProhibidos(`import { Alert } from "../compartido";`)).toEqual([]);
    expect(importsProhibidos(`import { x } from "@/lib/equipos/periapical/evaluacion";`)).toEqual(
      []
    );
  });

  it("ningún archivo de periapical/** importa convencional/ ni grupo-*-modulo", () => {
    const violaciones = archivos(DIR).flatMap((f) =>
      importsProhibidos(readFileSync(f, "utf8")).map((s) => `${f}: ${s}`)
    );
    expect(violaciones).toEqual([]);
  });
});
