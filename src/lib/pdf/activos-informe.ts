// ============================================================
//  Activos estáticos del informe (logo y marca de agua)
//  Módulo hoja: lo comparten el generador CONVENCIONAL/legacy
//  (`generar-pre-informe.ts`, que lo re-exporta) y el generador PERIAPICAL,
//  sin ciclo de importación. NO debe importar `generar-pre-informe`.
// ============================================================

import { logger } from "@/lib/logger";

let _logoCache: string | null = null;
let _marcaAguaCache: string | null = null;

/** Vacía el cache del logo. Solo para tests (forzar la ruta de recarga). */
export function resetLogoCache(): void {
  _logoCache = null;
}

/** Vacía el cache de la marca de agua. Solo para tests. */
export function resetMarcaAguaCache(): void {
  _marcaAguaCache = null;
}

/**
 * Descarga un asset estático de `public/` como data URL. Si no está
 * disponible (404, sin red, contexto sin `fetch`), devuelve "" — un asset
 * faltante nunca debe impedir generar el PDF, solo omitirse.
 */
async function cargarAssetPublico(url: string, nombre: string): Promise<string> {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error ?? new Error("FileReader"));
      reader.readAsDataURL(blob);
    });
  } catch (err) {
    logger.warn("pdf", `No se pudo cargar ${nombre}; se omite`, err);
    return "";
  }
}

/**
 * Devuelve el logo del informe como data URL. Si el asset no está disponible
 * (404, sin red, contexto sin `fetch`), devuelve "" y deja que cada
 * `addImage` caiga en su fallback de texto: un logo faltante nunca debe
 * impedir generar el PDF. El resultado (incluido el "") se cachea.
 */
export async function getLogoBase64(): Promise<string> {
  if (_logoCache !== null) return _logoCache;
  _logoCache = await cargarAssetPublico("/logo-informe-v2.png", "el logo del informe");
  return _logoCache;
}

/**
 * Sello Sievert de marca de agua, solo para la versión oficial (no
 * pre-informe) — ver `esFinal` en `generarPreInforme`.
 */
export async function getMarcaAguaBase64(): Promise<string> {
  if (_marcaAguaCache !== null) return _marcaAguaCache;
  _marcaAguaCache = await cargarAssetPublico(
    "/marca-agua-sievert.png",
    "la marca de agua del informe"
  );
  return _marcaAguaCache;
}
