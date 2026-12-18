// Goldens del informe PERIAPICAL (FT-LEC-6a): P1 (fijo) y P2 (portátil).
//
// Genera el PDF de una visita PERIAPICAL sintética y compara solo los operandos de
// texto contra `__paridad__/P1.txt` y `P2.txt`. Datos 100 % sintéticos (sin nombres, cédulas ni
// licencias reales). Mismas reglas que `pre-informe-paridad.test.ts`: con `CI=true`
// un golden ausente FALLA; localmente se crea y se REVISA a mano antes de commitear.
// NUNCA correr con `-u` para "arreglar" un diff.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import path from "node:path";
import { resetTestDb } from "@/test/db-reset";
import { sembrarPeriSintetica } from "@/test/peri-sintetica";
import { pdfTextoOperadores } from "@/test/pdf-text";
import { plantillaPeri } from "@/test/plantilla-peri";
import { generarPreInforme, resetLogoCache, resetMarcaAguaCache } from "./generar-pre-informe";

const AHORA = "2026-11-15T10:00:00.000Z";

// Evidencias y fotos del equipo: se resuelven por `url_storage` con un PNG válido de 1x1.
const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
vi.mock("@/lib/supabase/storage", () => ({
  descargarEvidencia: vi.fn(
    async (path: string | null | undefined) =>
      path &&
      new Blob([Uint8Array.from(atob(PNG_1X1), (c) => c.charCodeAt(0))], { type: "image/png" })
  ),
}));
vi.mock("@/lib/pdf/imagen-pdf", () => ({
  reducirParaPdf: vi.fn(async (b: Blob) => b),
}));

vi.stubGlobal(
  "createImageBitmap",
  vi.fn(async () => ({ width: 40, height: 20 }))
);
vi.stubGlobal(
  "fetch",
  vi.fn().mockResolvedValue({
    ok: true,
    blob: async () =>
      new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" }),
  })
);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(AHORA));
  await resetTestDb();
  resetLogoCache();
  resetMarcaAguaCache();
});
afterEach(() => vi.useRealTimers());

/** Genera el PDF de la visita sintética y devuelve su texto de operadores. */
async function textoDelInforme(portatil: boolean): Promise<string> {
  const visitaId = await sembrarPeriSintetica({ portatil });
  const blob = await generarPreInforme(visitaId, {
    plantilla: plantillaPeri(portatil ? "PERIAPICAL_PORTATIL" : "PERIAPICAL"),
    usuarioGeneradorId: "u-generador-sint",
  });
  expect(blob).not.toBeNull();
  return pdfTextoOperadores(blob!);
}

/** Higiene común: sin placeholders de la plantilla, sin no finitos, sin radiografía general. */
function expectTextoLimpio(texto: string) {
  expect(texto).not.toMatch(/XXXXX|#DIV\/0!|NaN|Infinity|undefined/);
  expect(texto).not.toMatch(/radiografía general|RADIOLOGÍA GENERAL/i);
}

describe("goldens del informe PERIAPICAL", () => {
  it("P1 (fijo, borrador)", async () => {
    const texto = await textoDelInforme(false);
    expectTextoLimpio(texto);
    // Orden de la carcasa: portada y CONTENIDO primero; luego los títulos del
    // cuerpo (última aparición, para no confundirlos con las filas del CONTENIDO).
    const portada = [texto.indexOf("Informe T"), texto.indexOf("(CONTENIDO)")];
    const cuerpo = [
      "(INFORMACIÓN DE LA PRÁCTICA)",
      "(INTRODUCCIÓN)",
      "(3.A. PRUEBAS DE CONTROL DE CALIDAD EN RADIOLOGÍA INTRAORAL)",
      "(RESUMEN DE RESULTADOS)",
      "(CONCEPTO)",
      "(ACCIONES CORRECTIVAS)",
      "(FIRMAS)",
    ].map((t) => texto.lastIndexOf(t));
    const orden = [...portada, ...cuerpo];
    expect(orden.every((i) => i >= 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);

    await expect(texto).toMatchFileSnapshot(path.join("__paridad__", "P1.txt"));
  });

  it("P2 (portátil, borrador)", async () => {
    const texto = await textoDelInforme(true);
    expectTextoLimpio(texto);
    await expect(texto).toMatchFileSnapshot(path.join("__paridad__", "P2.txt"));
  });

  it("P2 es igual a P1 salvo los campos propios del tipo de instalación", async () => {
    const fijo = (await textoDelInforme(false)).split("\n");
    await resetTestDb();
    resetLogoCache();
    resetMarcaAguaCache();
    const portatil = (await textoDelInforme(true)).split("\n");
    expect(portatil).toHaveLength(fijo.length);
    const distintas = fijo.flatMap((linea, i) => (linea === portatil[i] ? [] : [portatil[i]]));
    // Portada ("... intraoral portátil") y "Foco grueso" del tubo (No aplica en portátil).
    expect(distintas.map((l) => l.replace(/ Tj$/, ""))).toEqual([
      "(Equipo de radiografía intraoral portátil)",
      "(No aplica)",
    ]);
  });
});
