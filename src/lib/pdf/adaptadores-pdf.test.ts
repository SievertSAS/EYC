import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resetTestDb } from "@/test/db-reset";
import { makeEquipo } from "@/test/factories";
import { cargarAdaptadorPdf } from "./adaptadores-pdf";

beforeEach(async () => {
  await resetTestDb();
});

describe("cargarAdaptadorPdf", () => {
  it("CONVENCIONAL resuelve el adaptador de formato convencional", async () => {
    const adaptador = await cargarAdaptadorPdf("CONVENCIONAL");
    expect(adaptador?.formato).toBe("convencional");
  });

  it("tipo sin paquete -> null (ruta legacy)", async () => {
    expect(await cargarAdaptadorPdf("VARIOS_RX")).toBeNull();
  });

  it("sin tipo (visita sin equipo) -> null", async () => {
    expect(await cargarAdaptadorPdf(undefined)).toBeNull();
  });

  it("recopilarDatos carga las tablas conv_* e inyecta los datos del equipo", async () => {
    await db.conv_mediciones.add({
      id: "m1",
      visita_id: "v-ad",
      punto_numero: 1,
      sync_status: "synced",
      last_modified: "x",
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    const equipo = makeEquipo("ub-1", {
      tipo_equipo: "CONVENCIONAL",
      tipo_instalacion: "portatil",
      sistema_adquisicion: "DR",
      reporta_di: false,
    });
    const adaptador = await cargarAdaptadorPdf("CONVENCIONAL");
    const datos = await adaptador!.recopilarDatos("v-ad", equipo);
    expect(datos.mediciones.map((m) => m.id)).toEqual(["m1"]);
    expect(datos.tipo_instalacion).toBe("portatil");
    expect(datos.sistema_adquisicion).toBe("DR");
    expect(datos.reporta_di).toBe(false);

    const sinEquipo = await adaptador!.recopilarDatos("v-ad", undefined);
    expect(sinEquipo.tipo_instalacion).toBe("fijo");
    expect(sinEquipo.reporta_di).toBe(true);
  });
});
