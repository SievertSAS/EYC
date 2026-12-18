import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getLogoBase64,
  getMarcaAguaBase64,
  resetLogoCache,
  resetMarcaAguaCache,
} from "./activos-informe";
import * as generador from "./generar-pre-informe";

// PNG 1x1 válido.
function okPngFetch() {
  const bytes = Uint8Array.from(
    atob(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    ),
    (c) => c.charCodeAt(0)
  );
  return vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    blob: async () => new Blob([bytes], { type: "image/png" }),
  });
}

beforeEach(() => {
  resetLogoCache();
  resetMarcaAguaCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("activos-informe", () => {
  it("getLogoBase64 devuelve un data URL y cachea el resultado", async () => {
    const fetchMock = okPngFetch();
    vi.stubGlobal("fetch", fetchMock);
    const a = await getLogoBase64();
    const b = await getLogoBase64();
    expect(a).toMatch(/^data:/);
    expect(b).toBe(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/logo-informe-v2.png");
  });

  it("resetLogoCache fuerza una nueva descarga", async () => {
    const fetchMock = okPngFetch();
    vi.stubGlobal("fetch", fetchMock);
    await getLogoBase64();
    resetLogoCache();
    await getLogoBase64();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("logo no disponible (404) resuelve a '' y el '' se cachea", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    vi.stubGlobal("fetch", fetchMock);
    await expect(getLogoBase64()).resolves.toBe("");
    await expect(getLogoBase64()).resolves.toBe("");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("getMarcaAguaBase64 cachea y resetMarcaAguaCache lo vacía", async () => {
    const fetchMock = okPngFetch();
    vi.stubGlobal("fetch", fetchMock);
    await expect(getMarcaAguaBase64()).resolves.toMatch(/^data:/);
    await getMarcaAguaBase64();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/marca-agua-sievert.png");
    resetMarcaAguaCache();
    await getMarcaAguaBase64();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("marca de agua con fallo de red resuelve a '' sin lanzar", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network")));
    await expect(getMarcaAguaBase64()).resolves.toBe("");
  });

  it("generar-pre-informe re-exporta las mismas funciones (misma identidad)", () => {
    expect(generador.getLogoBase64).toBe(getLogoBase64);
    expect(generador.getMarcaAguaBase64).toBe(getMarcaAguaBase64);
    expect(generador.resetLogoCache).toBe(resetLogoCache);
    expect(generador.resetMarcaAguaCache).toBe(resetMarcaAguaCache);
  });
});
