import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// sync-engine importa `./client` → `@/lib/env` (que lanza sin env vars).
vi.mock("./client", () => ({ createClient: () => ({}) }));

import {
  SYNC_TABLES,
  LOCAL_ONLY_FIELDS,
  EXTRA_LOCAL_FIELDS,
  prepareForRemote,
} from "./sync-engine";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { db } from "@/lib/db";

// ============================================================
//  #39 — guard de columnas: toda columna que el push manda a Supabase
//  tiene que existir del lado Supabase. `LOCAL_ONLY_FIELDS` /
//  `EXTRA_LOCAL_FIELDS` se mantienen a mano — si alguien agrega una
//  columna Dexie que no existe en Supabase y no la clasifica, el push
//  la envía → PGRST204 / 42703 → la fila va a `failed`.
//
//  Este test parsea los tipos generados de Supabase (`Insert` por tabla)
//  y compara contra lo que `prepareForRemote` produciría para una fila
//  representativa sembrada por `seedGraph`.
// ============================================================

/** { tabla → Set<columnas del tipo Insert> } parseado de types.ts */
function parseSupabaseInsertColumns(): Map<string, Set<string>> {
  const src = readFileSync(resolve(__dirname, "types.ts"), "utf8");
  const out = new Map<string, Set<string>>();

  // Bloques:  <indent6>tabla: {  ...  Insert: {  <cols>  };
  const tableRe = /^ {6}([a-z_][a-z0-9_]*): \{$/gm;
  let m: RegExpExecArray | null;
  while ((m = tableRe.exec(src))) {
    const table = m[1];
    const rest = src.slice(m.index);
    const insertStart = rest.indexOf("Insert: {");
    if (insertStart === -1) continue;
    const insertBody = rest.slice(insertStart + "Insert: {".length);
    const end = insertBody.indexOf("\n        };");
    if (end === -1) continue;
    const cols = new Set<string>();
    for (const line of insertBody.slice(0, end).split("\n")) {
      const cm = line.match(/^\s{10}([a-z_][a-z0-9_]*)\??:/);
      if (cm) cols.add(cm[1]);
    }
    if (cols.size > 0) out.set(table, cols);
  }
  return out;
}

const supaCols = parseSupabaseInsertColumns();

// Tablas que `seedGraph` produce con una fila representativa.
const SEEDED = [
  "clientes",
  "contactos",
  "sedes",
  "ubicaciones_rx",
  "equipos",
  "tubos",
  "solicitudes",
  "visitas",
  "informes",
  "informe_versiones",
  "catalogo_ubicaciones_flotantes",
  "peri_colimacion",
  "peri_procesamiento",
  "peri_valores_base",
  "conv_informe_secciones",
] as const;

describe("sync — parseo de columnas Supabase (sanity)", () => {
  it("encuentra las tablas de sync principales en types.ts con columnas", () => {
    for (const t of SEEDED) {
      expect(supaCols.get(t), `types.ts sin Insert para "${t}"`).toBeTruthy();
      expect((supaCols.get(t) as Set<string>).size).toBeGreaterThan(2);
    }
  });
});

describe("#39 — toda columna pusheada existe en Supabase", () => {
  it("las filas de seedGraph no envían columnas desconocidas ni sin clasificar", async () => {
    await resetTestDb();
    const g = await seedGraph({ tipoEquipo: "CONVENCIONAL" });

    // #154: informes/informe_versiones pasaron de MASTER_TABLES (solo pull)
    // a SYNC_TABLES — filas representativas para que el guard también las
    // cubra (en particular pdf_hash, agregado en la migración 013).
    await db.informes.add({
      id: "inf-guard",
      visita_id: g.visita!.id!,
      equipo_id: g.equipo.id!,
      ubicacion_id: g.ubicacion.id!,
      numero_informe: "EYC-2026-999",
      version_actual: 1,
      concepto_general: "FAVORABLE",
      qr_token: "guard-token",
      fecha_emision: "2026-01-01",
      fecha_vencimiento: "2028-01-01",
      estado: "aprobado",
      creado_en: "2026-01-01",
      sync_status: "pending",
      last_modified: "2026-01-01",
    });
    await db.informe_versiones.add({
      id: "inf-v-guard",
      informe_id: "inf-guard",
      numero_version: 1,
      motivo_cambio: "emision_inicial",
      generado_por_id: undefined,
      revisado_por_id: undefined,
      pdf_url: "inf-guard/v1.pdf",
      pdf_hash: "abc123",
      fecha_generacion: "2026-01-01",
      estado: "aprobado",
      creado_en: "2026-01-01",
      sync_status: "pending",
      last_modified: "2026-01-01",
    });

    // #188: columnas nuevas de la visita (portátil) y el catálogo de flotantes.
    await db.visitas.update(g.visita!.id!, {
      categoria_ubicacion: "flotante",
      ubicaciones_flotantes: [{ nombre: "UCI adultos", descripcion: "Cama 3" }],
      // #263: contactos de la visita por cargo (migración 061).
      contacto_medico_responsable_id: "contacto-guard",
      contacto_tecnologo_id: null,
      contacto_opr_id: "contacto-guard",
      contacto_responsable_visita_id: null,
    });
    // #189: parámetros nominales de la consola (text[] en Supabase).
    await db.equipos.update(g.equipo.id!, { parametros_consola: ["kv", "mas"] });
    await db.catalogo_ubicaciones_flotantes.add({
      id: "cat-guard",
      nombre: "UCI adultos",
      activo: true,
      creado_por: "usr-guard",
      creado_en: "2026-01-01",
      sync_status: "pending",
      last_modified: "2026-01-01",
    });

    // PERIAPICAL (058): una fila con todas las columnas de dominio por tabla.
    await db.peri_colimacion.add({
      id: "peri-col-guard",
      visita_id: g.visita!.id!,
      distancia_foco_piel_min_cm: 20,
      tecnica_kv: 60,
      tecnica_ma: 7,
      tecnica_tiempo_s: 0.5,
      tecnica_mas: 3.5,
      diametro_cono_interno_nominal_cm: 6,
      diametro_cono_externo_nominal_cm: 7,
      diametro_campo_medido_cm: 5.8,
      sync_status: "pending",
      last_modified: "2026-01-01",
    });
    await db.peri_procesamiento.add({
      id: "peri-proc-guard",
      visita_id: g.visita!.id!,
      tecnica_kv: 60,
      tecnica_ma: 7,
      tecnica_tiempo_s: 0.5,
      tecnica_mas: 3.5,
      distancia_foco_pelicula_cm: 20,
      resultado: "Visible",
      sync_status: "pending",
      last_modified: "2026-01-01",
    });
    await db.peri_valores_base.add({
      id: "peri-vb-guard",
      equipo_id: g.equipo.id!,
      kerma_base_mgy: 1.2,
      tecnica_kv: 65,
      tecnica_ma: 7,
      tecnica_tiempo_s: 0.5,
      tecnica_mas: 3.5,
      distancia_foco_sensor_cm: 20,
      visita_origen_id: g.visita!.id!,
      sync_status: "pending",
      last_modified: "2026-01-01",
    });

    // #267: sección del pre-informe con todas sus columnas, incluido el motivo
    // de la prueba no ejecutada (migración 062).
    await db.conv_informe_secciones.add({
      id: "sec-guard",
      visita_id: g.visita!.id!,
      prueba_codigo: "2.11",
      orden: 11,
      incluida: true,
      concepto: "No_favorable_no_ejecutada",
      motivo_no_ejecutada: "otro",
      motivo_no_ejecutada_detalle: "Detalle de prueba",
      acciones_correctivas: "Acción",
      observaciones: null,
      metodologia_no_aplica: null,
      creado_en: "2026-01-01",
      sync_status: "pending",
      last_modified: "2026-01-01",
    });

    const asRow = (o: unknown) => o as Record<string, unknown> | undefined;
    const rows: Record<string, Record<string, unknown> | undefined> = {
      clientes: asRow(g.cliente),
      sedes: asRow(g.sede),
      ubicaciones_rx: asRow(g.ubicacion),
      equipos: asRow(await db.equipos.get(g.equipo.id!)),
      tubos: asRow(g.tubo),
      solicitudes: asRow(g.solicitud),
      visitas: asRow(await db.visitas.get(g.visita!.id!)),
      contactos: asRow(
        (await db.contactos.where("cliente_id").equals(g.cliente.id!).first()) ?? undefined
      ),
      informes: asRow(await db.informes.get("inf-guard")),
      informe_versiones: asRow(await db.informe_versiones.get("inf-v-guard")),
      catalogo_ubicaciones_flotantes: asRow(
        await db.catalogo_ubicaciones_flotantes.get("cat-guard")
      ),
      peri_colimacion: asRow(await db.peri_colimacion.get("peri-col-guard")),
      peri_procesamiento: asRow(await db.peri_procesamiento.get("peri-proc-guard")),
      peri_valores_base: asRow(await db.peri_valores_base.get("peri-vb-guard")),
      conv_informe_secciones: asRow(await db.conv_informe_secciones.get("sec-guard")),
    };

    const problemas: string[] = [];

    for (const { local } of SYNC_TABLES) {
      if (!SEEDED.includes(local as (typeof SEEDED)[number])) continue;
      const row = rows[local];
      if (!row) continue;
      const remota = supaCols.get(local);
      if (!remota) {
        problemas.push(`${local} — está en SYNC_TABLES pero no en types.ts de Supabase`);
        continue;
      }

      const enviadas = Object.keys(prepareForRemote(row, local));
      for (const col of enviadas) {
        if (!remota.has(col)) {
          problemas.push(
            `${local}.${col} — el push la manda pero no existe en Supabase. ` +
              `Agregala a LOCAL_ONLY_FIELDS/EXTRA_LOCAL_FIELDS o a la tabla remota.`
          );
        }
      }
    }

    expect(problemas, problemas.join("\n")).toEqual([]);
  });

  it("#188: el catálogo de flotantes es tabla de sync (push) y la visita sube categoría y áreas", async () => {
    expect(SYNC_TABLES.map((t) => t.local)).toContain("catalogo_ubicaciones_flotantes");
    const data = prepareForRemote(
      {
        id: "v1",
        solicitud_id: "s1",
        categoria_ubicacion: "fija",
        ubicaciones_flotantes: null,
        sync_status: "pending",
        last_modified: "2026-01-01",
      },
      "visitas"
    );
    // null viaja en el JSON: pasar a "fija" limpia las áreas en el servidor.
    expect(JSON.stringify(data)).toContain('"ubicaciones_flotantes":null');
    expect(data).not.toHaveProperty("sync_status");
    const cat = prepareForRemote(
      { id: "c1", nombre: "UCI", activo: true, creado_por: "u1", sync_status: "pending" },
      "catalogo_ubicaciones_flotantes"
    );
    expect(cat).toEqual({ id: "c1", nombre: "UCI", activo: true, creado_por: "u1" });
  });

  it("LOCAL_ONLY_FIELDS y EXTRA_LOCAL_FIELDS siguen exportados (no romper el guard)", () => {
    expect(LOCAL_ONLY_FIELDS.has("blob_local")).toBe(true);
    expect(EXTRA_LOCAL_FIELDS.solicitudes).toContain("suitecrm_id");
  });
});

// ============================================================
//  Bug QA: desmarcar "No favorable - no se pudo ejecutar" (#120) volvía a
//  aparecer tras navegar. Causa: el toggle limpiaba el campo con `undefined`,
//  y `JSON.stringify` (usado por el cliente de Supabase al armar el body del
//  upsert) DESCARTA las claves en `undefined` — el push nunca llegaba a
//  limpiar la columna en el servidor, así que el siguiente pull traía de
//  vuelta el valor viejo. `null` sí sobrevive el JSON y limpia la columna.
// ============================================================
describe("prepareForRemote — undefined se pierde en el push, null no (bug #120)", () => {
  it("un campo en null se preserva en el objeto y en el JSON enviado a Supabase", () => {
    const row = { id: "s1", visita_id: "v1", concepto: null, sync_status: "pending" };
    const data = prepareForRemote(row, "conv_informe_secciones");
    expect(data.concepto).toBeNull();
    expect(JSON.stringify(data)).toContain('"concepto":null');
  });

  it("un campo en undefined desaparece del JSON enviado a Supabase (por eso el toggle usa null)", () => {
    const row = { id: "s1", visita_id: "v1", concepto: undefined, sync_status: "pending" };
    const data = prepareForRemote(row, "conv_informe_secciones");
    expect(JSON.stringify(data)).not.toContain("concepto");
  });
});
