import { conceptoPunto, dosisAnualMsv } from "@/lib/equipos/pruebas/levantamiento";
import { CONFIG_PERI } from "@/lib/equipos/periapical/config-pruebas";
import type { PeriMedicionRadiometrica } from "@/lib/equipos/periapical/db/types";

// ============================================================
//  Cálculo puro de un punto del levantamiento radiométrico (3.A.1).
//
//  Dosis y concepto salen de `pruebas/levantamiento` con la config de
//  PERIAPICAL (límites 5 / 0.5 mSv/año). La carga de trabajo W llega por
//  contexto: este módulo no lee ningún W estándar propio.
// ============================================================

export interface ContextoPunto {
  /** Carga de trabajo usada (mA·min/semana). */
  w: number;
  /** Corriente de la prueba I (mA), del setup. */
  corrienteMa: number;
  /** Semanas laborales por año. */
  semanas: number;
}

export type CamposCalculadosPunto = Pick<
  PeriMedicionRadiometrica,
  | "tasa_dosis_msv_h"
  | "factor_uso_u"
  | "carga_trabajo_w"
  | "corriente_prueba_i"
  | "dosis_anual_msv"
  | "concepto"
>;

/** Los factores T/U ausentes o 0 se resuelven a 1, igual que en CONVENCIONAL 2.1. */
function factor(v: number | undefined): number {
  return v ? v : 1;
}

export function calcularCamposPunto(
  p: PeriMedicionRadiometrica,
  ctx: ContextoPunto
): CamposCalculadosPunto {
  const u = factor(p.factor_uso_u);
  const dosis =
    p.tasa_dosis_usv_h == null
      ? undefined
      : dosisAnualMsv({
          tasaUsvH: p.tasa_dosis_usv_h,
          t: factor(p.factor_ocupacion_t),
          u,
          w: ctx.w,
          semanas: ctx.semanas,
          corrienteMa: ctx.corrienteMa,
        });
  return {
    tasa_dosis_msv_h: p.tasa_dosis_usv_h ? p.tasa_dosis_usv_h / 1000 : undefined,
    factor_uso_u: u,
    carga_trabajo_w: ctx.w,
    corriente_prueba_i: ctx.corrienteMa,
    dosis_anual_msv: dosis,
    concepto: conceptoPunto(dosis, p.tipo_area, CONFIG_PERI.levantamiento),
  };
}
