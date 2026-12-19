export function randomUUID(): string {
  return crypto.randomUUID();
}

/**
 * Namespace fijo de la app para los UUID v5 de filas sembradas por defecto.
 * NO cambiar: cambiarlo cambia todos los ids deterministas y dos dispositivos
 * con versiones distintas volverían a sembrar duplicados (#275).
 */
export const NAMESPACE_SIEVERT = "34f15768-b69c-492e-b4f0-b092c612fcf6";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidABytes(uuid: string): Uint8Array {
  if (!UUID_RE.test(uuid)) throw new Error(`uuidV5: namespace inválido (${uuid})`);
  const hex = uuid.replace(/-/g, "");
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

/**
 * UUID v5 (RFC 4122, SHA-1 sobre namespace + nombre) con `crypto.subtle`.
 * Determinista: el mismo nombre produce el mismo id en cualquier dispositivo.
 */
export async function uuidV5(
  nombre: string,
  namespace: string = NAMESPACE_SIEVERT
): Promise<string> {
  const ns = uuidABytes(namespace);
  const texto = new TextEncoder().encode(nombre);
  const entrada = new Uint8Array(ns.length + texto.length);
  entrada.set(ns);
  entrada.set(texto, ns.length);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-1", entrada));
  const b = hash.slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50; // versión 5
  b[8] = (b[8] & 0x3f) | 0x80; // variante RFC 4122
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
