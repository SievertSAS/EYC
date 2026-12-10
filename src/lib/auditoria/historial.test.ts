import { describe, it, expect, vi } from "vitest";
import {
  cargarHistorial,
  describirCambios,
  etiquetaCampo,
  formatearValor,
  puedeVerAuditoria,
  type FilaAuditoria,
} from "./historial";

function fila(overrides: Partial<FilaAuditoria> = {}): FilaAuditoria {
  return {
    id: 1,
    tabla: "clientes",
    registro_id: "c1",
    operacion: "UPDATE",
    cambios: {},
    auth_uid: null,
    usuario_id: null,
    usuario_nombre: null,
    rol: null,
    fecha: "2026-12-10T12:56:46Z",
    ...overrides,
  };
}

describe("puedeVerAuditoria", () => {
  it("matches the is_admin() RLS policy: coordinador and programador only", () => {
    expect(puedeVerAuditoria("coordinador")).toBe(true);
    expect(puedeVerAuditoria("programador")).toBe(true);
    expect(puedeVerAuditoria("tecnico")).toBe(false);
    expect(puedeVerAuditoria("comercial")).toBe(false);
    expect(puedeVerAuditoria(undefined)).toBe(false);
  });
});

describe("describirCambios", () => {
  it("lists each changed field of an UPDATE with before and after values", () => {
    const cambios = describirCambios(
      fila({
        cambios: {
          nombre_cliente: {
            antes: "HOSPITAL SUSANA LOPEZ",
            despues: "hospital regiosnal miraflores",
          },
          telefono: { antes: null, despues: "3001234567" },
        },
      })
    );
    expect(cambios).toEqual([
      {
        campo: "nombre_cliente",
        antes: "HOSPITAL SUSANA LOPEZ",
        despues: "hospital regiosnal miraflores",
      },
      { campo: "telefono", antes: "—", despues: "3001234567" },
    ]);
  });

  it("returns no field list for INSERT or DELETE (they are shown as a single event)", () => {
    expect(describirCambios(fila({ operacion: "INSERT", cambios: { nombre: "Ana" } }))).toEqual([]);
    expect(describirCambios(fila({ operacion: "DELETE", cambios: { nombre: "Ana" } }))).toEqual([]);
  });

  it("ignores malformed payloads instead of throwing", () => {
    expect(describirCambios(fila({ cambios: null }))).toEqual([]);
    expect(describirCambios(fila({ cambios: { campo: "valor suelto" } }))).toEqual([]);
  });
});

describe("formatearValor", () => {
  it("renders empty values as a dash and non-strings as text", () => {
    expect(formatearValor(null)).toBe("—");
    expect(formatearValor(undefined)).toBe("—");
    expect(formatearValor("")).toBe("—");
    expect(formatearValor(5)).toBe("5");
    expect(formatearValor(true)).toBe("Sí");
    expect(formatearValor(false)).toBe("No");
    expect(formatearValor(["kv", "ma"])).toBe('["kv","ma"]');
  });
});

describe("etiquetaCampo", () => {
  it("turns a column name into a readable label", () => {
    expect(etiquetaCampo("nombre_cliente")).toBe("Nombre cliente");
    expect(etiquetaCampo("nit")).toBe("Nit");
  });
});

describe("cargarHistorial", () => {
  function supabaseMock(result: { data: unknown; error: unknown }) {
    const query = {
      select: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue(result),
    };
    return { client: { from: vi.fn().mockReturnValue(query) }, query };
  }

  it("queries the audit rows of the given records, newest first", async () => {
    const filas = [fila()];
    const { client, query } = supabaseMock({ data: filas, error: null });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res = await cargarHistorial(client as any, ["c1", "s1"]);

    expect(res).toEqual(filas);
    expect(client.from).toHaveBeenCalledWith("auditoria_cambios");
    expect(query.in).toHaveBeenCalledWith("registro_id", ["c1", "s1"]);
    expect(query.order).toHaveBeenCalledWith("fecha", { ascending: false });
    expect(query.limit).toHaveBeenCalledWith(200);
  });

  it("does not hit the network when there are no records", async () => {
    const { client } = supabaseMock({ data: [], error: null });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(await cargarHistorial(client as any, [])).toEqual([]);
    expect(client.from).not.toHaveBeenCalled();
  });

  it("throws the Supabase error so the UI can show it", async () => {
    const { client } = supabaseMock({ data: null, error: { message: "boom" } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await expect(cargarHistorial(client as any, ["c1"])).rejects.toThrow("boom");
  });
});
