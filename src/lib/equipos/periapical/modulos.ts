import type { ModuloVisita } from "../types";

// El módulo `info` es del núcleo (presente en toda visita) y no se declara aquí.
// Los ids deben calzar con el mapa UI por tipo (`modulos-por-tipo.ts`), que la
// fase 4 conectará sin renombrar.
export const MODULOS_PERIAPICAL: ModuloVisita[] = [
  {
    id: "grupo-a",
    nombre: "Levantamiento Radiométrico e Inspección Visual",
    nombreCorto: "Levantamiento",
    icon: "Gauge",
    orden: 1,
    requerido: true,
    ruta: "peri/grupo-a",
  },
  {
    id: "grupo-b",
    nombre: "RaySafe: Tiempo, kVp, CHR, Kerma y Rendimiento",
    nombreCorto: "RaySafe",
    icon: "Zap",
    orden: 2,
    requerido: true,
    ruta: "peri/grupo-b",
  },
  {
    id: "grupo-c",
    nombre: "Colimación y Procesamiento de Películas",
    nombreCorto: "Colimación",
    icon: "Target",
    orden: 3,
    requerido: true,
    ruta: "peri/grupo-c",
  },
  {
    id: "pre-informe",
    nombre: "Pre-Informe PDF",
    nombreCorto: "Pre-Informe",
    icon: "FileText",
    orden: 99,
    requerido: false,
    ruta: "pre-informe",
  },
];
