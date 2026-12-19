import { describe, expect, it } from "vitest";
import { NAMESPACE_SIEVERT, uuidV5 } from "./uuid";

const FORMATO_V5 = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const NAMESPACE_DNS = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

describe("uuidV5", () => {
  it("coincide con el vector de referencia RFC 4122 (DNS, python.org)", async () => {
    await expect(uuidV5("python.org", NAMESPACE_DNS)).resolves.toBe(
      "886313e1-3b8a-5372-9b90-0c9aee199e5d"
    );
  });

  it("mismas entradas → mismo uuid", async () => {
    const a = await uuidV5("conv_cae_mediciones|v1|3");
    const b = await uuidV5("conv_cae_mediciones|v1|3");
    expect(a).toBe(b);
  });

  it("entradas distintas → uuids distintos", async () => {
    const ids = await Promise.all([
      uuidV5("conv_cae_mediciones|v1|3"),
      uuidV5("conv_cae_mediciones|v1|4"),
      uuidV5("conv_cae_mediciones|v2|3"),
      uuidV5("conv_raysafe_mediciones|v1|3"),
    ]);
    expect(new Set(ids).size).toBe(4);
  });

  it("produce un uuid v5 válido (versión 5, variante RFC 4122)", async () => {
    expect(await uuidV5("cualquier|cosa")).toMatch(FORMATO_V5);
  });

  it("usa por defecto el namespace propio (distinto del DNS)", async () => {
    expect(NAMESPACE_SIEVERT).toMatch(/^[0-9a-f-]{36}$/);
    expect(await uuidV5("python.org")).not.toBe(await uuidV5("python.org", NAMESPACE_DNS));
  });

  it("rechaza un namespace mal formado", async () => {
    await expect(uuidV5("x", "no-es-uuid")).rejects.toThrow(/namespace/i);
  });
});
