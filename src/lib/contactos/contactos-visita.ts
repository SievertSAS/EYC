import { db, noBorrado } from "@/lib/db";
import type { Contacto, VisitaEjecucion } from "@/lib/db/types";

// ============================================================
//  Contactos por visita (#263)
//
//  Cada visita guarda QUÉ contacto del cliente ocupa cada cargo de
//  Información General (`visitas.contacto_*_id`, migración 061). Desde la
//  visita solo se elige o se crea un contacto; nunca se edita la fila
//  compartida del contacto (eso cambiaba todas las visitas del cliente).
//
//  Valor del enlace:
//   - `string`    → ese contacto (si está borrado o no existe: vacío).
//   - `null`      → sin contacto en ese cargo (el técnico lo vació, o el
//                   cliente no tenía uno cuando se creó / rellenó la visita).
//   - `undefined` → la fila local todavía no trae el enlace (dispositivo sin
//                   sincronizar desde la 061): se usa la regla de antes,
//                   `contactoPorCargoLegacy`, que es la misma del backfill.
// ============================================================

export const CARGOS_VISITA = [
  "medico_responsable",
  "tecnologo",
  "opr",
  "responsable_visita",
] as const;

export type CargoVisita = (typeof CARGOS_VISITA)[number];

export const CAMPO_CONTACTO_VISITA = {
  medico_responsable: "contacto_medico_responsable_id",
  tecnologo: "contacto_tecnologo_id",
  opr: "contacto_opr_id",
  responsable_visita: "contacto_responsable_visita_id",
} as const satisfies Record<CargoVisita, keyof VisitaEjecucion>;

export type CampoContactoVisita = (typeof CAMPO_CONTACTO_VISITA)[CargoVisita];

export type EnlacesContactosVisita = Record<CampoContactoVisita, string | null>;

/** Contacto que ocupa cada cargo en la visita (`undefined` = vacío). */
export type ContactosVisita = Record<CargoVisita, Contacto | undefined>;

/** Comparación por unidades de código, igual que IndexedDB ordena las claves string. */
function porId(a: Contacto, b: Contacto): number {
  const x = a.id ?? "";
  const y = b.id ?? "";
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Contactos no borrados ordenados por id (el orden en que Dexie los devuelve por `cliente_id`). */
export function contactosVivosOrdenados(contactos: Contacto[]): Contacto[] {
  return contactos.filter(noBorrado).sort(porId);
}

/**
 * Regla anterior a #263 (y del backfill de la 061): el contacto NO borrado del
 * cliente con ese cargo y menor id. `contactos` deben ser los del cliente.
 */
export function contactoPorCargoLegacy(
  contactos: Contacto[],
  cargo: CargoVisita
): Contacto | undefined {
  return contactosVivosOrdenados(contactos).find((c) => c.cargo === cargo);
}

/**
 * Contacto de cada cargo según los enlaces de la visita. `contactosCliente`:
 * los del cliente (la regla de respaldo solo mira estos); `otrosEnlazados`:
 * contactos enlazados que no son del cliente. Los borrados se excluyen.
 */
export function resolverContactosVisita(
  visita: VisitaEjecucion,
  contactosCliente: Contacto[],
  otrosEnlazados: Contacto[] = []
): ContactosVisita {
  const vivos = new Map(
    [...contactosCliente, ...otrosEnlazados].filter(noBorrado).map((c) => [c.id, c])
  );
  const out = {} as ContactosVisita;
  for (const cargo of CARGOS_VISITA) {
    const enlace = visita[CAMPO_CONTACTO_VISITA[cargo]];
    out[cargo] =
      enlace === undefined
        ? contactoPorCargoLegacy(contactosCliente, cargo)
        : enlace === null
          ? undefined
          : vivos.get(enlace);
  }
  return out;
}

/** Enlaces con los que nace una visita: el contacto de la regla por cargo, o null. */
export function enlacesContactosIniciales(contactosCliente: Contacto[]): EnlacesContactosVisita {
  const out = {} as EnlacesContactosVisita;
  for (const cargo of CARGOS_VISITA) {
    out[CAMPO_CONTACTO_VISITA[cargo]] = contactoPorCargoLegacy(contactosCliente, cargo)?.id ?? null;
  }
  return out;
}

/**
 * Lee de Dexie los contactos del cliente (vivos, por id) y resuelve los de la
 * visita. Un contacto enlazado de otro cliente igual se muestra: el enlace
 * de la visita manda.
 */
export async function cargarContactosVisita(
  visita: VisitaEjecucion,
  clienteId: string | undefined
): Promise<{ contactosCliente: Contacto[]; porCargo: ContactosVisita }> {
  const delCliente = clienteId
    ? await db.contactos.where("cliente_id").equals(clienteId).toArray()
    : [];
  const ids = new Set(delCliente.map((c) => c.id));
  const faltantes = CARGOS_VISITA.map((cargo) => visita[CAMPO_CONTACTO_VISITA[cargo]]).filter(
    (id): id is string => typeof id === "string" && !ids.has(id)
  );
  const enlazados = faltantes.length
    ? (await db.contactos.bulkGet(faltantes)).filter((c): c is Contacto => !!c)
    : [];
  return {
    contactosCliente: contactosVivosOrdenados(delCliente),
    porCargo: resolverContactosVisita(visita, delCliente, enlazados),
  };
}
