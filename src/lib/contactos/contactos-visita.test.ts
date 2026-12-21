import { beforeEach, describe, expect, it } from "vitest";
import { db, noBorrado } from "@/lib/db";
import type { Contacto, VisitaEjecucion } from "@/lib/db/types";
import { randomUUID } from "@/lib/uuid";
import { resetTestDb } from "@/test/db-reset";
import {
  CAMPO_CONTACTO_VISITA,
  CARGOS_VISITA,
  cargarContactosVisita,
  contactoPorCargoLegacy,
  enlacesContactosIniciales,
  resolverContactosVisita,
} from "./contactos-visita";

// ============================================================
//  #263 — contactos por visita. `contactoPorCargoLegacy` es la regla que la
//  app usaba ANTES (y la que replica el backfill de la migración 061):
//  primer contacto NO borrado del cliente con ese cargo en el orden de Dexie
//  (índice `cliente_id` → clave primaria). Estos tests fijan que esa regla
//  es "menor id" y que el enlace de la visita la reemplaza solo cuando
//  existe (`undefined` = visita local aún sin enlace → regla vieja).
// ============================================================

const CLIENTE = "a0000000-0000-0000-0000-000000000001";

function contacto(over: Partial<Contacto> & { id: string }): Contacto {
  return { cliente_id: CLIENTE, nombre: over.id, para_programar: false, ...over };
}

/** Lo que hacía info-modulo antes de #263 (`getContacto`), contra Dexie real. */
async function getContactoComoAntes(cargo: string) {
  const contactos = (await db.contactos.where("cliente_id").equals(CLIENTE).toArray()).filter(
    noBorrado
  );
  return contactos.find((c) => c.cargo === cargo);
}

const visitaBase: VisitaEjecucion = {
  id: "d0000000-0000-0000-0000-000000000001",
  solicitud_id: "b0000000-0000-0000-0000-000000000001",
  estado_visita: "asignada",
  sync_status: "synced",
  last_modified: "2026-01-01T00:00:00.000Z",
};

describe("contactoPorCargoLegacy — paridad con la regla de antes (y con la 061)", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it("elige el menor id NO borrado, no el primero creado ni insertado", async () => {
    const filas = [
      contacto({ id: "c0000000-0000-0000-0000-00000000000c", cargo: "medico_responsable" }),
      contacto({
        id: "c0000000-0000-0000-0000-000000000009",
        cargo: "medico_responsable",
        deleted_at: "2026-02-01",
      }),
      contacto({ id: "c0000000-0000-0000-0000-00000000000b", cargo: "medico_responsable" }),
    ];
    await db.contactos.bulkAdd(filas);

    expect(contactoPorCargoLegacy(filas, "medico_responsable")?.id).toBe(
      "c0000000-0000-0000-0000-00000000000b"
    );
    expect((await getContactoComoAntes("medico_responsable"))?.id).toBe(
      "c0000000-0000-0000-0000-00000000000b"
    );
  });

  it("coincide con la lectura de Dexie de antes para ids aleatorios en todos los cargos", async () => {
    const cargos: Contacto["cargo"][] = [...CARGOS_VISITA, "representante", "otro", undefined];
    const filas: Contacto[] = Array.from({ length: 200 }, (_, i) =>
      contacto({
        id: randomUUID(),
        cargo: cargos[i % cargos.length],
        ...(i % 5 === 0 ? { deleted_at: "2026-02-01" } : {}),
      })
    );
    // Otro cliente con los mismos cargos: no debe cruzarse.
    const ajenas = CARGOS_VISITA.map((cargo, i) =>
      contacto({ id: "00000000-0000-0000-0000-00000000000" + i, cargo, cliente_id: "x" })
    );
    await db.contactos.bulkAdd([...filas, ...ajenas]);

    for (const cargo of CARGOS_VISITA) {
      const antes = await getContactoComoAntes(cargo);
      expect(antes, cargo).toBeDefined();
      expect(contactoPorCargoLegacy(filas, cargo)?.id, cargo).toBe(antes?.id);
    }
  });

  it("sin contacto vivo en el cargo devuelve undefined", () => {
    const filas = [
      contacto({ id: "c1", cargo: "tecnologo", deleted_at: "2026-01-01" }),
      contacto({ id: "c2", cargo: "otro" }),
    ];
    expect(contactoPorCargoLegacy(filas, "tecnologo")).toBeUndefined();
  });
});

describe("resolverContactosVisita", () => {
  const med = contacto({ id: "m1", cargo: "medico_responsable", nombre: "Médico 1" });
  const med2 = contacto({ id: "m2", cargo: "medico_responsable", nombre: "Médico 2" });
  const borrado = contacto({ id: "m0", cargo: "medico_responsable", deleted_at: "2026-01-01" });
  const opr = contacto({ id: "o1", cargo: "opr" });

  it("campo ausente (undefined): cae a la regla de antes", () => {
    const r = resolverContactosVisita(visitaBase, [med2, med, opr]);
    expect(r.medico_responsable?.id).toBe("m1");
    expect(r.opr?.id).toBe("o1");
    expect(r.tecnologo).toBeUndefined();
  });

  it("null explícito (el técnico lo vació): vacío, SIN regla de respaldo", () => {
    const r = resolverContactosVisita({ ...visitaBase, contacto_medico_responsable_id: null }, [
      med,
    ]);
    expect(r.medico_responsable).toBeUndefined();
  });

  it("id enlazado: ese contacto aunque no sea el de la regla ni tenga ese cargo", () => {
    const r = resolverContactosVisita(
      { ...visitaBase, contacto_medico_responsable_id: "m2", contacto_opr_id: "m1" },
      [med, med2]
    );
    expect(r.medico_responsable?.id).toBe("m2");
    expect(r.opr?.id).toBe("m1");
  });

  it("contacto enlazado borrado o inexistente: vacío", () => {
    const r = resolverContactosVisita(
      { ...visitaBase, contacto_medico_responsable_id: "m0", contacto_opr_id: "zz" },
      [borrado, med, opr]
    );
    expect(r.medico_responsable).toBeUndefined();
    expect(r.opr).toBeUndefined();
  });
});

describe("enlacesContactosIniciales (visitas nuevas)", () => {
  it("enlaza el contacto de la regla por cargo y deja null donde no hay", () => {
    const filas = [
      contacto({ id: "t2", cargo: "tecnologo" }),
      contacto({ id: "t1", cargo: "tecnologo" }),
      contacto({ id: "r1", cargo: "responsable_visita", deleted_at: "2026-01-01" }),
    ];
    expect(enlacesContactosIniciales(filas)).toEqual({
      contacto_medico_responsable_id: null,
      contacto_tecnologo_id: "t1",
      contacto_opr_id: null,
      contacto_responsable_visita_id: null,
    });
  });

  it("un campo por cargo de Información General", () => {
    expect(Object.keys(CAMPO_CONTACTO_VISITA).sort()).toEqual([...CARGOS_VISITA].sort());
  });
});

describe("cargarContactosVisita (Dexie)", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it("devuelve los contactos vivos del cliente ordenados por id y los de la visita", async () => {
    await db.contactos.bulkAdd([
      contacto({ id: "m2", cargo: "medico_responsable" }),
      contacto({ id: "m1", cargo: "medico_responsable", deleted_at: "2026-01-01" }),
      contacto({ id: "o1", cargo: "opr" }),
      contacto({ id: "x1", cargo: "opr", cliente_id: "otro-cliente" }),
    ]);

    const r = await cargarContactosVisita({ ...visitaBase, contacto_opr_id: "x1" }, CLIENTE);

    expect(r.contactosCliente.map((c) => c.id)).toEqual(["m2", "o1"]);
    expect(r.porCargo.medico_responsable?.id).toBe("m2");
    // El enlace manda aunque el contacto no esté en la lista del cliente.
    expect(r.porCargo.opr?.id).toBe("x1");
  });

  it("sin cliente: lista vacía y solo los enlaces", async () => {
    await db.contactos.add(contacto({ id: "o1", cargo: "opr" }));
    const r = await cargarContactosVisita({ ...visitaBase, contacto_opr_id: "o1" }, undefined);
    expect(r.contactosCliente).toEqual([]);
    expect(r.porCargo.opr?.id).toBe("o1");
    expect(r.porCargo.medico_responsable).toBeUndefined();
  });
});
