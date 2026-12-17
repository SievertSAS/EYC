import { describe, expect, it } from "vitest";
import type { DisparoRaysafe } from "../tipos";
import type { ConfigExactitud } from "./tiempo";
import { calcularExactitudKv } from "./kv";

const CFG: ConfigExactitud = { grupos: null, porKvYTiempo: true, maxDesvPct: 10, maxCvPct: 5 };

const disparo = (
  nominal: number,
  medido: number | undefined,
  extra: Partial<DisparoRaysafe> = {}
): DisparoRaysafe => ({
  tipo_medicion: "principal",
  grupo_numero: 1,
  toma_numero: 1,
  kv_nominal: nominal,
  tiempo_nominal_s: 0.1,
  kv_medido: medido,
  ...extra,
});

describe("calcularExactitudKv", () => {
  it("66/67/68 sobre 70 kV -> desv 4.29 %, CV 1.49 % (conforme)", () => {
    const [r] = calcularExactitudKv([disparo(70, 66), disparo(70, 67), disparo(70, 68)], CFG);
    expect(r.nominal).toBe(70);
    expect(r.kvNominal).toBe(70);
    expect(r.prom).toBe(67);
    expect(r.desvPct).toBeCloseTo(4.29, 2);
    expect(r.cvPct).toBeCloseTo(1.49, 2);
    expect(r.conformeExactitud).toBe(true);
    expect(r.conformeRepetibilidad).toBe(true);
    expect(r.conforme).toBe(true);
  });

  it("61/62/63 sobre 70 kV -> desv 11.43 % (no conforme por exactitud)", () => {
    const [r] = calcularExactitudKv([disparo(70, 61), disparo(70, 62), disparo(70, 63)], CFG);
    expect(r.desvPct).toBeCloseTo(11.43, 2);
    expect(r.conformeExactitud).toBe(false);
    expect(r.conforme).toBe(false);
  });

  it("67/70/73 (CV 4.29 %) pasa y 66/70/74 (CV 5.71 %) falla con CV <= 5", () => {
    const [a] = calcularExactitudKv([disparo(70, 67), disparo(70, 70), disparo(70, 73)], CFG);
    const [b] = calcularExactitudKv([disparo(70, 66), disparo(70, 70), disparo(70, 74)], CFG);
    expect(a.cvPct).toBeCloseTo(4.29, 2);
    expect(a.conforme).toBe(true);
    expect(b.cvPct).toBeCloseTo(5.71, 2);
    expect(b.conformeRepetibilidad).toBe(false);
    expect(b.conformeExactitud).toBe(true);
    expect(b.conforme).toBe(false);
  });

  it("agrupa por (kV, t) y sin porKvYTiempo solo por kV", () => {
    const datos = [
      disparo(70, 70, { tiempo_nominal_s: 0.1 }),
      disparo(70, 70, { tiempo_nominal_s: 0.2 }),
    ];
    expect(calcularExactitudKv(datos, CFG)).toHaveLength(2);
    const solo = calcularExactitudKv(datos, { ...CFG, porKvYTiempo: false });
    expect(solo).toHaveLength(1);
    expect(solo[0].prom).toBe(70);
  });

  it("descarta kV medido ausente y respeta el filtro de grupos", () => {
    expect(calcularExactitudKv([disparo(70, undefined)], CFG)).toEqual([]);
    expect(
      calcularExactitudKv([disparo(70, 70, { grupo_numero: 3 })], { ...CFG, grupos: new Set([1]) })
    ).toEqual([]);
    expect(calcularExactitudKv([disparo(70, 70, { tiempo_nominal_s: undefined })], CFG)).toEqual(
      []
    );
  });
});
