import { StrictMode } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { resetTestDb } from "@/test/db-reset";
import { seedGraph } from "@/test/seed";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/db-provider", () => ({ useDb: () => ({ isReady: true }) }));
vi.mock("@/lib/supabase/sync-engine", async () =>
  (await import("@/test/sync-engine-dexie")).crearSyncEngineMock()
);
// El portátil usa un catálogo propio: aquí es un subconjunto para distinguirlo del fijo.
vi.mock("@/lib/equipos/periapical/informe-secciones", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/equipos/periapical/informe-secciones")>();
  return { ...real, CATALOGO_SECCIONES_PERI_PORTATIL: real.CATALOGO_SECCIONES_PERI.slice(0, 3) };
});

vi.mock("@/components/role-provider", () => ({
  useRole: () => ({ role: { usuarioId: "u1" } }),
}));
const generarPreInforme = vi.fn();
vi.mock("@/lib/pdf/generar-pre-informe", () => ({
  generarPreInforme: (...a: unknown[]) => generarPreInforme(...a),
}));

import { pushSingle, updateAndSync } from "@/lib/supabase/sync-engine";
import { PERIAPICAL_PACKAGE } from "@/lib/equipos/periapical";
import { CATALOGO_SECCIONES_PERI } from "@/lib/equipos/periapical/informe-secciones";
import { getPackage, getPackagedEquipmentTypes } from "@/lib/equipos/registry";
import { componenteDeModulo } from "../modulos-por-tipo";
import { PreInformePeriModulo } from "./pre-informe-peri-modulo";

const ESPERA_SIEMBRA = { timeout: 10_000, interval: 50 };
const AHORA = "2026-01-01T00:00:00.000Z";

async function sembrarVisita(tipo: "PERIAPICAL" | "PERIAPICAL_PORTATIL" = "PERIAPICAL") {
  const { visita } = await seedGraph({ tipoEquipo: tipo });
  return visita!.id!;
}

const filas = (visitaId: string) =>
  db.conv_informe_secciones.where("visita_id").equals(visitaId).toArray();

async function esperarFilas(visitaId: string, n: number) {
  await waitFor(async () => expect(await filas(visitaId)).toHaveLength(n), ESPERA_SIEMBRA);
}

describe("PreInformePeriModulo", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.mocked(updateAndSync).mockClear();
    vi.mocked(pushSingle).mockClear();
    generarPreInforme.mockReset().mockResolvedValue(new Blob(["pdf"]));
    URL.createObjectURL = vi.fn(() => "blob:peri-pdf");
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe("siembra de secciones", () => {
    it("crea una fila por sección del catálogo con sync_status pending", async () => {
      const visitaId = await sembrarVisita();
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length);
      const rows = await filas(visitaId);
      expect(rows.map((r) => r.prueba_codigo).sort()).toEqual(
        CATALOGO_SECCIONES_PERI.map((c) => c.codigo).sort()
      );
      for (const r of rows) {
        expect(r.sync_status).toBe("pending");
        expect(r.incluida).toBe(true);
        expect(r.last_modified).toBeTruthy();
      }
      await waitFor(
        () => expect(vi.mocked(pushSingle)).toHaveBeenCalledTimes(CATALOGO_SECCIONES_PERI.length),
        ESPERA_SIEMBRA
      );
    });

    it("StrictMode: sin duplicados", async () => {
      const visitaId = await sembrarVisita();
      render(
        <StrictMode>
          <PreInformePeriModulo visitaId={visitaId} />
        </StrictMode>
      );
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length);
      await new Promise((r) => setTimeout(r, 100));
      expect(await filas(visitaId)).toHaveLength(CATALOGO_SECCIONES_PERI.length);
    });

    it("conserva las secciones existentes y crea solo las faltantes", async () => {
      const visitaId = await sembrarVisita();
      await db.conv_informe_secciones.add({
        id: "previa-1",
        visita_id: visitaId,
        prueba_codigo: "3.A.4",
        orden: 4,
        incluida: false,
        acciones_correctivas: "texto previo",
        sync_status: "synced",
      });
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length);
      const previa = await db.conv_informe_secciones.get("previa-1");
      expect(previa).toMatchObject({
        incluida: false,
        acciones_correctivas: "texto previo",
        sync_status: "synced",
      });
      expect(vi.mocked(pushSingle)).not.toHaveBeenCalledWith("conv_informe_secciones", "previa-1");
    });

    it("ignora el error de unicidad sin loguear y sigue con las demás", async () => {
      const visitaId = await sembrarVisita();
      const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
      const tablaReal = db.table.bind(db);
      let primera = true;
      vi.spyOn(db, "table").mockImplementation(((nombre: string) => {
        const t = tablaReal(nombre);
        if (nombre !== "conv_informe_secciones") return t;
        const original = t.add.bind(t);
        return {
          add: (fila: never) => {
            if (primera) {
              primera = false;
              const e = new Error("duplicada");
              e.name = "ConstraintError";
              return Promise.reject(e);
            }
            return original(fila);
          },
        };
      }) as never);
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length - 1);
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it("registra con el logger los errores que no son de unicidad", async () => {
      const visitaId = await sembrarVisita();
      const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
      const tablaReal = db.table.bind(db);
      let primera = true;
      vi.spyOn(db, "table").mockImplementation(((nombre: string) => {
        const t = tablaReal(nombre);
        if (nombre !== "conv_informe_secciones") return t;
        const original = t.add.bind(t);
        return {
          add: (fila: never) => {
            if (primera) {
              primera = false;
              return Promise.reject(new Error("disco lleno"));
            }
            return original(fila);
          },
        };
      }) as never);
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length - 1);
      expect(errorSpy).toHaveBeenCalledWith("peri:sembrar", expect.any(String), expect.any(Error));
    });

    it("PERIAPICAL_PORTATIL siembra desde el catálogo portátil, no desde el fijo", async () => {
      const visitaId = await sembrarVisita("PERIAPICAL_PORTATIL");
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, 3);
      await new Promise((r) => setTimeout(r, 100));
      const rows = await filas(visitaId);
      expect(rows.map((r) => r.prueba_codigo).sort()).toEqual(["3.A.1", "3.A.2", "3.A.3"]);
    });

    it("#295: PERIAPICAL + portátil siembra desde el catálogo portátil, como el legacy", async () => {
      const { visita, equipo } = await seedGraph({ tipoEquipo: "PERIAPICAL" });
      await db.equipos.update(equipo.id!, { tipo_instalacion: "portatil" });
      render(<PreInformePeriModulo visitaId={visita!.id!} />);
      await esperarFilas(visita!.id!, 3);
      await new Promise((r) => setTimeout(r, 100));
      const rows = await filas(visita!.id!);
      expect(rows.map((r) => r.prueba_codigo).sort()).toEqual(["3.A.1", "3.A.2", "3.A.3"]);
    });

    it("PERIAPICAL siembra el catálogo fijo completo", async () => {
      const visitaId = await sembrarVisita("PERIAPICAL");
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length);
      expect(CATALOGO_SECCIONES_PERI.length).toBeGreaterThan(3);
    });
  });

  describe("conceptos y textos", () => {
    it("muestra el concepto de evaluarConceptoPruebaPeri sobre las tablas peri", async () => {
      const visitaId = await sembrarVisita();
      await db.peri_colimacion.add({
        id: visitaId,
        visita_id: visitaId,
        distancia_foco_piel_min_cm: 20,
        diametro_campo_medido_cm: 5,
        creado_en: AHORA,
        sync_status: "synced",
      });
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length);
      const region = await screen.findByRole("region", { name: "Sección 3.A.3" }, ESPERA_SIEMBRA);
      await waitFor(
        () =>
          expect(region.querySelector('[data-testid="concepto-3.A.3"]')?.textContent).toBe(
            "Conforme"
          ),
        ESPERA_SIEMBRA
      );
      const otra = screen.getByRole("region", { name: "Sección 3.A.4" });
      expect(otra.querySelector('[data-testid="concepto-3.A.4"]')?.textContent).toBe("Pendiente");
    });

    it("toma los textos de PERIAPICAL_PACKAGE.plantillaBase()", async () => {
      const visitaId = await sembrarVisita();
      const base = PERIAPICAL_PACKAGE.plantillaBase!();
      const spy = vi.spyOn(PERIAPICAL_PACKAGE, "plantillaBase").mockReturnValue({
        ...base,
        pruebas: base.pruebas.map((p) =>
          p.codigo === "3.A.3"
            ? { ...p, textos: { ...p.textos, objetivo: "OBJETIVO-DE-LA-PLANTILLA" } }
            : p
        ),
      });
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length);
      expect(spy).toHaveBeenCalled();
      const region = await screen.findByRole("region", { name: "Sección 3.A.3" }, ESPERA_SIEMBRA);
      expect(region.textContent).toContain("OBJETIVO-DE-LA-PLANTILLA");
    });
  });

  describe("edición", () => {
    async function montar() {
      const visitaId = await sembrarVisita();
      const vista = render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length);
      await screen.findByRole("region", { name: "Sección 3.A.4" }, ESPERA_SIEMBRA);
      const fila = async (codigo: string) =>
        (await filas(visitaId)).find((f) => f.prueba_codigo === codigo)!;
      return { visitaId, vista, fila };
    }

    it("el switch persiste `incluida` con updateAndSync", async () => {
      const { fila } = await montar();
      const antes = await fila("3.A.4");
      fireEvent.click(screen.getByRole("switch", { name: "La prueba 3.A.4 aplica" }));
      await waitFor(() =>
        expect(vi.mocked(updateAndSync)).toHaveBeenCalledWith("conv_informe_secciones", antes.id, {
          incluida: false,
        })
      );
      await waitFor(async () => expect((await fila("3.A.4")).incluida).toBe(false));
    });

    it("marcar 'no se pudo ejecutar' guarda el override y desmarcar lo limpia con null", async () => {
      const { fila } = await montar();
      const antes = await fila("3.A.4");
      const boton = screen.getByRole("button", { name: "No se pudo ejecutar 3.A.4" });
      fireEvent.click(boton);
      await waitFor(() =>
        expect(vi.mocked(updateAndSync)).toHaveBeenCalledWith("conv_informe_secciones", antes.id, {
          concepto: "No_favorable_no_ejecutada",
        })
      );
      await waitFor(async () =>
        expect((await fila("3.A.4")).concepto).toBe("No_favorable_no_ejecutada")
      );
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "No se pudo ejecutar 3.A.4" })).toHaveAttribute(
          "aria-pressed",
          "true"
        )
      );
      fireEvent.click(screen.getByRole("button", { name: "No se pudo ejecutar 3.A.4" }));
      await waitFor(() =>
        expect(vi.mocked(updateAndSync)).toHaveBeenCalledWith("conv_informe_secciones", antes.id, {
          concepto: null,
        })
      );
    });

    it("#267: el motivo solo aparece con la prueba marcada y guarda solo motivo_no_ejecutada", async () => {
      const { fila } = await montar();
      const antes = await fila("3.A.4");
      expect(screen.queryByRole("combobox", { name: "Motivo de no ejecución 3.A.4" })).toBeNull();
      await db.conv_informe_secciones.update(antes.id!, { concepto: "No_favorable_no_ejecutada" });
      const select = (await screen.findByRole(
        "combobox",
        { name: "Motivo de no ejecución 3.A.4" },
        ESPERA_SIEMBRA
      )) as HTMLSelectElement;
      expect(select.value).toBe("falla_componente");
      vi.mocked(updateAndSync).mockClear();
      fireEvent.change(select, { target: { value: "condiciones_instalacion" } });
      await waitFor(() =>
        expect(vi.mocked(updateAndSync)).toHaveBeenCalledWith("conv_informe_secciones", antes.id, {
          motivo_no_ejecutada: "condiciones_instalacion",
        })
      );
      expect(vi.mocked(updateAndSync)).toHaveBeenCalledTimes(1);
    });

    it("#267: la acción correctiva de una no ejecutada trae la predeterminada del motivo", async () => {
      const { fila } = await montar();
      const antes = await fila("3.A.4");
      await db.conv_informe_secciones.update(antes.id!, {
        concepto: "No_favorable_no_ejecutada",
        motivo_no_ejecutada: "equipo_no_disponible",
      });
      await waitFor(() =>
        expect(screen.getByRole("textbox", { name: "Acciones correctivas 3.A.4" })).toHaveValue(
          "Coordinar con el servicio un espacio con el equipo disponible para realizar la prueba."
        )
      );
    });

    it("el texto de acciones se guarda con debounce", async () => {
      const { fila } = await montar();
      const antes = await fila("3.A.4");
      vi.mocked(updateAndSync).mockClear();
      const area = screen.getByRole("textbox", { name: "Acciones correctivas 3.A.4" });
      fireEvent.change(area, { target: { value: "Cambiar el tubo" } });
      expect(vi.mocked(updateAndSync)).not.toHaveBeenCalled();
      await waitFor(
        () =>
          expect(vi.mocked(updateAndSync)).toHaveBeenCalledWith(
            "conv_informe_secciones",
            antes.id,
            { acciones_correctivas: "Cambiar el tubo" }
          ),
        { timeout: 3000 }
      );
    });

    it("el texto pendiente se vuelca al desmontar", async () => {
      const { fila, vista } = await montar();
      const antes = await fila("3.A.4");
      vi.mocked(updateAndSync).mockClear();
      fireEvent.change(screen.getByRole("textbox", { name: "Análisis 3.A.4" }), {
        target: { value: "Análisis propio" },
      });
      expect(vi.mocked(updateAndSync)).not.toHaveBeenCalled();
      vista.unmount();
      await waitFor(() =>
        expect(vi.mocked(updateAndSync)).toHaveBeenCalledWith("conv_informe_secciones", antes.id, {
          observaciones: "Análisis propio",
        })
      );
      await waitFor(async () =>
        expect((await fila("3.A.4")).observaciones).toBe("Análisis propio")
      );
    });

    it("sin cambios no escribe al desmontar", async () => {
      const { vista } = await montar();
      vi.mocked(updateAndSync).mockClear();
      vista.unmount();
      await new Promise((r) => setTimeout(r, 50));
      expect(vi.mocked(updateAndSync)).not.toHaveBeenCalled();
    });

    it("apagada, edita el motivo de no aplica (metodologia_no_aplica)", async () => {
      const { fila } = await montar();
      const antes = await fila("3.A.4");
      fireEvent.click(screen.getByRole("switch", { name: "La prueba 3.A.4 aplica" }));
      const area = await screen.findByRole("textbox", { name: "Motivo de no aplica 3.A.4" });
      fireEvent.change(area, { target: { value: "El equipo no indica tiempo" } });
      fireEvent.blur(area);
      await waitFor(() =>
        expect(vi.mocked(updateAndSync)).toHaveBeenCalledWith("conv_informe_secciones", antes.id, {
          metodologia_no_aplica: "El equipo no indica tiempo",
        })
      );
    });
  });

  describe("con PDF", () => {
    it("renderiza el botón de generar PDF", async () => {
      const visitaId = await sembrarVisita();
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length);
      await screen.findByRole("region", { name: "Sección 3.A.4" }, ESPERA_SIEMBRA);
      expect(screen.getByRole("button", { name: /generar informe/i })).toBeTruthy();
    });

    it("generar llama a generarPreInforme con el usuario generador y ofrece la descarga", async () => {
      const visitaId = await sembrarVisita();
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length);
      fireEvent.click(await screen.findByRole("button", { name: /generar informe/i }));
      await waitFor(
        () =>
          expect(generarPreInforme).toHaveBeenCalledWith(visitaId, { usuarioGeneradorId: "u1" }),
        { timeout: 5_000 }
      );
      expect(await screen.findByRole("button", { name: /descargar pdf/i })).toBeTruthy();
    });

    it("resultado null: muestra un mensaje claro y no descarga", async () => {
      generarPreInforme.mockResolvedValueOnce(null);
      const visitaId = await sembrarVisita();
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length);
      fireEvent.click(await screen.findByRole("button", { name: /generar informe/i }));
      expect(await screen.findByRole("alert", {}, { timeout: 5_000 })).toBeTruthy();
      expect(screen.getByRole("alert").textContent).toMatch(/pruebas pendientes/i);
      expect(screen.queryByRole("button", { name: /descargar pdf/i })).toBeNull();
    });

    it("error del generador: lo registra con logger y lo muestra", async () => {
      const spy = vi.spyOn(logger, "error").mockImplementation(() => undefined);
      generarPreInforme.mockRejectedValueOnce(new Error("falló jsPDF"));
      const visitaId = await sembrarVisita();
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length);
      fireEvent.click(await screen.findByRole("button", { name: /generar informe/i }));
      expect((await screen.findByRole("alert", {}, { timeout: 5_000 })).textContent).toContain(
        "falló jsPDF"
      );
      expect(spy.mock.calls.some((c) => c[0] === "peri:pre-informe")).toBe(true);
    });

    it("visita no en progreso: el botón PDF sigue habilitado", async () => {
      const visitaId = await sembrarVisita();
      // #271: en_revision (no "aprobada": cerrada solo ofrece el PDF oficial).
      await db.visitas.update(visitaId, { estado_visita: "en_revision" });
      render(<PreInformePeriModulo visitaId={visitaId} />);
      await esperarFilas(visitaId, CATALOGO_SECCIONES_PERI.length);
      const boton = await screen.findByRole("button", { name: /generar informe/i });
      expect((boton as HTMLButtonElement).disabled).toBe(false);
    });

    it("el fuente no copia el editor CONVENCIONAL ni usa catch vacío ni conceptoReferencia28", () => {
      const src = readFileSync(
        join(process.cwd(), "src/components/visita-modulos/periapical/pre-informe-peri-modulo.tsx"),
        "utf8"
      );
      const specs = [
        ...src.matchAll(/\bfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']/g),
      ];
      const rutas = specs.map((m) => m[1] ?? m[2]);
      expect(rutas).toContain("@/lib/pdf/generar-pre-informe");
      for (const r of rutas) {
        expect(r).not.toMatch(/equipos\/convencional/);
        expect(r).not.toMatch(/pre-informe-modulo$/);
      }
      expect(src).toMatch(/obtenerPlantillaVigente/);
      expect(src).not.toMatch(/conceptoReferencia28|catch\s*\{\s*\}/);
    });
  });

  describe("cableado (registrado)", () => {
    it("PERIAPICAL* resuelve pre-informe a PreInformePeriModulo", () => {
      expect(componenteDeModulo("PERIAPICAL", "pre-informe")).toBe(PreInformePeriModulo);
      expect(componenteDeModulo("PERIAPICAL_PORTATIL", "pre-informe")).toBe(PreInformePeriModulo);
    });

    it("PERIAPICAL* está en el registro de paquetes", () => {
      expect(getPackage("PERIAPICAL")).toBeDefined();
      expect(getPackagedEquipmentTypes()).toEqual(
        expect.arrayContaining(["PERIAPICAL", "PERIAPICAL_PORTATIL"])
      );
    });
  });
});
