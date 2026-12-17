// ============================================================
//  Lectura de archivos RaySafe (adaptador de E/S).
//  El núcleo puro vive en `pruebas/raysafe/parser.ts`; aquí solo se lee el
//  archivo. `xlsx` se importa dinámicamente para que siga code-split.
// ============================================================

import {
  filasDesdeMatriz,
  parseRaysafeTsv,
  type RaysafePlantilla,
  type RaysafeRow,
} from "@/lib/equipos/pruebas/raysafe/parser";

function wsToRows(ws: import("xlsx").WorkSheet): RaysafeRow[] {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const XLSX = require("xlsx") as typeof import("xlsx");
  const raw = XLSX.utils.sheet_to_json<(string | number)[]>(ws, { header: 1, defval: "" });
  return filasDesdeMatriz(raw);
}

// ── XLSX plantilla Sievert (multi-hoja) ───────────────────────
// Detecta si el archivo tiene la hoja "Paso2_Principales".
// Si sí, lee las 4 hojas y retorna RaysafePlantilla.
// Si no (archivo RaySafe nativo exportado como xlsx), lee solo hoja 0.
export async function parseRaysafeXlsx(
  file: File
): Promise<{ tipo: "plantilla"; data: RaysafePlantilla } | { tipo: "simple"; data: RaysafeRow[] }> {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });

  if (wb.SheetNames.includes("Paso2_Principales")) {
    return {
      tipo: "plantilla",
      data: {
        principales: wsToRows(wb.Sheets["Paso2_Principales"]),
        conRejilla: wsToRows(wb.Sheets["Paso3_ConRejilla"] ?? {}),
        sinRejilla: wsToRows(wb.Sheets["Paso4_SinRejilla"] ?? {}),
        kerma: wsToRows(wb.Sheets["Paso5_Kerma"] ?? {}),
      },
    };
  }

  // Archivo nativo RaySafe exportado como xlsx: leer primera hoja
  return { tipo: "simple", data: wsToRows(wb.Sheets[wb.SheetNames[0]]) };
}

// ── Entrada unificada para carga por paso individual ──────────
export async function parseRaysafeFile(file: File): Promise<RaysafeRow[]> {
  if (file.name.endsWith(".xlsx") || file.name.endsWith(".xls")) {
    const result = await parseRaysafeXlsx(file);
    return result.tipo === "plantilla" ? result.data.principales : result.data;
  }
  const text = await file.text();
  return parseRaysafeTsv(text);
}
