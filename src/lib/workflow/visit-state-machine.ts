import { db } from "@/lib/db";
import { editarRegistrandoCampos } from "@/lib/db/campos-pendientes";
import { logger } from "@/lib/logger";
import type { EstadoVisita, Solicitud } from "@/lib/db/types";
import { getVisitCompleteness } from "./module-completeness";

// ============================================================
//  Máquina de estados para el ciclo de vida de visitas
//  Funciones puras con gates de validación
// ============================================================

import type { EstadoInforme, RolUsuario } from "@/lib/db/types";

export type VisitAction =
  | "iniciar_visita"
  | "enviar_revision"
  | "aprobar"
  | "devolver"
  | "marcar_enviado"
  | "solicitar_ajustes_cliente"
  | "reabrir";

export interface ActionDefinition {
  action: VisitAction;
  label: string;
  description: string;
  target: EstadoVisita;
  roles: RolUsuario[];
  /** Si true, ejecuta validación de módulos antes de permitir */
  hasGate: boolean;
  /** Si true, la UI debe pedir una razón escrita antes de ejecutar */
  requiereRazon?: boolean;
  variant: "primary" | "success" | "warning" | "destructive";
  icon: string; // nombre del icono de lucide-react
}

export interface GateResult {
  canProceed: boolean;
  errors: { moduleId: string; message: string }[];
}

export interface TransitionResult {
  success: boolean;
  newState?: EstadoVisita;
  error?: string;
  gateResult?: GateResult;
}

// ─── Mapa de transiciones ───

const TRANSITIONS: Record<EstadoVisita, ActionDefinition[]> = {
  asignada: [
    {
      action: "iniciar_visita",
      label: "Iniciar Visita",
      description: "Comenzar la ejecución del servicio",
      target: "en_progreso",
      roles: ["tecnico", "coordinador"],
      hasGate: false,
      variant: "primary",
      icon: "Play",
    },
  ],
  en_progreso: [
    {
      action: "enviar_revision",
      label: "Enviar a Revisión",
      description:
        "Marcar como lista y enviar al ingeniero para revisión (requiere módulos obligatorios)",
      target: "en_revision",
      roles: ["tecnico", "coordinador"],
      hasGate: true,
      variant: "success",
      icon: "Send",
    },
  ],
  en_revision: [
    {
      action: "aprobar",
      label: "Aprobar",
      description: "Aprobar el informe y generar documento final",
      target: "aprobada",
      roles: ["tecnico", "coordinador", "programador"],
      // #8: aprobar publica el PDF oficial (QR + hash) — no debe poder
      // aprobarse una visita incompleta. Mismo gate de completitud que
      // enviar_revision (los datos pueden haber cambiado desde entonces).
      hasGate: true,
      variant: "success",
      icon: "BadgeCheck",
    },
    {
      action: "devolver",
      label: "Devolver con Observaciones",
      description: "Devolver al técnico para correcciones",
      target: "en_progreso",
      roles: ["tecnico", "coordinador", "programador"],
      hasGate: false,
      requiereRazon: true,
      variant: "warning",
      icon: "RotateCcw",
    },
  ],
  aprobada: [
    {
      action: "marcar_enviado",
      label: "Marcar como Enviado",
      description: "Confirmar que el informe ya fue entregado al cliente",
      target: "enviada",
      roles: ["coordinador", "programador"],
      hasGate: false,
      variant: "primary",
      icon: "Send",
    },
    {
      // #271: corregir una visita aprobada sin editar datos de un informe
      // emitido. Vuelve a captura y la re-aprobación emite la versión
      // siguiente; el PDF oficial anterior se conserva.
      action: "reabrir",
      label: "Reabrir visita",
      description: "Volver la visita a captura para corregirla — se emitirá una nueva versión",
      target: "en_progreso",
      roles: ["coordinador"],
      hasGate: false,
      requiereRazon: true,
      variant: "warning",
      icon: "RotateCcw",
    },
  ],
  enviada: [
    {
      action: "solicitar_ajustes_cliente",
      label: "Solicitar Ajustes (Cliente)",
      description: "El cliente reportó que se necesitan ajustes — devolver al técnico",
      target: "en_progreso",
      roles: ["coordinador", "programador"],
      hasGate: false,
      requiereRazon: true,
      variant: "warning",
      icon: "RotateCcw",
    },
  ],
};

// ─── Orden de estados para timeline ───

export const ESTADO_ORDER: EstadoVisita[] = [
  "asignada",
  "en_progreso",
  "en_revision",
  "aprobada",
  "enviada",
];

export const ESTADO_CONFIG: Record<
  EstadoVisita,
  { label: string; color: string; bgColor: string; borderColor: string }
> = {
  asignada: {
    label: "Asignada",
    color: "text-slate-600",
    bgColor: "bg-slate-100",
    borderColor: "border-slate-200",
  },
  en_progreso: {
    label: "En Progreso",
    color: "text-amber-700",
    bgColor: "bg-amber-100",
    borderColor: "border-amber-200",
  },
  en_revision: {
    label: "En Revisión",
    color: "text-purple-700",
    bgColor: "bg-purple-100",
    borderColor: "border-purple-200",
  },
  aprobada: {
    label: "Aprobada",
    color: "text-emerald-700",
    bgColor: "bg-emerald-100",
    borderColor: "border-emerald-200",
  },
  enviada: {
    label: "Enviada",
    color: "text-blue-700",
    bgColor: "bg-blue-100",
    borderColor: "border-blue-200",
  },
};

/**
 * Acciones que devuelven la visita a captura con un informe ya emitido, y el
 * estado en que queda el informe. La re-aprobación crea la versión siguiente
 * y usa este estado para su `motivo_cambio` (ver `crearInformeDesdeVisita`).
 * #271: "reabrir" comparte los efectos de "solicitar_ajustes_cliente"; solo
 * cambia el estado ("correccion_fisica", permitido por el CHECK de informes),
 * que se sincroniza con el informe y distingue la corrección interna.
 */
const ESTADO_INFORME_EN_CORRECCION: Partial<Record<VisitAction, EstadoInforme>> = {
  solicitar_ajustes_cliente: "correccion_cliente",
  reabrir: "correccion_fisica",
};

/** Acciones que registran el motivo de devolución en la visita. */
const ACCIONES_CON_OBSERVACIONES: VisitAction[] = [
  "devolver",
  ...(Object.keys(ESTADO_INFORME_EN_CORRECCION) as VisitAction[]),
];

export const ERROR_MOTIVO_REQUERIDO = "Debes escribir el motivo para realizar esta acción";

// ─── Mapeo visita → solicitud pipeline ───

const SOLICITUD_SYNC: Partial<Record<EstadoVisita, string>> = {
  en_progreso: "ejecucion",
  en_revision: "ejecucion",
  aprobada: "notificado",
  enviada: "enviado",
};

// ─── API pública ───

/**
 * Contexto de la visita sobre la que se pregunta. `esAsignado` es true solo si
 * el usuario actual ES el técnico de la visita (`visitas.tecnico_id`).
 */
export interface VisitActionContext {
  esAsignado?: boolean;
}

export const ERROR_NO_ASIGNADO =
  "Solo el técnico asignado o un coordinador puede realizar esta acción";

/**
 * True si el usuario es el técnico asignado a la visita. Sin técnico en la
 * visita o sin usuario no hay asignación probada.
 */
export function esTecnicoAsignado(
  tecnicoId: string | null | undefined,
  usuarioId: string | null | undefined
): boolean {
  return !!tecnicoId && !!usuarioId && tecnicoId === usuarioId;
}

/**
 * Devuelve las acciones disponibles para el estado y rol actuales.
 *
 * #211: un técnico solo puede actuar sobre SU visita (la RLS de la 048 rechaza
 * las escrituras de los demás). Por defecto seguro, un técnico sin asignación
 * probada (`ctx.esAsignado !== true`) no recibe ninguna acción. Los roles
 * administrativos (coordinador, programador) no dependen de la asignación.
 */
export function getAvailableActions(
  estado: EstadoVisita,
  cargo: RolUsuario,
  ctx?: VisitActionContext
): ActionDefinition[] {
  if (cargo === "tecnico" && ctx?.esAsignado !== true) return [];
  return (TRANSITIONS[estado] ?? []).filter((t) => t.roles.includes(cargo));
}

/**
 * Verifica si una transición específica es posible (sin ejecutar gates).
 */
export function canTransition(
  estado: EstadoVisita,
  action: VisitAction,
  cargo: RolUsuario,
  ctx?: VisitActionContext
): boolean {
  return getAvailableActions(estado, cargo, ctx).some((t) => t.action === action);
}

/**
 * Ejecuta la gate de validación para una acción.
 * Retorna si puede proceder y los errores de bloqueo.
 */
const GATED_ACTIONS: VisitAction[] = ["enviar_revision", "aprobar"];

export async function checkGate(visitaId: string, action: VisitAction): Promise<GateResult> {
  if (GATED_ACTIONS.includes(action)) {
    const completeness = await getVisitCompleteness(visitaId);

    const errors = completeness.blocking.map((moduleId) => ({
      moduleId,
      message: getBlockingMessage(moduleId),
    }));

    // Ninguna prueba puede quedar PENDIENTE: solo se envía a revisión / se
    // aprueba con todas las pruebas en Favorable, No favorable o No aplica.
    // Aplica a todos los grupos, incluidos los opcionales (CAE); una prueba
    // marcada "No aplica" (incluida = false) no cuenta como pendiente.
    if (completeness.pendientesPruebas > 0) {
      const n = completeness.pendientesPruebas;
      errors.push({
        moduleId: "pruebas-pendientes",
        message:
          n === 1
            ? "Queda 1 prueba sin concepto: complete los datos o márquela como “No aplica”."
            : `Quedan ${n} pruebas sin concepto: complete los datos o márquelas como “No aplica”.`,
      });
    }

    if (errors.length > 0) {
      return { canProceed: false, errors };
    }
  }
  return { canProceed: true, errors: [] };
}

/**
 * Ejecuta una transición de estado en la base de datos.
 * Valida rol, asignación del técnico (#211), estado actual y gates antes de
 * proceder. La asignación se calcula aquí con `extra.usuarioId`: un técnico
 * que no pase su usuarioId no puede actuar.
 */
export async function executeTransition(
  visitaId: string,
  action: VisitAction,
  cargo: RolUsuario,
  extra?: { observaciones_revision?: string; usuarioId?: string }
): Promise<TransitionResult> {
  const visita = await db.visitas.get(visitaId);
  if (!visita) {
    return { success: false, error: "Visita no encontrada" };
  }

  const esAsignado = esTecnicoAsignado(visita.tecnico_id, extra?.usuarioId);
  const actionDef = getAvailableActions(visita.estado_visita, cargo, { esAsignado }).find(
    (t) => t.action === action
  );
  if (!actionDef) {
    // El rol podría hacerlo en este estado, pero el técnico no es el asignado.
    if (
      cargo === "tecnico" &&
      canTransition(visita.estado_visita, action, cargo, { esAsignado: true })
    ) {
      return { success: false, error: ERROR_NO_ASIGNADO };
    }
    return {
      success: false,
      error: `Acción "${action}" no permitida en estado "${visita.estado_visita}" para rol "${cargo}"`,
    };
  }

  const motivo = extra?.observaciones_revision?.trim();
  if (actionDef.requiereRazon && !motivo) {
    return { success: false, error: ERROR_MOTIVO_REQUERIDO };
  }

  // Ejecutar gate si aplica
  if (actionDef.hasGate) {
    const gateResult = await checkGate(visitaId, action);
    if (!gateResult.canProceed) {
      return { success: false, error: "No se cumplen los requisitos", gateResult };
    }
  }

  // Actualizar estado de la visita
  const nowIso = new Date().toISOString();
  // Solo los campos que cambia la transición (#275 PR 5): el push sube esos
  // campos y no pisa lo que otro dispositivo ya subió en la misma visita.
  const updateData: Record<string, unknown> = {
    estado_visita: actionDef.target,
  };

  // Si es devolución (interna o por cliente), guardar observaciones
  if (ACCIONES_CON_OBSERVACIONES.includes(action) && motivo) {
    updateData.observaciones_revision = extra?.observaciones_revision;
    updateData.devuelto_en = nowIso;
  }

  const newPipelineEstado = SOLICITUD_SYNC[actionDef.target];

  // #9 interino: las tres escrituras de estado (visita + solicitud + informe
  // a "correccion_cliente") van en UNA transacción, para que no queden
  // divergentes si algo falla a mitad. La creación del informe y la
  // publicación del PDF quedan afuera (son async/red) — ver más abajo.
  let informeAfectadoId: string | undefined;
  await db.transaction("rw", [db.visitas, db.solicitudes, db.informes], async () => {
    await editarRegistrandoCampos(db.visitas, visitaId, updateData);

    const estadoCorreccion = ESTADO_INFORME_EN_CORRECCION[action];
    if (estadoCorreccion) {
      // Una visita tiene un solo informe (el versionado va en informe_versiones);
      // se ordena por número de versión por si acaso hubiera datos duplicados.
      const informes = await db.informes.where("visita_id").equals(visitaId).toArray();
      const informe = informes.sort((a, b) => (b.version_actual ?? 0) - (a.version_actual ?? 0))[0];
      if (informe?.id) {
        await db.informes.update(informe.id, { estado: estadoCorreccion });
        informeAfectadoId = informe.id;
      }
    }

    if (newPipelineEstado && visita.solicitud_id) {
      await db.solicitudes.update(visita.solicitud_id, {
        pipeline_estado: newPipelineEstado as Solicitud["pipeline_estado"],
        sync_status: "pending",
        last_modified: nowIso,
      });
    }
  });

  // Al aprobar: crear/versionar el informe y publicar el PDF oficial (QR+hash).
  // Centralizado aquí (no en el handler de un botón específico) para que ocurra
  // sin importar qué pantalla dispare la transición "aprobar".
  if (action === "aprobar" && extra?.usuarioId) {
    const { crearInformeDesdeVisita } = await import("./informe-service");
    const informe = await crearInformeDesdeVisita(
      visitaId,
      extra.usuarioId,
      visita.tecnico_id ?? extra.usuarioId
    );
    if (informe.id) {
      informeAfectadoId = informe.id;
      const { publicarVersionOficial } = await import("./publicar-informe");
      publicarVersionOficial(informe.id, visitaId, extra.usuarioId).then((r) => {
        if (!r.success) {
          // #9: la transición ya ocurrió pero el PDF oficial NO se publicó.
          // Queda pendiente de reintento (botón "Publicar versión oficial"
          // en informes/[id]). Se registra como error, no como console.
          logger.error(
            "workflow:aprobar",
            `Visita ${visitaId} aprobada pero la versión oficial del informe ${informe.id} NO se publicó: ${r.error}`
          );
        }
      });
    }
  }

  // Push inmediato (import dinámico para no cargar el cliente Supabase en tests)
  const { pushSingle } = await import("@/lib/supabase/sync-engine");
  pushSingle("visitas", visitaId);
  if (newPipelineEstado && visita.solicitud_id) {
    pushSingle("solicitudes", visita.solicitud_id);
  }
  if (informeAfectadoId) {
    pushSingle("informes", informeAfectadoId);
  }

  return { success: true, newState: actionDef.target };
}

// ─── Helpers internos ───

function getBlockingMessage(moduleId: string): string {
  const messages: Record<string, string> = {
    condiciones: "Complete las condiciones ambientales (temperatura y presión)",
    levantamiento: "Agregue al menos una medición radiométrica",
    pruebas: "Complete todas las pruebas de control de calidad",
  };
  return messages[moduleId] ?? `Módulo "${moduleId}" incompleto`;
}

// ─── Reconciliación (#9 interino) ───

export interface VisitConsistencyIssue {
  visitaId: string;
  problema: string;
}

/**
 * Detecta divergencias entre el estado de la visita, el `pipeline_estado`
 * de su solicitud, y el estado del informe. `executeTransition` hace las
 * escrituras de estado en una transacción, pero la creación/publicación del
 * informe queda afuera (async/red) y puede fallar dejando estados
 * inconsistentes. Esta función los encuentra para que la consola de sync /
 * revisión pueda listarlos.
 */
export async function checkVisitConsistency(visitaId: string): Promise<VisitConsistencyIssue[]> {
  const issues: VisitConsistencyIssue[] = [];
  const visita = await db.visitas.get(visitaId);
  if (!visita) return [{ visitaId, problema: "Visita no encontrada" }];

  const esperadoPipeline = SOLICITUD_SYNC[visita.estado_visita];
  if (esperadoPipeline && visita.solicitud_id) {
    const solicitud = await db.solicitudes.get(visita.solicitud_id);
    if (solicitud && solicitud.pipeline_estado !== esperadoPipeline) {
      issues.push({
        visitaId,
        problema: `visita "${visita.estado_visita}" pero solicitud "${solicitud.pipeline_estado}" (se esperaba "${esperadoPipeline}")`,
      });
    }
  }

  if (visita.estado_visita === "aprobada" || visita.estado_visita === "enviada") {
    const informe = (await db.informes.where("visita_id").equals(visitaId).toArray()).sort(
      (a, b) => (b.version_actual ?? 0) - (a.version_actual ?? 0)
    )[0];
    if (!informe) {
      issues.push({ visitaId, problema: `visita "${visita.estado_visita}" pero sin informe` });
    } else {
      const version = await db.informe_versiones
        .where("informe_id")
        .equals(informe.id!)
        .and((v) => v.numero_version === informe.version_actual)
        .first();
      if (!version?.pdf_url) {
        issues.push({
          visitaId,
          problema: `informe ${informe.numero_informe} v${informe.version_actual} sin PDF oficial publicado`,
        });
      }
    }
  }

  return issues;
}
