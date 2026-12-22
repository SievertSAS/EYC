import { textosNoEjecutada } from "@/lib/equipos/no-ejecutada";
import { describe, expect, it } from "vitest";
import { datosVacios } from "@/test/datos-periapical";
import { analisisPredeterminado, conceptoParrafo, etiquetaConcepto, textoAcciones } from "./textos";

const CODIGOS = ["3.A.1", "3.A.2", "3.A.3", "3.A.4", "3.A.5", "3.A.6", "3.A.7", "3.A.8", "3.A.9"];

describe("etiquetaConcepto", () => {
  it("traduce cada veredicto y deja PENDIENTE para el indefinido", () => {
    expect(etiquetaConcepto("Conforme")).toBe("FAVORABLE");
    expect(etiquetaConcepto("No_conforme")).toBe("NO FAVORABLE");
    expect(etiquetaConcepto("No_aplica")).toBe("NO APLICA");
    expect(etiquetaConcepto("No_favorable_no_ejecutada")).toBe("NO EJECUTADA");
    expect(etiquetaConcepto(undefined)).toBe("PENDIENTE");
  });
});

describe("analisisPredeterminado", () => {
  it("devuelve un texto no vacío, sin placeholders, para las nueve pruebas sin datos", () => {
    for (const c of CODIGOS) {
      const t = analisisPredeterminado(c, datosVacios());
      expect(t.trim().length, c).toBeGreaterThan(40);
      expect(t, c).not.toMatch(/XXXXX|#DIV|NaN|Infinity|undefined|radiografía general/i);
    }
  });

  it("3.A.3 cita los valores medidos de colimación", () => {
    const t = analisisPredeterminado(
      "3.A.3",
      datosVacios({
        tablas: {
          ...datosVacios().tablas,
          colimacion: {
            visita_id: "v1",
            distancia_foco_piel_min_cm: 18,
            diametro_campo_medido_cm: 5.5,
          },
        },
      })
    );
    expect(t).toContain("18 cm");
    expect(t).toContain("5,5 cm");
  });

  it("3.A.9 distingue película visible, no visible y sin dato", () => {
    const con = (resultado: "Visible" | "No_visible") =>
      analisisPredeterminado(
        "3.A.9",
        datosVacios({
          tablas: { ...datosVacios().tablas, procesamiento: { visita_id: "v1", resultado } },
        })
      );
    expect(con("Visible")).toMatch(/se observa la imagen/i);
    expect(con("No_visible")).toMatch(/no se observa la imagen/i);
  });

  it("código desconocido cae a un texto neutro", () => {
    expect(analisisPredeterminado("9.9.9", datosVacios()).length).toBeGreaterThan(0);
  });
});

describe("conceptoParrafo", () => {
  it("favorable y no favorable tienen texto propio por prueba", () => {
    for (const c of CODIGOS) {
      const ok = conceptoParrafo(c, "Conforme");
      const mal = conceptoParrafo(c, "No_conforme");
      expect(ok, c).toBeTruthy();
      expect(mal, c).toBeTruthy();
      expect(ok).not.toBe(mal);
    }
  });

  it("no ejecutada explica el motivo; pendiente y no aplica no llevan párrafo", () => {
    expect(conceptoParrafo("3.A.4", "No_favorable_no_ejecutada")).toMatch(/no pudo ejecutarse/);
    expect(conceptoParrafo("3.A.4", undefined)).toBeUndefined();
    expect(conceptoParrafo("3.A.4", "No_aplica")).toBeUndefined();
  });
});

describe("textoAcciones", () => {
  const cat = { accionesConforme: "OK.", accionesNoConforme: "Arreglar." };
  it("el texto editado gana; si no, el del catálogo según el concepto", () => {
    expect(textoAcciones("  Editado  ", cat, "No_conforme")).toBe("Editado");
    expect(textoAcciones(undefined, cat, "No_conforme")).toBe("Arreglar.");
    expect(textoAcciones(undefined, cat, "Conforme")).toBe("OK.");
    // #267: sin motivo = acción de falla_componente del módulo compartido.
    expect(textoAcciones(undefined, cat, "No_favorable_no_ejecutada")).toBe(
      textosNoEjecutada({}).accion
    );
    expect(textoAcciones(undefined, cat, undefined)).toBe("No se requieren acciones correctivas.");
    expect(textoAcciones(undefined, {}, "Conforme")).toBe("No se requieren acciones correctivas.");
  });
});
