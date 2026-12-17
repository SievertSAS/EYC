import { describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";
import { cargarTablasPeri, EVALUADORES_PERI, evaluarConceptoPruebaPeri } from "./evaluacion";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rs = (o: any) => o;
const borrado = { deleted_at: "2026-01-01T00:00:00Z" };

describe("cargarTablasPeri", () => {
  let visitaId: string;
  let equipoId: string;

  beforeEach(async () => {
    await resetTestDb();
    const g = await seedGraph({ tipoEquipo: "PERIAPICAL" });
    visitaId = g.visita!.id!;
    equipoId = g.equipo.id!;
  });

  it("visita vacía: datos vacíos y todas las pruebas pendientes", async () => {
    const d = await cargarTablasPeri(visitaId);
    expect(d.mediciones).toStrictEqual([]);
    expect(d.raysafeMediciones).toStrictEqual([]);
    expect(d.colimacion).toBeUndefined();
    expect(d.valoresBase).toBeUndefined();
    for (const codigo of Object.keys(EVALUADORES_PERI)) {
      expect(evaluarConceptoPruebaPeri(codigo, d)).toBeUndefined();
    }
  });

  it("carga las tablas compartidas y las peri_* de la visita", async () => {
    await db.conv_levantamiento_setup.add(rs({ id: "ls", visita_id: visitaId, factor_uso_u: 1 }));
    await db.conv_mediciones.add(
      rs({ id: "m1", visita_id: visitaId, punto_numero: 1, concepto: "No_conforme" })
    );
    await db.conv_inspeccion_items.add(
      rs({ id: "i1", visita_id: visitaId, seccion: "equipo", item_numero: 1, concepto: "Conforme" })
    );
    await db.conv_elementos_proteccion.add(
      rs({ id: "e1", visita_id: visitaId, descripcion: "Delantal", concepto: "Conforme" })
    );
    await db.conv_raysafe_setup.add(
      rs({ id: "rs", visita_id: visitaId, distancia_foco_sensor_cm: 20 })
    );
    await db.peri_colimacion.add(
      rs({
        id: "c",
        visita_id: visitaId,
        distancia_foco_piel_min_cm: 20,
        diametro_campo_medido_cm: 6,
      })
    );
    await db.peri_procesamiento.add(rs({ id: "p", visita_id: visitaId, resultado: "No_visible" }));
    await db.peri_valores_base.add(rs({ id: "vb", equipo_id: equipoId, kerma_base_mgy: 1 }));
    await db.equipos.update(equipoId, { sistema_adquisicion: "Análogo" });

    const d = await cargarTablasPeri(visitaId);
    expect(d.levantamientoSetup?.id).toBe("ls");
    expect(d.mediciones.map((m) => m.id)).toStrictEqual(["m1"]);
    expect(d.inspeccion).toHaveLength(1);
    expect(d.elementos).toHaveLength(1);
    expect(d.raysafeSetup?.distancia_foco_sensor_cm).toBe(20);
    expect(d.colimacion?.id).toBe("c");
    expect(d.procesamiento?.resultado).toBe("No_visible");
    expect(d.valoresBase?.kerma_base_mgy).toBe(1);
    expect(d.sistema_adquisicion).toBe("Análogo");
    expect(evaluarConceptoPruebaPeri("3.A.1", d)).toBe("No_conforme");
    expect(evaluarConceptoPruebaPeri("3.A.3", d)).toBe("Conforme");
    expect(evaluarConceptoPruebaPeri("3.A.9", d)).toBe("Conforme");
  });

  it("filas soft-deleted y de otras visitas se ignoran", async () => {
    await db.conv_mediciones.bulkAdd([
      rs({ id: "m1", visita_id: visitaId, punto_numero: 1, ...borrado }),
      rs({ id: "m2", visita_id: "otra", punto_numero: 1 }),
    ]);
    await db.conv_raysafe_mediciones.add(
      rs({ id: "r1", visita_id: visitaId, tipo_medicion: "principal", toma_numero: 1, ...borrado })
    );
    await db.peri_colimacion.add(
      rs({ id: "c", visita_id: visitaId, distancia_foco_piel_min_cm: 10, ...borrado })
    );
    await db.peri_valores_base.add(
      rs({ id: "vb", equipo_id: equipoId, kerma_base_mgy: 1, ...borrado })
    );
    const d = await cargarTablasPeri(visitaId);
    expect(d.mediciones).toStrictEqual([]);
    expect(d.raysafeMediciones).toStrictEqual([]);
    expect(d.colimacion).toBeUndefined();
    expect(d.valoresBase).toBeUndefined();
  });

  it("convierte el kerma a mGy según la unidad del setup (µGy -> mGy) y sin setup lo deja en mGy", async () => {
    await db.conv_raysafe_setup.add(rs({ id: "rs", visita_id: visitaId, unidad_kerma: "ugy" }));
    await db.conv_raysafe_mediciones.bulkAdd([
      rs({
        id: "r1",
        visita_id: visitaId,
        tipo_medicion: "principal",
        toma_numero: 1,
        dosis_medida_mgy: 1500,
      }),
      rs({ id: "r2", visita_id: visitaId, tipo_medicion: "principal", toma_numero: 2 }),
    ]);
    const d = await cargarTablasPeri(visitaId);
    const porId = Object.fromEntries(d.raysafeMediciones.map((m) => [m.id, m.dosis_medida_mgy]));
    expect(porId.r1).toBeCloseTo(1.5, 10);
    expect(porId.r2).toBeUndefined();

    await db.conv_raysafe_setup.delete("rs");
    const sinUnidad = await cargarTablasPeri(visitaId);
    expect(sinUnidad.raysafeMediciones.find((m) => m.id === "r1")?.dosis_medida_mgy).toBe(1500);
  });

  it("visita inexistente: datos vacíos sin error", async () => {
    const d = await cargarTablasPeri("no-existe");
    expect(d.mediciones).toStrictEqual([]);
    expect(d.sistema_adquisicion).toBeUndefined();
    expect(d.valoresBase).toBeUndefined();
  });
});
