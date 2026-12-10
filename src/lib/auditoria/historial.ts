import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/types";

// ============================================================
//  Historial de cambios (auditoría server-side, migración 055)
//  Las filas las escribe un trigger en Postgres; acá solo se leen.
//  Solo online: la auditoría no se sincroniza a Dexie.
// ============================================================

export type FilaAuditoria = Database["public"]["Tables"]["auditoria_cambios"]["Row"];

export interface CambioCampo {
  campo: string;
  antes: string;
  despues: string;
}

/** Mismo criterio que `is_admin()`, que gobierna la RLS de lectura. */
const CARGOS_CON_AUDITORIA = ["coordinador", "programador"];

export function puedeVerAuditoria(cargo: string | null | undefined): boolean {
  return !!cargo && CARGOS_CON_AUDITORIA.includes(cargo);
}

export const ETIQUETA_TABLA: Record<string, string> = {
  clientes: "Cliente",
  sedes: "Sede",
  ubicaciones_rx: "Ubicación",
  contactos: "Contacto",
};

const LIMITE_HISTORIAL = 200;

export async function cargarHistorial(
  supabase: SupabaseClient<Database>,
  registroIds: string[]
): Promise<FilaAuditoria[]> {
  if (registroIds.length === 0) return [];
  const { data, error } = await supabase
    .from("auditoria_cambios")
    .select("*")
    .in("registro_id", registroIds)
    .order("fecha", { ascending: false })
    .limit(LIMITE_HISTORIAL);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Campos modificados de un UPDATE. INSERT/DELETE se muestran como un solo evento. */
export function describirCambios(fila: FilaAuditoria): CambioCampo[] {
  if (fila.operacion !== "UPDATE" || !esObjeto(fila.cambios)) return [];
  return Object.entries(fila.cambios).flatMap(([campo, valor]) =>
    esObjeto(valor)
      ? [{ campo, antes: formatearValor(valor.antes), despues: formatearValor(valor.despues) }]
      : []
  );
}

export function formatearValor(valor: Json | undefined): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  if (typeof valor === "string") return valor;
  if (typeof valor === "boolean") return valor ? "Sí" : "No";
  return JSON.stringify(valor);
}

export function etiquetaCampo(campo: string): string {
  const texto = campo.replace(/_/g, " ");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function esObjeto(valor: Json | undefined): valor is { [key: string]: Json | undefined } {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}
