import { vi } from "vitest";
import { db } from "@/lib/db";

// ============================================================
//  Mock de `@/lib/supabase/sync-engine` que ESCRIBE en Dexie.
//
//  Los tests de módulos de captura necesitan verificar lo persistido sin
//  tocar la red: `updateAndSync`/`deleteAndSync` aplican el patch a la tabla
//  local (igual que el motor real, sin el push) y todas las funciones son
//  `vi.fn` para inspeccionar las llamadas.
//
//  Uso (la factory de vi.mock se hoistea, por eso el import dinámico):
//    vi.mock("@/lib/supabase/sync-engine", async () =>
//      (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
//    );
// ============================================================

function tablaLocal(nombre: string) {
  return (db.tables.find((t) => t.name === nombre) ?? null) as ReturnType<typeof db.table> | null;
}

export function crearSyncEngineMock() {
  const updateAndSync = vi.fn(
    async (
      tabla: string,
      id: string,
      patch: Record<string, unknown>,
      opts: { conservarSemilla?: boolean } = {}
    ): Promise<void> => {
      await tablaLocal(tabla)?.update(id, {
        ...patch,
        // Igual que el motor real: editar quita la marca de semilla (#275).
        ...(opts.conservarSemilla ? {} : { semilla_local: undefined }),
        sync_status: "pending",
        last_modified: new Date().toISOString(),
      });
    }
  );
  const deleteAndSync = vi.fn(async (tabla: string, id: string): Promise<void> => {
    await updateAndSync(tabla, id, { deleted_at: new Date().toISOString() });
  });
  const pushSingle = vi.fn(async (_tabla: string, _id: string): Promise<boolean> => false);
  // Consulta previa a sembrar: sin red en los tests de módulos → nada remoto.
  const prepararSiembra = vi.fn(
    async (_tabla: string, _visitaId: string): Promise<Record<string, unknown>[]> => []
  );
  return { updateAndSync, deleteAndSync, pushSingle, prepararSiembra };
}
