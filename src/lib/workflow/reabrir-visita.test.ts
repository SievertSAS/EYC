import { describe, it, expect, beforeEach, vi } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";

// #271 — "Reabrir visita": una visita aprobada vuelve a captura (solo
// coordinador, motivo obligatorio), el informe queda en corrección y la
// re-aprobación emite la versión siguiente sin tocar el PDF anterior.
const pushSingle = vi.fn().mockResolvedValue(true);
const publicarVersionOficial = vi.fn().mockResolvedValue({ success: true });

vi.mock("@/lib/supabase/sync-engine", () => ({
  pushSingle: (...a: unknown[]) => pushSingle(...a),
}));
vi.mock("./publicar-informe", () => ({
  publicarVersionOficial: (...a: unknown[]) => publicarVersionOficial(...a),
}));

import { executeTransition, getAvailableActions } from "./visit-state-machine";
import { crearInformeDesdeVisita } from "./informe-service";

beforeEach(async () => {
  await resetTestDb();
  pushSingle.mockClear();
  publicarVersionOficial.mockClear();
});

async function seedAprobadaConPdf() {
  const { visita, equipo, ubicacion, solicitud } = await seedGraph({ estadoVisita: "aprobada" });
  await db.informes.add({
    id: "inf-1",
    visita_id: visita!.id!,
    equipo_id: equipo.id!,
    ubicacion_id: ubicacion.id!,
    numero_informe: "EYC-2026-001",
    version_actual: 1,
    concepto_general: "FAVORABLE",
    qr_token: "qr-1",
    fecha_emision: "2026-01-01",
    fecha_vencimiento: "2028-01-01",
    estado: "aprobado",
    creado_en: "2026-01-01",
    sync_status: "synced",
    last_modified: "2026-01-01",
  });
  await db.informe_versiones.add({
    id: "ver-1",
    informe_id: "inf-1",
    numero_version: 1,
    motivo_cambio: "emision_inicial",
    fecha_generacion: "2026-01-01",
    estado: "aprobado",
    pdf_url: "inf-1/v1.pdf",
    pdf_hash: "hash-v1",
    creado_en: "2026-01-01",
    sync_status: "synced",
    last_modified: "2026-01-01",
  });
  return { visita: visita!, solicitud: solicitud! };
}

describe("#271 — reabrir: definición", () => {
  it("solo el coordinador la ve en una visita aprobada; pide motivo y vuelve a en_progreso", () => {
    const reabrir = getAvailableActions("aprobada", "coordinador").find(
      (a) => a.action === "reabrir"
    );
    expect(reabrir).toMatchObject({
      label: "Reabrir visita",
      target: "en_progreso",
      roles: ["coordinador"],
      requiereRazon: true,
      variant: "warning",
    });
    expect(getAvailableActions("aprobada", "programador").map((a) => a.action)).not.toContain(
      "reabrir"
    );
    expect(
      getAvailableActions("aprobada", "tecnico", { esAsignado: true }).map((a) => a.action)
    ).not.toContain("reabrir");
  });

  it("no está disponible fuera de aprobada", () => {
    for (const estado of ["en_progreso", "en_revision", "enviada"] as const) {
      expect(getAvailableActions(estado, "coordinador").map((a) => a.action)).not.toContain(
        "reabrir"
      );
    }
  });
});

describe("#271 — reabrir: ejecución", () => {
  it("programador no puede reabrir: la visita sigue aprobada", async () => {
    const { visita } = await seedAprobadaConPdf();
    const res = await executeTransition(visita.id!, "reabrir", "programador", {
      usuarioId: "p1",
      observaciones_revision: "Error en tubos",
    });
    expect(res.success).toBe(false);
    expect((await db.visitas.get(visita.id!))?.estado_visita).toBe("aprobada");
  });

  it("sin motivo (vacío o solo espacios) → rechazado sin cambiar nada", async () => {
    const { visita } = await seedAprobadaConPdf();
    for (const motivo of [undefined, "   "]) {
      const res = await executeTransition(visita.id!, "reabrir", "coordinador", {
        usuarioId: "c1",
        observaciones_revision: motivo,
      });
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/motivo/i);
    }
    expect((await db.visitas.get(visita.id!))?.estado_visita).toBe("aprobada");
    expect((await db.informes.get("inf-1"))?.estado).toBe("aprobado");
    expect(pushSingle).not.toHaveBeenCalled();
  });

  it("coordinador con motivo: visita en_progreso con observaciones/devuelto_en, informe en corrección, solicitud en ejecución", async () => {
    const { visita, solicitud } = await seedAprobadaConPdf();
    const res = await executeTransition(visita.id!, "reabrir", "coordinador", {
      usuarioId: "c1",
      observaciones_revision: "Corregir serial del tubo",
    });
    expect(res).toEqual({ success: true, newState: "en_progreso" });

    const v = await db.visitas.get(visita.id!);
    expect(v?.estado_visita).toBe("en_progreso");
    expect(v?.observaciones_revision).toBe("Corregir serial del tubo");
    expect(v?.devuelto_en).toEqual(expect.any(String));
    // #271: estado propio (permitido por el CHECK) para distinguirla de los
    // ajustes del cliente al re-aprobar; viaja por sync con el informe.
    expect((await db.informes.get("inf-1"))?.estado).toBe("correccion_fisica");
    expect((await db.solicitudes.get(solicitud.id!))?.pipeline_estado).toBe("ejecucion");
    expect(pushSingle).toHaveBeenCalledWith("informes", "inf-1");
  });

  it("las escrituras van en una transacción: si falla el informe, la visita no cambia", async () => {
    const { visita } = await seedAprobadaConPdf();
    const spy = vi.spyOn(db.informes, "update").mockRejectedValueOnce(new Error("boom"));
    await expect(
      executeTransition(visita.id!, "reabrir", "coordinador", {
        usuarioId: "c1",
        observaciones_revision: "x",
      })
    ).rejects.toThrow("boom");
    spy.mockRestore();
    expect((await db.visitas.get(visita.id!))?.estado_visita).toBe("aprobada");
  });

  it("re-aprobar tras reabrir emite la v2 y deja intacto el PDF de la v1", async () => {
    const { visita } = await seedAprobadaConPdf();
    await executeTransition(visita.id!, "reabrir", "coordinador", {
      usuarioId: "c1",
      observaciones_revision: "Serial del tubo errado",
    });

    const informe = await crearInformeDesdeVisita(visita.id!, "c1", "t1");

    expect(informe.version_actual).toBe(2);
    expect((await db.informes.get("inf-1"))?.estado).toBe("aprobado");
    const v1 = await db.informe_versiones.get("ver-1");
    expect(v1).toMatchObject({ pdf_url: "inf-1/v1.pdf", pdf_hash: "hash-v1" });
    const versiones = await db.informe_versiones.where("informe_id").equals("inf-1").toArray();
    const v2 = versiones.find((v) => v.numero_version === 2);
    expect(v2?.pdf_url).toBeUndefined();
    expect(v2?.motivo_cambio).toBe("correccion_fisico");
    expect(v2?.descripcion_cambio).toBe(
      "Nueva versión tras reabrir la visita: Serial del tubo errado"
    );
  });

  it("re-aprobar tras reabrir: un motivo largo se recorta en la descripción", async () => {
    const { visita } = await seedAprobadaConPdf();
    await executeTransition(visita.id!, "reabrir", "coordinador", {
      usuarioId: "c1",
      observaciones_revision: "a".repeat(500),
    });

    await crearInformeDesdeVisita(visita.id!, "c1", "t1");

    const versiones = await db.informe_versiones.where("informe_id").equals("inf-1").toArray();
    const desc = versiones.find((v) => v.numero_version === 2)?.descripcion_cambio ?? "";
    expect(desc.length).toBeLessThanOrEqual(240);
    expect(desc.startsWith("Nueva versión tras reabrir la visita: aaa")).toBe(true);
    expect(desc.endsWith("…")).toBe(true);
  });

  it("solicitar ajustes del cliente sigue usando correccion_cliente en informe y versión", async () => {
    const { visita } = await seedAprobadaConPdf();
    await db.visitas.update(visita.id!, { estado_visita: "enviada" });
    await executeTransition(visita.id!, "solicitar_ajustes_cliente", "coordinador", {
      usuarioId: "c1",
      observaciones_revision: "El cliente pide otro formato",
    });
    expect((await db.informes.get("inf-1"))?.estado).toBe("correccion_cliente");

    await crearInformeDesdeVisita(visita.id!, "c1", "t1");

    const versiones = await db.informe_versiones.where("informe_id").equals("inf-1").toArray();
    const v2 = versiones.find((v) => v.numero_version === 2);
    expect(v2?.motivo_cambio).toBe("correccion_cliente");
    expect(v2?.descripcion_cambio).toBe("Nueva versión tras ajustes solicitados por el cliente");
  });
});
