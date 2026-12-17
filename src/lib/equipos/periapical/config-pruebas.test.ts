import { describe, it, expect } from "vitest";
import { CONFIG_PERI, CONFIG_PERI_PORTATIL } from "./config-pruebas";
import { CATALOGO_SECCIONES_PERI, CATALOGO_SECCIONES_PERI_PORTATIL } from "./informe-secciones";
import { conceptoPunto, dosisAnualMsv, cargaTrabajoEstimada } from "../pruebas/levantamiento";

describe("CONFIG_PERI", () => {
  it("3.A.1 levantamiento: 5 / 0,5 mSv/año, W estándar 4, 50 semanas (supuestos 1, 12)", () => {
    expect(CONFIG_PERI.levantamiento).toEqual({
      limiteControlada: 5,
      limiteSupervisada: 0.5,
      wEstandar: 4,
      semanasDefecto: 50,
    });
  });

  it("3.A.1 con esta config: el caso trabajado da 0,625 mSv/año (supervisada NC, controlada Conforme)", () => {
    const cfg = CONFIG_PERI.levantamiento;
    const w = Math.max(cargaTrabajoEstimada(100, 1.2), cfg.wEstandar);
    expect(w).toBe(4);
    const dosis = dosisAnualMsv({
      tasaUsvH: 1500,
      t: 1,
      u: 1,
      w,
      semanas: cfg.semanasDefecto,
      corrienteMa: 8,
    });
    expect(dosis).toBeCloseTo(0.625, 10);
    expect(conceptoPunto(dosis, "supervisada", cfg)).toBe("No_conforme");
    expect(conceptoPunto(dosis, "controlada", cfg)).toBe("Conforme");
  });

  it("3.A.4 tiempo y 3.A.5 tensión: exactitud 10 %, CV 5 % (supuestos 2b, 13, 22), distinto del CV 10 de CONV", () => {
    expect(CONFIG_PERI.tiempo).toEqual({
      grupos: null,
      porKvYTiempo: true,
      maxDesvPct: 10,
      maxCvPct: 5,
    });
    expect(CONFIG_PERI.kv).toEqual({
      grupos: null,
      porKvYTiempo: true,
      maxDesvPct: 10,
      maxCvPct: 5,
    });
    expect(CONFIG_PERI.tiempo.maxCvPct).not.toBe(10);
  });

  it("3.A.6 CHR mínima: 1,5 mmAl hasta 70 kVp inclusive y 2,1 mmAl por encima (supuesto 3)", () => {
    expect(CONFIG_PERI.chr.grupos).toBeNull();
    expect(CONFIG_PERI.chr.chrMinima(60)).toBe(1.5);
    expect(CONFIG_PERI.chr.chrMinima(70)).toBe(1.5);
    expect(CONFIG_PERI.chr.chrMinima(70.1)).toBe(2.1);
    expect(CONFIG_PERI.chr.chrMinima(90)).toBe(2.1);
  });

  it("3.A.8 rendimiento: 25 µGy/mAs, CV 10 %, linealidad 10 %, 3 disparos por bloque (supuestos 5, 14-16)", () => {
    expect(CONFIG_PERI.rendimiento).toEqual({
      minUgyMas: 25,
      maxCvPct: 10,
      maxLinPct: 10,
      bloqueKerma: 3,
    });
  });

  it("3.A.7 kerma base ± 20 % (supuesto 4) y 3.A.3 colimación 20 cm / 6 cm (supuesto 20)", () => {
    expect(CONFIG_PERI.kermaBase).toEqual({ toleranciaPct: 20 });
    expect(CONFIG_PERI.colimacion).toEqual({ distanciaMinCm: 20, diametroMaxCm: 6 });
  });

  it("3.A.9 sistemas sin película: Digital y Digitalizado (supuesto 18)", () => {
    expect(CONFIG_PERI.sistemasSinPelicula).toEqual(["Digital", "Digitalizado"]);
  });

  it("PERIAPICAL_PORTATIL usa el mismo objeto de config y el mismo catálogo (supuesto 19)", () => {
    expect(CONFIG_PERI_PORTATIL).toBe(CONFIG_PERI);
    expect(CATALOGO_SECCIONES_PERI_PORTATIL).toBe(CATALOGO_SECCIONES_PERI);
  });
});
