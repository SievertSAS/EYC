// ============================================================
//  Núcleo puro del parser de archivos RaySafe X2 (sin xlsx, sin DOM).
//  Soporta dos formatos:
//   - TSV exportado por el software RaySafe (cols fijas 4/6/8/10/12)
//   - Matriz de hoja XLSX (plantilla Sievert o export nativo), ya leída
//     por el adaptador `equipos/raysafe-archivo.ts`.
//  Separado de `convencional/raysafe-parser.ts` sin cambios de conducta.
// ============================================================

export interface RaysafeRow {
  numero: number;
  kv: number | null;
  dosis_mgy: number | null;
  tiempo_s: number | null;
  chr_mmal: number | null;
  rendimiento_mgy_min: number | null;
}

export interface RaysafePlantilla {
  principales: RaysafeRow[];
  conRejilla: RaysafeRow[];
  sinRejilla: RaysafeRow[];
  kerma: RaysafeRow[];
}

export function toNum(s: string | number | null | undefined): number | null {
  if (s == null || s === "") return null;
  const str = String(s).trim().replace(",", ".");
  const n = parseFloat(str);
  return isNaN(n) ? null : n;
}

/** Filas normalizadas desde la matriz de una hoja (`sheet_to_json` con header: 1). */
export function filasDesdeMatriz(raw: (string | number)[][]): RaysafeRow[] {
  // Detectar si es la plantilla Sievert: col A = "Grupo" o número de grupo (1-8),
  // col G = No. RaySafe. En ese caso los datos empiezan en offset 6.
  const hasNominals =
    raw.length > 1 &&
    (String(raw[0]?.[0] ?? "")
      .toLowerCase()
      .includes("grupo") ||
      String(raw[1]?.[0] ?? "")
        .toLowerCase()
        .includes("grupo"));
  const off = hasNominals ? 6 : 0; // offset hacia col G en plantilla Sievert

  const rows: RaysafeRow[] = [];
  for (const row of raw) {
    const no = parseInt(String(row[off] ?? ""), 10);
    if (isNaN(no) || no <= 0) continue;
    rows.push({
      numero: no,
      kv: toNum(row[off + 4]), // col K (kVp)
      dosis_mgy: toNum(row[off + 6]), // col M (mGy)
      tiempo_s: toNum(row[off + 8]), // col O (s)
      chr_mmal: toNum(row[off + 10]), // col Q (mm Al HVL)
      rendimiento_mgy_min: toNum(row[off + 12]), // col S (mGy/min)
    });
  }
  return rows;
}

// ── TSV (exportación nativa RaySafe) ──────────────────────────
export function parseRaysafeTsv(text: string): RaysafeRow[] {
  const rows: RaysafeRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cols = line.split("\t");
    const no = parseInt(cols[0], 10);
    if (isNaN(no) || no <= 0) continue;
    rows.push({
      numero: no,
      kv: toNum(cols[4] ?? ""),
      dosis_mgy: toNum(cols[6] ?? ""),
      tiempo_s: toNum(cols[8] ?? ""),
      chr_mmal: toNum(cols[10] ?? ""),
      rendimiento_mgy_min: toNum(cols[12] ?? ""),
    });
  }
  return rows;
}
