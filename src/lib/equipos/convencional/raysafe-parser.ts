// ============================================================
//  Parser de archivos RaySafe X2 — re-exports.
//  El núcleo puro vive en `equipos/pruebas/raysafe/parser.ts` y la lectura
//  de xlsx en `equipos/raysafe-archivo.ts`. Este módulo conserva la ruta y
//  los nombres exportados históricos (sin cambios de conducta).
// ============================================================

export {
  parseRaysafeTsv,
  type RaysafePlantilla,
  type RaysafeRow,
} from "@/lib/equipos/pruebas/raysafe/parser";
export { parseRaysafeFile, parseRaysafeXlsx } from "@/lib/equipos/raysafe-archivo";
