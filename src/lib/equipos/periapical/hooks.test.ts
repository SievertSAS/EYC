import { describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { evaluarConceptoGeneral } from "./concepto-general";
import { estadoPruebasPorModulo, getEstadoPruebasPorGrupoPeri } from "./estado-modulos";
import { MODULOS_PERIAPICAL } from "./modulos";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rs = (o: any) => o;

let visitaId: string;
let equipoId: string;

beforeEach(async () => {
  await resetTestDb();
  const g = await seedGraph({ tipoEquipo: "PERIAPICAL" });
  visitaId = g.visita!.id!;
  equipoId = g.equipo.id!;
});

/** Datos que dejan 3.A.1–3.A.8 Conforme (y 3.A.9 No aplica con equipo Digital). */
async function sembrarTodoConforme(tiempoMedido = 0.2) {
  await db.equipos.update(equipoId, { sistema_adquisicion: "Digital" });
  await db.conv_mediciones.add(
    rs({ id: "m", visita_id: visitaId, punto_numero: 1, concepto: "Conforme" })
  );
  await db.conv_inspeccion_items.add(
    rs({ id: "i", visita_id: visitaId, seccion: "equipo", item_numero: 1, concepto: "Conforme" })
  );
  await db.peri_colimacion.add(
    rs({
      id: "c",
      visita_id: visitaId,
      distancia_foco_piel_min_cm: 20,
      diametro_campo_medido_cm: 6,
    })
  );
  await db.conv_raysafe_setup.add(
    rs({ id: "rs", visita_id: visitaId, distancia_foco_sensor_cm: 20 })
  );
  const shots = [1, 2, 3].flatMap((bloque) =>
    [1, 2, 3].map((toma) =>
      rs({
        id: `r${bloque}${toma}`,
        visita_id: visitaId,
        tipo_medicion: "principal",
        grupo_numero: bloque,
        toma_numero: (bloque - 1) * 3 + toma,
        kv_nominal: 70,
        kv_medido: 70,
        ma_nominal: 8,
        tiempo_nominal_s: 0.2,
        tiempo_medido_s: tiempoMedido,
        chr_medido_mmal: 1.6,
        dosis_medida_mgy: 1.6,
      })
    )
  );
  await db.conv_raysafe_mediciones.bulkAdd(shots);
}

const fila = (codigo: string, over: Record<string, unknown> = {}) =>
  rs({
    id: `s-${codigo}`,
    visita_id: visitaId,
    prueba_codigo: codigo,
    orden: 1,
    incluida: true,
    ...over,
  });

describe("evaluarConceptoGeneral PERIAPICAL", () => {
  it("3.A.1–3.A.8 Conforme y 3.A.9 No aplica -> FAVORABLE", async () => {
    await sembrarTodoConforme();
    expect(await evaluarConceptoGeneral(visitaId)).toBe("FAVORABLE");
  });

  it("una prueba No conforme (3.A.4) -> NO_FAVORABLE, sin filas de sección (recorre el catálogo)", async () => {
    await sembrarTodoConforme(0.3);
    expect(await db.conv_informe_secciones.count()).toBe(0);
    expect(await evaluarConceptoGeneral(visitaId)).toBe("NO_FAVORABLE");
  });

  it("pendiente no es fallo: visita sin datos -> FAVORABLE", async () => {
    expect(await evaluarConceptoGeneral(visitaId)).toBe("FAVORABLE");
  });

  it("excluida del informe (incluida=false) no cuenta aunque falle", async () => {
    await sembrarTodoConforme(0.3);
    await db.conv_informe_secciones.add(fila("3.A.4", { incluida: false }));
    expect(await evaluarConceptoGeneral(visitaId)).toBe("FAVORABLE");
  });

  it("#267: override No_favorable_no_ejecutada sin No conformes -> CONDICIONADO", async () => {
    await sembrarTodoConforme();
    await db.conv_informe_secciones.add(fila("3.A.3", { concepto: "No_favorable_no_ejecutada" }));
    expect(await evaluarConceptoGeneral(visitaId)).toBe("CONDICIONADO");
  });

  it("#267: un No conforme gana a la no ejecutada -> NO_FAVORABLE", async () => {
    await sembrarTodoConforme(0.3);
    await db.conv_informe_secciones.add(fila("3.A.3", { concepto: "No_favorable_no_ejecutada" }));
    expect(await evaluarConceptoGeneral(visitaId)).toBe("NO_FAVORABLE");
  });

  it("filas de secciones borradas o de otra visita no cuentan", async () => {
    await sembrarTodoConforme();
    await db.conv_informe_secciones.add(
      fila("3.A.3", { concepto: "No_favorable_no_ejecutada", visita_id: "otra", id: "x" })
    );
    expect(await evaluarConceptoGeneral(visitaId)).toBe("FAVORABLE");
  });
});

describe("estado de pruebas por grupo / módulo PERIAPICAL", () => {
  it("visita vacía: pendientes = total en A, B y C", async () => {
    expect(await getEstadoPruebasPorGrupoPeri(visitaId)).toStrictEqual({
      A: { total: 2, pendientes: 2 },
      B: { total: 5, pendientes: 5 },
      C: { total: 2, pendientes: 2 },
    });
  });

  it("#267: una prueba no ejecutada sin datos no cuenta como pendiente", async () => {
    await db.conv_informe_secciones.add(fila("3.A.1", { concepto: "No_favorable_no_ejecutada" }));
    expect((await getEstadoPruebasPorGrupoPeri(visitaId)).A).toStrictEqual({
      total: 2,
      pendientes: 1,
    });
  });

  it("todo resuelto (3.A.9 No aplica cuenta como completa): 0 pendientes", async () => {
    await sembrarTodoConforme();
    const e = await getEstadoPruebasPorGrupoPeri(visitaId);
    expect(e).toStrictEqual({
      A: { total: 2, pendientes: 0 },
      B: { total: 5, pendientes: 0 },
      C: { total: 2, pendientes: 0 },
    });
  });

  it("un grupo parcialmente resuelto no está completo (2 de 5 en B)", async () => {
    await db.conv_raysafe_mediciones.bulkAdd(
      [1, 2].map((t) =>
        rs({
          id: `r${t}`,
          visita_id: visitaId,
          tipo_medicion: "principal",
          grupo_numero: 1,
          toma_numero: t,
          kv_nominal: 70,
          kv_medido: 70,
          tiempo_nominal_s: 0.2,
          tiempo_medido_s: 0.2,
        })
      )
    );
    expect((await getEstadoPruebasPorGrupoPeri(visitaId)).B).toStrictEqual({
      total: 5,
      pendientes: 3,
    });
  });

  it("incluida=false resuelve la prueba aunque no tenga datos", async () => {
    await db.conv_informe_secciones.add(fila("3.A.3", { incluida: false }));
    expect((await getEstadoPruebasPorGrupoPeri(visitaId)).C).toStrictEqual({
      total: 2,
      pendientes: 1,
    });
  });

  it("estadoPruebasPorModulo usa los ids de módulo grupo-a/b/c", async () => {
    const e = await estadoPruebasPorModulo(visitaId);
    expect(Object.keys(e).sort()).toStrictEqual(["grupo-a", "grupo-b", "grupo-c"]);
    for (const k of Object.keys(e)) {
      expect(MODULOS_PERIAPICAL.map((m) => m.id)).toContain(k);
    }
    expect(e["grupo-b"]).toStrictEqual({ total: 5, pendientes: 5 });
  });
});
