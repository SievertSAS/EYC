"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { useDb } from "@/components/db-provider";
import { useRole } from "@/components/role-provider";
import {
  coordinadorPuedeHabilitar,
  permisoPruebas,
  type PermisoPruebas,
} from "@/lib/workflow/permiso-captura";

// ─── Desbloqueo del coordinador: estado de sesión por visita, sin persistencia ───
const desbloqueadas = new Set<string>();
const oyentes = new Set<() => void>();
function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}
function emitir() {
  for (const o of oyentes) o();
}
function habilitarEdicionCoordinador(visitaId: string) {
  desbloqueadas.add(visitaId);
  emitir();
}
/** Solo para tests: olvida los desbloqueos de la sesión. */
export function reiniciarDesbloqueoCoordinador() {
  desbloqueadas.clear();
  emitir();
}

/**
 * Permiso del usuario activo sobre las PRUEBAS de esta visita (ver
 * `permisoPruebas`). Mientras la visita o el rol no han cargado, todo es
 * `false`: ningún efecto siembra ni escribe hasta saberlo.
 */
export function usePermisoPruebas(visitaId: string): PermisoPruebas {
  const { isReady } = useDb();
  const { role } = useRole();
  const visita = useLiveQuery(
    async () => (isReady && visitaId ? ((await db.visitas.get(visitaId)) ?? null) : undefined),
    [isReady, visitaId]
  );
  const desbloqueadoCoordinador = useSyncExternalStore(
    suscribir,
    () => desbloqueadas.has(visitaId),
    () => false
  );
  return permisoPruebas({
    visita,
    usuarioId: role?.usuarioId,
    cargo: role?.cargo,
    desbloqueadoCoordinador,
  });
}

/**
 * Envuelve un módulo de pruebas. El técnico asignado (en progreso) no ve nada
 * extra. Los demás ven un aviso y los controles deshabilitados
 * (`fieldset disabled`); el coordinador puede "Habilitar edición" de las filas
 * existentes (nunca siembra) y entonces ve el indicador "Editando como coordinador".
 * `tablas` son las tablas por visita del módulo: sin filas, el coordinador
 * recibe el aviso de que el técnico debe abrir el módulo primero.
 */
export function SoloTecnicoAsignado({
  visitaId,
  tablas,
  children,
}: {
  visitaId: string;
  tablas: readonly string[];
  children: ReactNode;
}) {
  const { isReady } = useDb();
  const { role } = useRole();
  const { puedeEditar, puedeSembrar } = usePermisoPruebas(visitaId);
  const info = useLiveQuery(async () => {
    if (!isReady || !visitaId) return null;
    const visita = await db.visitas.get(visitaId);
    if (!visita) return null;
    let filas = 0;
    for (const t of tablas) filas += await db.table(t).where("visita_id").equals(visitaId).count();
    return { estado: visita.estado_visita, filas };
  }, [isReady, visitaId]);

  if (puedeSembrar || !info) return <>{children}</>;

  const esCoordinador = role?.cargo === "coordinador";
  const sinFilas = esCoordinador && info.filas === 0;
  const aviso = sinFilas ? (
    <p
      data-testid="aviso-tecnico-debe-abrir"
      className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600"
    >
      Este módulo aún no tiene datos: el técnico asignado debe abrirlo primero.
    </p>
  ) : null;

  if (puedeEditar) {
    return (
      <>
        <div
          role="status"
          data-testid="indicador-edicion-coordinador"
          className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-800"
        >
          Editando como coordinador
        </div>
        {aviso}
        {children}
      </>
    );
  }

  return (
    <>
      <div
        role="status"
        data-testid="aviso-solo-lectura-pruebas"
        className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800"
      >
        <span>
          Solo el técnico asignado puede editar esta prueba. Estás viendo los datos en modo lectura.
        </span>
        {esCoordinador && coordinadorPuedeHabilitar(info.estado) && !sinFilas && (
          <button
            type="button"
            data-testid="habilitar-edicion-coordinador"
            onClick={() => habilitarEdicionCoordinador(visitaId)}
            className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
          >
            Habilitar edición (coordinador)
          </button>
        )}
      </div>
      {aviso}
      <fieldset disabled data-testid="pruebas-solo-lectura" className="m-0 min-w-0 border-0 p-0">
        {children}
      </fieldset>
    </>
  );
}
