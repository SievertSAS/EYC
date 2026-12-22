import { describe, expect, it } from "vitest";
import type { DisparoRaysafe } from "../tipos";
import { calcularExactitudTiempo, veredictoGrupos, type ConfigExactitud } from "./tiempo";

const CONFIG_PERI_STYLE: ConfigExactitud = {
  grupos: null,
  porKvYTiempo: true,
  maxDesvPct: 10,
  maxCvPct: 5,
};
const CONFIG_CV10: ConfigExactitud = { ...CONFIG_PERI_STYLE, maxCvPct: 10 };

const disparo = (
  nominal: number,
  medido: number | undefined,
  extra: Partial<DisparoRaysafe> = {}
): DisparoRaysafe => ({
  tipo_medicion: "principal",
  grupo_numero: 1,
  toma_numero: 1,
  kv_nominal: 70,
  tiempo_nominal_s: nominal,
  tiempo_medido_s: medido,
  ...extra,
});

describe("calcularExactitudTiempo", () => {
  it("0.21/0.20/0.22 sobre nominal 0.2 -> desv 5 %, CV 4.76 % (conforme con CV <= 5)", () => {
    const [r] = calcularExactitudTiempo(
      [disparo(0.2, 0.21), disparo(0.2, 0.2), disparo(0.2, 0.22)],
      CONFIG_PERI_STYLE
    );
    expect(r.nominal).toBe(0.2);
    expect(r.kvNominal).toBe(70);
    expect(r.prom).toBeCloseTo(0.21, 10);
    expect(r.desvPct).toBeCloseTo(5, 10);
    expect(r.cvPct).toBeCloseTo(4.76, 2);
    expect(r.conforme).toBe(true);
  });

  it("mismo kind, dos configs: CV 8.25 % pasa con límite 10 y falla con límite 5", () => {
    const datos = [disparo(0.2, 0.2), disparo(0.2, 0.2), disparo(0.2, 0.23)];
    const [a] = calcularExactitudTiempo(datos, CONFIG_CV10);
    const [b] = calcularExactitudTiempo(datos, CONFIG_PERI_STYLE);
    expect(a.cvPct).toBeCloseTo(8.25, 2);
    expect(b.cvPct).toBe(a.cvPct);
    expect(a.conformeRepetibilidad).toBe(true);
    expect(a.conforme).toBe(true);
    expect(b.conformeRepetibilidad).toBe(false);
    expect(b.conforme).toBe(false);
    expect(veredictoGrupos([a])).toBe("Conforme");
    expect(veredictoGrupos([b])).toBe("No_conforme");
  });

  it("evaluaExactitud=false deja conformeExactitud en null y decide la repetibilidad", () => {
    const datos = [disparo(0.2, 0.3), disparo(0.2, 0.3), disparo(0.2, 0.3)];
    const [con] = calcularExactitudTiempo(datos, CONFIG_PERI_STYLE, true);
    const [sin] = calcularExactitudTiempo(datos, CONFIG_PERI_STYLE, false);
    expect(con.conformeExactitud).toBe(false);
    expect(con.conforme).toBe(false);
    expect(sin.conformeExactitud).toBeNull();
    expect(sin.conforme).toBe(true);
  });

  it("sin porKvYTiempo agrupa solo por tiempo nominal y filtra por grupos", () => {
    const cfg: ConfigExactitud = {
      grupos: new Set([1]),
      porKvYTiempo: false,
      maxDesvPct: 10,
      maxCvPct: 10,
    };
    const rs = calcularExactitudTiempo(
      [
        disparo(0.2, 0.2, { kv_nominal: 60 }),
        disparo(0.2, 0.2, { kv_nominal: 80 }),
        disparo(0.4, 0.4, { grupo_numero: 2 }),
      ],
      cfg
    );
    expect(rs).toHaveLength(1);
    expect(rs[0].nominal).toBe(0.2);
    expect(rs[0].kvNominal).toBeUndefined();
  });

  it("con porKvYTiempo separa los mismos tiempos de distinto kV (orden por kV, luego t)", () => {
    const rs = calcularExactitudTiempo(
      [disparo(0.2, 0.2, { kv_nominal: 80 }), disparo(0.2, 0.2, { kv_nominal: 60 })],
      CONFIG_PERI_STYLE
    );
    expect(rs.map((r) => r.kvNominal)).toEqual([60, 80]);
  });

  it("descarta disparos sin tiempo medido o sin kV (cuando agrupa por kV) y media 0 -> CV 0", () => {
    expect(calcularExactitudTiempo([disparo(0.2, undefined)], CONFIG_PERI_STYLE)).toEqual([]);
    expect(
      calcularExactitudTiempo([disparo(0.2, 0.2, { kv_nominal: undefined })], CONFIG_PERI_STYLE)
    ).toEqual([]);
    const [r] = calcularExactitudTiempo([disparo(0.2, 0), disparo(0.2, 0)], CONFIG_PERI_STYLE);
    expect(r.prom).toBe(0);
    expect(r.cvPct).toBe(0);
  });

  it("borde: desviación exactamente en el límite es conforme", () => {
    const [r] = calcularExactitudTiempo([disparo(1, 1.1)], {
      ...CONFIG_PERI_STYLE,
      maxDesvPct: 11,
    });
    expect(r.conformeExactitud).toBe(true);
    const [s] = calcularExactitudTiempo([disparo(1, 1.2)], CONFIG_PERI_STYLE);
    expect(s.conformeExactitud).toBe(false);
  });
});

describe("veredictoGrupos", () => {
  it("vacío -> pendiente; algún no conforme -> No_conforme; todos conformes -> Conforme", () => {
    expect(veredictoGrupos([])).toBeUndefined();
    expect(veredictoGrupos([{ conforme: true }, { conforme: false }])).toBe("No_conforme");
    expect(veredictoGrupos([{ conforme: true }, { conforme: true }])).toBe("Conforme");
  });
});

describe("calcularExactitudTiempo — límites inclusivos con coma flotante (#268)", () => {
  it("CV exactamente 5 % (calculado 5.000000000000004) -> repetibilidad Conforme", () => {
    const [r] = calcularExactitudTiempo(
      [disparo(1, 0.95), disparo(1, 1), disparo(1, 1.05)],
      CONFIG_PERI_STYLE
    );
    expect(r.cvPct).toBe(5.000000000000004);
    expect(r.conformeRepetibilidad).toBe(true);
    expect(r.conforme).toBe(true);
  });

  it("desviación exactamente 10 % (calculada 10.000000000000009) -> exactitud Conforme", () => {
    const [r] = calcularExactitudTiempo([disparo(1, 1.1), disparo(1, 1.1)], CONFIG_PERI_STYLE);
    expect(r.desvPct).toBe(10.000000000000009);
    expect(r.conformeExactitud).toBe(true);
    expect(r.conforme).toBe(true);
  });

  it("sin redondeo a lo mostrado: CV 5.04 % sigue No conforme contra <= 5 %", () => {
    const [r] = calcularExactitudTiempo(
      [disparo(1, 0.9496), disparo(1, 1), disparo(1, 1.0504)],
      CONFIG_PERI_STYLE
    );
    expect(r.cvPct).toBeCloseTo(5.04, 10);
    expect(r.conformeRepetibilidad).toBe(false);
  });
});
