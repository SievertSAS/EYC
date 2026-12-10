import { inflateSync } from "node:zlib";

export function latin1(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return s;
}

/** Streams FlateDecode del PDF, ya descomprimidos y decodificados como latin1. */
export async function streamsInflados(blob: Blob): Promise<string[]> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const crudo = latin1(buf);
  const streams: string[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(crudo))) {
    const inicio = m.index + m[0].length;
    const fin = crudo.indexOf("endstream", inicio);
    if (fin < 0) break;
    try {
      streams.push(latin1(inflateSync(buf.subarray(inicio, fin))));
    } catch {
      // stream sin comprimir o no-Flate (ej. JPEG): ya está en el crudo
    }
    // Seguir después de "endstream": si no, "endstream\n" vuelve a matchear "stream\n".
    re.lastIndex = fin + "endstream".length;
  }
  return streams;
}

// El informe se genera comprimido (#123): los streams van con FlateDecode.
// Se devuelve el buffer crudo más cada stream descomprimido, así el texto
// dibujado (operadores `(str) Tj`) queda legible. Alcanza para tests de
// contrato: "¿el dato X llegó al documento?", sin snapshots de píxeles.
export async function pdfText(blob: Blob): Promise<string> {
  const crudo = latin1(new Uint8Array(await blob.arrayBuffer()));
  return [crudo, ...(await streamsInflados(blob))].join("\n");
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Solo los operandos de texto (`(..) Tj` / `[..] TJ`) de los streams
 * descomprimidos, una línea por operador. Sin cabecera del PDF (`/CreationDate`,
 * `/ID`) ni ruido de gráficos, y con los UUID normalizados: es la huella de
 * paridad del pre-informe (goldens en `__paridad__/`).
 */
export async function pdfTextoOperadores(blob: Blob): Promise<string> {
  const lineas: string[] = [];
  for (const stream of await streamsInflados(blob)) {
    for (const linea of stream.split(/\r?\n/)) {
      if (/\)\s*Tj$/.test(linea) || /\]\s*TJ$/.test(linea)) lineas.push(linea);
    }
  }
  return lineas.join("\n").replace(UUID_RE, "<uuid>") + "\n";
}
