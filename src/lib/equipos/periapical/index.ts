import type { EquipmentPackage } from "../types";
import { MODULOS_PERIAPICAL } from "./modulos";
import { GRUPOS_PERIAPICAL } from "./grupos";
import { estadoPruebasPorModulo } from "./estado-modulos";
import { evaluarConceptoGeneral } from "./concepto-general";
import { plantillaBase } from "./plantilla-base";
import { CATALOGO_SECCIONES_PERI, CATALOGO_SECCIONES_PERI_PORTATIL } from "./informe-secciones";

/**
 * Paquete de PERIAPICAL (FT-LEC-6a). NO está registrado en `PACKAGES`: hasta la
 * fase 4 nada lo consume y los tests llaman a sus hooks directamente.
 */
export const PERIAPICAL_PACKAGE: EquipmentPackage = {
  tipo_equipo: "PERIAPICAL",
  nombre: "Equipo de radiografía intraoral (periapical)",
  plantilla_informe: "FT-LEC-6a",
  modulos: MODULOS_PERIAPICAL,
  grupos: GRUPOS_PERIAPICAL,
  // Hook sin uso (como CONVENCIONAL): el PDF sale por `generarPreInforme`.
  generarInforme: async () => null,
  estadoPruebasPorModulo,
  evaluarConceptoGeneral,
  plantillaBase,
  catalogoSecciones: () => CATALOGO_SECCIONES_PERI,
  pruebasEnTablasPropias: true,
};

/**
 * LEGACY (#295): el periapical portátil es PERIAPICAL + `tipo_instalacion =
 * 'portatil'`; este paquete lo resuelven `tipoDePaquete` y el alias
 * `PERIAPICAL_PORTATIL` de filas viejas. Mismo catálogo y plantilla que PERIAPICAL
 * (supuesto 19). NO está registrado en `PACKAGES`. Su `generarInforme` es el
 * mismo hook sin uso (devuelve `null`, como CONVENCIONAL): el PDF se genera por
 * `generarPreInforme`.
 */
export const PERIAPICAL_PORTATIL_PACKAGE: EquipmentPackage = {
  ...PERIAPICAL_PACKAGE,
  tipo_equipo: "PERIAPICAL_PORTATIL",
  nombre: "Equipo de radiografía intraoral portátil (periapical)",
  catalogoSecciones: () => CATALOGO_SECCIONES_PERI_PORTATIL,
};
