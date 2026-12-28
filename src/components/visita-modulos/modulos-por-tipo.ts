// ============================================================
//  Mapa UI de módulos por tipo de equipo
//  Vive en components/ (no en lib/equipos) para que el registro de paquetes
//  siga libre de React. Estático a propósito: offline-first, sin next/dynamic.
// ============================================================

import type { ComponentType } from "react";
import type { TipoEquipo } from "@/lib/db/types";
import { InfoModulo } from "./info-modulo";
import { GrupoAModulo } from "./grupo-a-modulo";
import { GrupoBModulo } from "./grupo-b-modulo";
import { GrupoCModulo } from "./grupo-c-modulo";
import { GrupoDModulo } from "./grupo-d-modulo";
import { GrupoEModulo } from "./grupo-e-modulo";
import { PreInformeModulo } from "./pre-informe-modulo";
import { PeriGrupoAModulo } from "./periapical/peri-grupo-a-modulo";
import { PeriGrupoBModulo } from "./periapical/peri-grupo-b-modulo";
import { PeriGrupoCModulo } from "./periapical/peri-grupo-c-modulo";
import { PreInformePeriModulo } from "./periapical/pre-informe-peri-modulo";

export type ModuloComponent = ComponentType<{ visitaId: string }>;

/** Módulos del núcleo, presentes en toda visita sin importar el tipo. */
const MODULOS_NUCLEO: Record<string, ModuloComponent> = {
  info: InfoModulo,
};

/** Módulos propios de cada tipo con paquete. */
const MODULOS_POR_TIPO: Partial<Record<TipoEquipo, Record<string, ModuloComponent>>> = {
  CONVENCIONAL: {
    "grupo-a": GrupoAModulo,
    "grupo-b": GrupoBModulo,
    "grupo-c": GrupoCModulo,
    "grupo-d": GrupoDModulo,
    "grupo-e": GrupoEModulo,
    "pre-informe": PreInformeModulo,
  },
  PERIAPICAL: {
    "grupo-a": PeriGrupoAModulo,
    "grupo-b": PeriGrupoBModulo,
    "grupo-c": PeriGrupoCModulo,
    "pre-informe": PreInformePeriModulo,
  },
  // Legacy (#295): hoy el portátil es PERIAPICAL + tipo_instalacion 'portatil'.
  PERIAPICAL_PORTATIL: {
    "grupo-a": PeriGrupoAModulo,
    "grupo-b": PeriGrupoBModulo,
    "grupo-c": PeriGrupoCModulo,
    "pre-informe": PreInformePeriModulo,
  },
};

/** Componente de un módulo de visita, o undefined si el tipo no lo declara. */
export function componenteDeModulo(
  tipo: TipoEquipo | undefined,
  moduloId: string
): ModuloComponent | undefined {
  return MODULOS_NUCLEO[moduloId] ?? (tipo ? MODULOS_POR_TIPO[tipo]?.[moduloId] : undefined);
}
