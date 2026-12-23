import { describe, expect, it } from "vitest";
import type { Informe, InformeVersion } from "@/lib/db/types";
import { resumirInformeVisita } from "./estado-informe-visita";

// ============================================================
//  #265 — estado del informe de una visita (sin informe / aprobado
//  sin PDF / oficial / en corrección por el cliente)
// ============================================================

function informe(overrides: Partial<Informe> = {}): Informe {
  return {
    id: "inf-1",
    visita_id: "v-1",
    equipo_id: "eq-1",
    ubicacion_id: "ub-1",
    numero_informe: "EYC-2026-001",
    version_actual: 1,
    qr_token: "qr-1",
    fecha_emision: "2026-03-01",
    fecha_vencimiento: "2028-03-01",
    estado: "aprobado",
    ...overrides,
  };
}

function version(overrides: Partial<InformeVersion> = {}): InformeVersion {
  return {
    id: "ver-1",
    informe_id: "inf-1",
    numero_version: 1,
    fecha_generacion: "2026-03-01T00:00:00Z",
    estado: "aprobado",
    ...overrides,
  };
}

describe("resumirInformeVisita", () => {
  it("sin informes → sin_informe", () => {
    const r = resumirInformeVisita([], []);
    expect(r.estado).toBe("sin_informe");
    expect(r.informe).toBeUndefined();
    expect(r.numeroInforme).toBeUndefined();
  });

  it("solo informes borrados (deleted_at) → sin_informe", () => {
    const r = resumirInformeVisita(
      [informe({ deleted_at: "2026-03-02T00:00:00Z" })],
      [version({ pdf_url: "inf-1/v1.pdf" })]
    );
    expect(r.estado).toBe("sin_informe");
  });

  it("aprobado sin versión registrada → aprobado_sin_pdf", () => {
    const r = resumirInformeVisita([informe()], []);
    expect(r.estado).toBe("aprobado_sin_pdf");
    expect(r.numeroInforme).toBe("EYC-2026-001");
    expect(r.informe?.id).toBe("inf-1");
  });

  it("versión actual sin pdf_url (falló la subida) → aprobado_sin_pdf", () => {
    const r = resumirInformeVisita([informe()], [version()]);
    expect(r.estado).toBe("aprobado_sin_pdf");
    expect(r.versionActual?.id).toBe("ver-1");
  });

  it("versión actual con pdf_url → oficial", () => {
    const r = resumirInformeVisita([informe()], [version({ pdf_url: "inf-1/v1.pdf" })]);
    expect(r.estado).toBe("oficial");
  });

  it("solo cuenta la versión ACTUAL: v1 con PDF y v2 sin PDF → aprobado_sin_pdf", () => {
    const r = resumirInformeVisita(
      [informe({ version_actual: 2 })],
      [
        version({ id: "ver-1", numero_version: 1, pdf_url: "inf-1/v1.pdf" }),
        version({ id: "ver-2", numero_version: 2 }),
      ]
    );
    expect(r.estado).toBe("aprobado_sin_pdf");
    expect(r.versionActual?.id).toBe("ver-2");
  });

  it("una versión actual borrada no cuenta como oficial", () => {
    const r = resumirInformeVisita(
      [informe()],
      [version({ pdf_url: "inf-1/v1.pdf", deleted_at: "2026-03-02T00:00:00Z" })]
    );
    expect(r.estado).toBe("aprobado_sin_pdf");
    expect(r.versionActual).toBeUndefined();
  });

  it("ignora versiones de otros informes", () => {
    const r = resumirInformeVisita(
      [informe()],
      [version({ informe_id: "otro", pdf_url: "otro/v1.pdf" })]
    );
    expect(r.estado).toBe("aprobado_sin_pdf");
  });

  it("estado correccion_cliente → en_correccion aunque la versión anterior tenga PDF", () => {
    const r = resumirInformeVisita(
      [informe({ estado: "correccion_cliente" })],
      [version({ pdf_url: "inf-1/v1.pdf" })]
    );
    expect(r.estado).toBe("en_correccion");
  });

  it("#271: estado correccion_fisica (visita reabierta) → en_correccion", () => {
    const r = resumirInformeVisita(
      [informe({ estado: "correccion_fisica" })],
      [version({ pdf_url: "inf-1/v1.pdf" })]
    );
    expect(r.estado).toBe("en_correccion");
  });

  it("vigente/vencido con PDF siguen siendo oficial", () => {
    for (const estado of ["vigente", "vencido"] as const) {
      const r = resumirInformeVisita([informe({ estado })], [version({ pdf_url: "x.pdf" })]);
      expect(r.estado).toBe("oficial");
    }
  });

  it("con informes duplicados toma el de mayor version_actual (no borrado)", () => {
    const r = resumirInformeVisita(
      [
        informe({ id: "inf-a", numero_informe: "EYC-2026-001", version_actual: 1 }),
        informe({ id: "inf-b", numero_informe: "EYC-2026-002", version_actual: 2 }),
        informe({
          id: "inf-c",
          numero_informe: "EYC-2026-003",
          version_actual: 9,
          deleted_at: "2026-03-02T00:00:00Z",
        }),
      ],
      [version({ informe_id: "inf-b", numero_version: 2, pdf_url: "inf-b/v2.pdf" })]
    );
    expect(r.numeroInforme).toBe("EYC-2026-002");
    expect(r.estado).toBe("oficial");
  });
});
