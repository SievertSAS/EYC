"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { useDb } from "@/components/db-provider";
import { useRole } from "@/components/role-provider";
import { updateAndSync } from "@/lib/supabase/sync-engine";
import { sembrarPorDefecto } from "@/lib/supabase/siembra";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft,
  Check,
  FileText,
  Download,
  Eye,
  Loader2,
  AlertCircle,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronUp,
  ToggleLeft,
  ToggleRight,
  RotateCcw,
  Wrench,
  Zap,
  Gauge,
  SlidersHorizontal,
  MonitorCheck,
  Target,
  Calculator,
} from "lucide-react";
import { irAModulo } from "@/lib/modulo-nav";
import { PdfOficialVisita } from "@/components/pdf-oficial";
import { visitaCerrada } from "@/lib/workflow/permiso-captura";
import { logger } from "@/lib/logger";
import { getCamposFaltantesInfo, type CampoFaltante } from "@/lib/workflow/module-completeness";
import { CATALOGO_SECCIONES } from "@/lib/equipos/convencional/informe-secciones";
import {
  obtenerPlantillaVigente,
  resolverPlantilla,
  seccionConPlantilla,
} from "@/lib/plantillas/resolver";
import type { ConvInformeSeccion } from "@/lib/equipos/convencional/db/types";
import {
  cargarTablasConv,
  conceptoEfectivoSeccion,
  esConceptoReferencia,
  reglaNoAplicaAutomatica,
  incluidaPorDefecto,
  tieneCriterio,
  type Concepto,
  type ReglaNoAplicaAutomatica,
} from "@/lib/equipos/convencional/evaluacion";
import { resolverConceptoReferencia28 } from "@/lib/workflow/concepto-referencia-28";
import { textosNoEjecutada } from "@/lib/equipos/no-ejecutada";
import {
  MotivoNoEjecutadaCampo,
  type CambioMotivoNoEjecutada,
} from "./compartido/motivo-no-ejecutada";

// ─── Constants ───

const GRUPO_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  A: Gauge,
  B: Zap,
  C: SlidersHorizontal,
  D: MonitorCheck,
  E: Target,
};

/**
 * Concepto que muestra el editor: el `Concepto` de evaluación más "Referencia"
 * (2.8 aplicada, ver `esConceptoReferencia`). "Referencia" es solo de
 * presentación: nunca se guarda en `conv_informe_secciones.concepto`.
 */
type ConceptoType = Concepto | "Referencia";

// ─── UI Components ───

/**
 * Campo de texto con predeterminado editable: llega precargado, guarda al
 * salir del campo y "Restaurar predeterminado" descarta lo guardado. Lo usan
 * el Análisis y el motivo de "no aplica" de `SeccionCard`.
 *
 * Un texto igual al predeterminado (o vacío) no se guarda: `onGuardar` recibe
 * `undefined` y el informe sigue usando el predeterminado vigente, en vez de
 * quedar congelado en una copia.
 */
/** Textos del código mientras carga la plantilla vigente (evita parpadeo vacío). */
const PLANTILLA_V0_CONVENCIONAL = resolverPlantilla("CONVENCIONAL");

function CampoTextoPredeterminado({
  seccionId,
  etiqueta,
  placeholder,
  guardado,
  predeterminado,
  altoClassName,
  onGuardar,
}: {
  seccionId?: string;
  etiqueta: string;
  placeholder: string;
  /** Texto propio ya guardado; `undefined` = se muestra el predeterminado. */
  guardado?: string;
  predeterminado?: string | null;
  /** Clase de alto del textarea (p. ej. `h-40`). */
  altoClassName: string;
  /** `undefined` = sin texto propio: el informe usa el predeterminado. */
  onGuardar: (v: string | undefined) => void;
}) {
  const campoRef = useRef<HTMLTextAreaElement>(null);
  const [saved, setSaved] = useState(false);

  const guardar = (v: string | undefined) => {
    onGuardar(v);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const handleBlur = (campo: HTMLTextAreaElement) => {
    const texto = campo.value.trim();
    const esPredeterminado = texto === "" || texto === (predeterminado ?? "").trim();
    if (texto === "" && predeterminado != null) campo.value = predeterminado;
    const nuevo = esPredeterminado ? undefined : campo.value;
    if (nuevo === guardado) return;
    guardar(nuevo);
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
          {etiqueta}
          {saved && <Check className="w-3 h-3 text-emerald-500" />}
        </label>
        <button
          type="button"
          onClick={() => {
            if (campoRef.current) campoRef.current.value = predeterminado ?? "";
            guardar(undefined);
          }}
          className="inline-flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-primary transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          Restaurar predeterminado
        </button>
      </div>
      <textarea
        ref={campoRef}
        // Sin texto guardado, se remonta cuando cambia el predeterminado
        // (p. ej. al corregir una medición) para mostrar el texto nuevo.
        key={guardado != null ? `${seccionId}-guardado` : `${seccionId}-${predeterminado ?? ""}`}
        className={`w-full rounded-lg border border-slate-200 p-2.5 text-xs font-medium resize-none ${altoClassName} focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary`}
        defaultValue={guardado ?? predeterminado ?? ""}
        placeholder={placeholder}
        onBlur={(e) => handleBlur(e.target)}
      />
    </div>
  );
}

export function SeccionCard({
  seccion,
  catalogo,
  conceptoEfectivo,
  noAplicaAutomatico,
  analisisDefault,
  expanded,
  onToggleExpand,
  onToggleIncluida,
  onToggleNoEjecutada,
  onUpdateAcciones,
  onUpdateObservaciones,
  onUpdateMetodologiaNoAplica,
  onUpdateMotivoNoEjecutada,
}: {
  seccion: ConvInformeSeccion;
  catalogo: (typeof CATALOGO_SECCIONES)[0];
  /** Concepto calculado automáticamente desde los datos capturados. */
  conceptoEfectivo?: ConceptoType;
  /**
   * Regla automática que excluye la prueba (p. ej. 2.14 y 2.15 en equipos DR).
   * Con ella la tarjeta se comporta como apagada, sin importar `incluida`.
   */
  noAplicaAutomatico?: ReglaNoAplicaAutomatica;
  /**
   * Texto predeterminado del Análisis: el automático de la prueba (o el del
   * catálogo en la 2.2). `null`/`undefined` = la prueba aún no tiene Análisis.
   */
  analisisDefault?: string | null;
  expanded: boolean;
  onToggleExpand: () => void;
  onToggleIncluida: () => void;
  /** #120 — override manual: aplica pero no se pudo ejecutar (motivo en #267). */
  onToggleNoEjecutada: () => void;
  onUpdateAcciones: (v: string) => void;
  /** `undefined` = sin texto propio: el informe usa el Análisis predeterminado. */
  onUpdateObservaciones: (v: string | undefined) => void;
  /** `undefined` = sin motivo propio: el informe usa el predeterminado del catálogo. */
  onUpdateMetodologiaNoAplica: (v: string | undefined) => void;
  /** #267 — motivo de la prueba no ejecutada (solo los campos del motivo). */
  onUpdateMotivoNoEjecutada?: (cambio: CambioMotivoNoEjecutada) => void;
}) {
  const Icon = GRUPO_ICONS[catalogo.grupo] ?? FileText;
  const accionesRef = useRef<HTMLTextAreaElement>(null);
  const sinCriterio = !tieneCriterio(catalogo.codigo);
  const noEjecutada = seccion.concepto === "No_favorable_no_ejecutada";
  // "Aplica" efectivo: el switch guardado y, además, que ninguna regla
  // automática excluya la prueba (misma regla que `seccionAplica` en el PDF).
  const aplica = seccion.incluida && !noAplicaAutomatico;
  const [savedAcciones, setSavedAcciones] = useState(false);

  const handleUpdateAcciones = (v: string) => {
    onUpdateAcciones(v);
    setSavedAcciones(true);
    setTimeout(() => setSavedAcciones(false), 1500);
  };

  // Análisis: a diferencia de las acciones correctivas, un texto igual al
  // predeterminado (o vacío) no se guarda. Así el Análisis se sigue
  // recalculando si luego cambian las mediciones, en vez de quedar congelado.
  const analisisGuardado = seccion.observaciones?.trim() ? seccion.observaciones : undefined;
  const tieneAnalisis = analisisDefault != null || analisisGuardado != null;

  // Motivo de "no aplica": mismo criterio, con el predeterminado de la regla
  // automática o, si no hay regla, el del catálogo.
  const motivoNoAplicaGuardado = seccion.metodologia_no_aplica?.trim()
    ? seccion.metodologia_no_aplica
    : undefined;

  // Acciones correctivas con predeterminado editable — solo 2.1, 2.2 y 2.13
  // (las demás pruebas usan el textarea libre, solo visible en No conforme).
  const tieneAccionesPredeterminadas = Boolean(
    catalogo.accionesConforme || catalogo.accionesNoConforme
  );
  const accionDefault =
    conceptoEfectivo === "Conforme"
      ? catalogo.accionesConforme
      : conceptoEfectivo === "No_conforme"
        ? catalogo.accionesNoConforme
        : undefined;
  const requiereAccionLibre =
    conceptoEfectivo === "No_conforme" || conceptoEfectivo === "No_favorable_no_ejecutada";

  return (
    <div
      className={`rounded-lg border bg-white transition-all duration-200 ${
        aplica ? "border-slate-200" : "border-dashed border-slate-300 bg-slate-50/50"
      }`}
    >
      {/* Header row */}
      <div className="flex items-center gap-2 p-3">
        {/* Toggle */}
        <button
          type="button"
          role="switch"
          aria-checked={aplica}
          aria-label={`La prueba ${catalogo.codigo} aplica`}
          disabled={Boolean(noAplicaAutomatico)}
          title={noAplicaAutomatico?.nota}
          onClick={onToggleIncluida}
          className="flex-shrink-0 disabled:cursor-not-allowed"
        >
          {aplica ? (
            <ToggleRight className="w-6 h-6 text-primary" />
          ) : (
            <ToggleLeft className="w-6 h-6 text-slate-300" />
          )}
        </button>

        {/* #120 — "No se pudo ejecutar" (falla de un componente, distinto de
            "No aplica": la prueba sí aplica, pero no se realizó). */}
        <button
          type="button"
          onClick={onToggleNoEjecutada}
          title="Marcar: la prueba aplica pero no se pudo ejecutar (luego elija el motivo)"
          className={`flex-shrink-0 p-1 rounded-lg transition-colors ${
            noEjecutada ? "bg-amber-100" : "hover:bg-slate-100"
          }`}
        >
          <Wrench className={`w-3.5 h-3.5 ${noEjecutada ? "text-amber-600" : "text-slate-300"}`} />
        </button>

        {/* Icon */}
        <div
          className={`p-1.5 rounded-lg flex-shrink-0 ${aplica ? "bg-primary/10" : "bg-slate-100"}`}
        >
          <Icon className={`w-3.5 h-3.5 ${aplica ? "text-primary" : "text-slate-400"}`} />
        </div>

        {/* Title */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className={`text-xs font-medium ${aplica ? "text-primary" : "text-slate-400"}`}>
              {catalogo.codigo}
            </span>
            <span className="text-xs font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
              Grupo {catalogo.grupo}
            </span>
          </div>
          <p
            className={`text-xs font-bold truncate ${aplica ? "text-slate-800" : "text-slate-400"}`}
          >
            {catalogo.nombre}
          </p>
        </div>

        {/* Concepto badge — incluye el estado del switch (apagado = No aplica) */}
        <ConceptoBadgeSmall concepto={conceptoEfectivo} />

        {/* Expand */}
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          aria-label={`Ver detalle de la prueba ${catalogo.codigo}`}
          className="p-1 flex-shrink-0"
        >
          {expanded ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>
      </div>

      {/* Regla automática de "no aplica": explica por qué el switch está
          apagado y no se puede encender desde aquí. */}
      {noAplicaAutomatico && (
        <p className="px-3 pb-2 ml-8 text-xs font-medium text-slate-400 leading-relaxed">
          {noAplicaAutomatico.nota}
        </p>
      )}

      {/* Expanded content */}
      {expanded && aplica && (
        <div className="px-3 pb-3 space-y-3 border-t border-slate-100 pt-3 ml-8">
          {/* Concepto — siempre automático desde los datos capturados */}
          <div className="rounded-lg bg-slate-50 border border-slate-100 p-2.5">
            <p className="text-xs text-slate-500 font-medium leading-relaxed">
              {sinCriterio
                ? "Esta prueba es de carácter descriptivo/referencial y no define un criterio de aceptación: su concepto es Referencia y no afecta el concepto general del equipo."
                : "El concepto (Conforme / No conforme) se calcula automáticamente a partir de los datos capturados de la prueba. Usa el interruptor para marcar la prueba como no aplicable, o el ícono de llave si la prueba aplica pero no se pudo ejecutar (falla, equipo no disponible, falta de accesorios u otro motivo)."}
            </p>
          </div>

          {/* Cómo se evalúa — qué datos toma, qué cálculo hace, qué regla decide.
              Solo informativo: no afecta el veredicto. */}
          {!sinCriterio && catalogo.comoSeEvalua && (
            <div className="rounded-lg border border-primary/15 bg-primary/[0.03] p-2.5 space-y-2">
              <p className="text-xs font-medium text-primary flex items-center gap-1.5">
                <Calculator className="w-3 h-3" />
                Cómo se evalúa
              </p>
              <div className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
                <p>
                  <span className="font-medium text-slate-700">Datos que toma: </span>
                  {catalogo.comoSeEvalua.datos}
                </p>
                <p>
                  <span className="font-medium text-slate-700">Cálculo: </span>
                  {catalogo.comoSeEvalua.calculo}
                </p>
                <p>
                  <span className="font-medium text-slate-700">Criterio de aceptación: </span>
                  {catalogo.comoSeEvalua.criterio}
                </p>
              </div>
            </div>
          )}

          {/* #267 — motivo de la no ejecutada: decide la leyenda del Concepto y
              la acción predeterminada (vacía = se usa la del motivo). */}
          {noEjecutada && onUpdateMotivoNoEjecutada && (
            <MotivoNoEjecutadaCampo
              codigo={catalogo.codigo}
              seccion={seccion}
              onGuardar={onUpdateMotivoNoEjecutada}
            />
          )}

          {/* Acciones correctivas — 2.1/2.2/2.13 traen predeterminado editable
              según el concepto (Conforme/No conforme); el resto usa texto
              libre, solo visible cuando el concepto es No conforme. */}
          {tieneAccionesPredeterminadas && accionDefault != null ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                  Acciones correctivas
                  {savedAcciones && <Check className="w-3 h-3 text-emerald-500" />}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (accionesRef.current) accionesRef.current.value = accionDefault;
                    handleUpdateAcciones(accionDefault);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-primary transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restaurar predeterminado
                </button>
              </div>
              <textarea
                ref={accionesRef}
                key={`${seccion.id}-${conceptoEfectivo}`}
                className="w-full rounded-lg border border-slate-200 p-2.5 text-xs font-medium resize-none h-20 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                defaultValue={seccion.acciones_correctivas ?? accionDefault}
                placeholder="Describa las acciones correctivas requeridas..."
                onBlur={(e) => handleUpdateAcciones(e.target.value)}
              />
            </div>
          ) : (
            requiereAccionLibre && (
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                  Acciones correctivas
                  {savedAcciones && <Check className="w-3 h-3 text-emerald-500" />}
                </label>
                <textarea
                  className="w-full rounded-lg border border-slate-200 p-2.5 text-xs font-medium resize-none h-20 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  defaultValue={seccion.acciones_correctivas ?? ""}
                  placeholder={
                    conceptoEfectivo === "No_favorable_no_ejecutada"
                      ? textosNoEjecutada(seccion).accion
                      : "Describa las acciones correctivas requeridas..."
                  }
                  onBlur={(e) => handleUpdateAcciones(e.target.value)}
                />
              </div>
            )
          )}

          {/* Análisis — todas las pruebas. Trae precargado el texto
              predeterminado y, si el físico lo cambia, se guarda en
              `observaciones` y reemplaza al automático en el informe (las
              tablas del Análisis no se editan). */}
          {tieneAnalisis && (
            <CampoTextoPredeterminado
              seccionId={seccion.id}
              etiqueta="Análisis"
              placeholder="Análisis de los resultados de la prueba..."
              guardado={analisisGuardado}
              predeterminado={analisisDefault}
              altoClassName="h-40"
              onGuardar={onUpdateObservaciones}
            />
          )}

          {/* Preview de textos TECDOC (colapsado) */}
          <details className="group">
            <summary className="text-xs font-bold text-slate-400 cursor-pointer hover:text-primary">
              Ver textos del informe (objetivo, metodologia, criterio)
            </summary>
            <div className="mt-2 space-y-2 text-xs text-slate-500 leading-relaxed">
              <div>
                <span className="font-medium text-slate-600">Objetivo: </span>
                {catalogo.objetivo}
              </div>
              <div>
                <span className="font-medium text-slate-600">Instrumentacion: </span>
                {catalogo.instrumentacion}
              </div>
              <div>
                <span className="font-medium text-slate-600">Metodologia: </span>
                {catalogo.metodologia}
              </div>
              <div>
                <span className="font-medium text-slate-600">Criterio: </span>
                {catalogo.criterio}
              </div>
            </div>
          </details>
        </div>
      )}

      {/* Prueba apagada o excluida por una regla automática (No aplica) —
          único campo: el motivo que el informe imprime en la Metodología en
          lugar del texto del catálogo. Se guarda en `metodologia_no_aplica`;
          el resto de subsecciones sale como "No aplica." */}
      {expanded && !aplica && (
        <div className="px-3 pb-3 border-t border-slate-100 pt-3 ml-8">
          <CampoTextoPredeterminado
            seccionId={seccion.id}
            etiqueta="Metodología (motivo de no aplica)"
            placeholder="Motivo por el que la prueba no aplica..."
            guardado={motivoNoAplicaGuardado}
            predeterminado={noAplicaAutomatico?.motivo ?? catalogo.metodologiaNoAplica}
            altoClassName="h-20"
            onGuardar={onUpdateMetodologiaNoAplica}
          />
        </div>
      )}
    </div>
  );
}

function ConceptoBadgeSmall({ concepto }: { concepto?: ConceptoType }) {
  if (!concepto) return null;
  if (concepto === "Conforme")
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-md flex-shrink-0">
        <CheckCircle2 className="w-3 h-3" /> OK
      </span>
    );
  if (concepto === "No_conforme")
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 bg-red-50 px-1.5 py-0.5 rounded-md flex-shrink-0">
        <XCircle className="w-3 h-3" /> NC
      </span>
    );
  if (concepto === "No_favorable_no_ejecutada")
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-md flex-shrink-0">
        <Wrench className="w-3 h-3" /> N/E
      </span>
    );
  if (concepto === "Referencia")
    return (
      <span
        data-testid="badge-concepto-referencia"
        className="text-xs font-medium text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded-md flex-shrink-0"
      >
        Referencia
      </span>
    );
  return (
    <span className="text-xs font-medium text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-md flex-shrink-0">
      N/A
    </span>
  );
}

/** #65 — panel "Datos faltantes": qué falta y de qué sección de Info viene. */
function DatosFaltantesPanel({
  faltantes,
  visitaId,
  open,
  onToggle,
}: {
  faltantes: CampoFaltante[];
  visitaId: string;
  open: boolean;
  onToggle: () => void;
}) {
  if (faltantes.length === 0) {
    return (
      <div className="flex items-center gap-2 py-3 px-4 bg-emerald-50 rounded-lg border border-emerald-200">
        <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
        <span className="text-sm font-bold text-emerald-700">
          Información General completa — todos los datos del informe están cargados.
        </span>
      </div>
    );
  }

  const porSeccion = new Map<string, CampoFaltante[]>();
  for (const f of faltantes) {
    const arr = porSeccion.get(f.seccion) ?? [];
    arr.push(f);
    porSeccion.set(f.seccion, arr);
  }

  return (
    <div className="bg-amber-50 rounded-lg border border-amber-200 overflow-hidden">
      <div className="flex items-center gap-2 p-4">
        <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
        <button
          type="button"
          onClick={onToggle}
          className="flex-1 flex items-center gap-2 text-left"
          aria-expanded={open}
        >
          <span className="text-sm font-bold text-amber-800">
            {faltantes.length} dato{faltantes.length !== 1 ? "s" : ""} sin completar en Información
            General
          </span>
          {open ? (
            <ChevronUp className="w-4 h-4 text-amber-600" />
          ) : (
            <ChevronDown className="w-4 h-4 text-amber-600" />
          )}
        </button>
        <Button
          size="sm"
          variant="outline"
          className="rounded-lg text-xs font-bold h-8 border-amber-300 text-amber-800 hover:bg-amber-100"
          onClick={() => irAModulo(visitaId, "info")}
        >
          Ir a completar
        </Button>
      </div>

      {open && (
        <div className="px-4 pb-4 space-y-3">
          {[...porSeccion.entries()].map(([seccion, campos]) => (
            <div key={seccion}>
              <p className="text-xs font-medium text-amber-700">{seccion}</p>
              <ul className="mt-1 space-y-0.5">
                {campos.map((c) => (
                  <li
                    key={c.campo}
                    className="text-xs font-medium text-amber-900/80 flex items-center gap-1.5"
                  >
                    <span className="w-1 h-1 rounded-full bg-amber-400 flex-shrink-0" />
                    {c.label}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ───

export function PreInformeModulo({ visitaId: id }: { visitaId: string }) {
  const visitaId = id;
  const { isReady } = useDb();
  const { role } = useRole();
  const [generating, setGenerating] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedCodigo, setExpandedCodigo] = useState<string | null>(null);
  const [faltantesOpen, setFaltantesOpen] = useState(false);

  // ─── Live data ───
  const data = useLiveQuery(async () => {
    if (!isReady || !visitaId) return null;
    const visita = await db.visitas.get(visitaId);
    if (!visita) return null;

    const secciones = await db.conv_informe_secciones
      .where("visita_id")
      .equals(visitaId)
      .sortBy("orden");

    // Todas las tablas conv_* — el concepto de cada prueba se deriva de aquí
    const datos = await cargarTablasConv(visitaId);

    // #65 — campos de Información General sin llenar, con su origen
    const camposFaltantes = await getCamposFaltantesInfo(visita);

    return { visita, secciones, datos, camposFaltantes };
  }, [isReady, visitaId]);

  const datos = data?.datos;

  // Concepto efectivo de una prueba: No aplica si está excluida, o el veredicto
  // automático del evaluador (undefined = pendiente / sin datos).
  // La 2.8 aplicada muestra "Referencia" (no tiene criterio de aceptación).
  const conceptoDe = useCallback(
    (seccion: ConvInformeSeccion): ConceptoType | undefined =>
      esConceptoReferencia(seccion, datos) ? "Referencia" : conceptoEfectivoSeccion(seccion, datos),
    [datos]
  );

  // ─── Análisis predeterminado de la prueba expandida ───
  // Se calcula solo al expandir la tarjeta (import dinámico: arrastra jsPDF) y
  // se recalcula cuando cambia `data`, igual que el concepto. La 2.2 no pasa
  // por acá: su predeterminado es el texto fijo del catálogo.
  const [analisisAuto, setAnalisisAuto] = useState<{
    codigo: string;
    texto: string | null;
  } | null>(null);
  useEffect(() => {
    if (!data || !expandedCodigo || expandedCodigo === "2.2") return;
    const codigo = expandedCodigo;
    let cancelado = false;
    (async () => {
      try {
        const { analisisPredeterminadoDeVisita } = await import("@/lib/pdf/secciones-convencional");
        const texto = await analisisPredeterminadoDeVisita(visitaId, codigo);
        if (!cancelado) setAnalisisAuto({ codigo, texto });
      } catch (err) {
        logger.error("pre-informe:analisis", `No se pudo calcular el Análisis de ${codigo}`, err);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [data, expandedCodigo, visitaId]);

  const analisisDefaultDe = (cat: (typeof CATALOGO_SECCIONES)[0]): string | null | undefined =>
    cat.codigo === "2.2"
      ? cat.analisis
      : analisisAuto?.codigo === cat.codigo
        ? analisisAuto.texto
        : undefined;

  // ─── Initialize secciones from catalog ───
  // Guard síncrono: `data` se recalcula cada vez que CUALQUIERA de las tablas
  // que lee `cargarTablasConv` cambia (incluida `equipos`, consultada ahí
  // desde #116) — eso puede reinvocar este efecto antes de que el `bulkAdd`
  // previo se refleje en `data.secciones`, duplicando las 21 filas del
  // catálogo. Mismo patrón de fix que `setupInsertadoRef` en grupo-a-modulo.
  const seccionesInicializadasRef = useRef<string | null>(null);
  useEffect(() => {
    if (!data || data.secciones.length > 0) return;
    // #214: con la visita aprobada o enviada el servidor rechaza escribir sus
    // datos; sembrar dejaría filas "fallidas" en el dispositivo.
    if (visitaCerrada(data.visita.estado_visita)) return;
    if (seccionesInicializadasRef.current === visitaId) return;
    seccionesInicializadasRef.current = visitaId;
    const now = new Date().toISOString();
    const rows = CATALOGO_SECCIONES.map((cat) => ({
      visita_id: visitaId,
      prueba_codigo: cat.codigo,
      orden: cat.orden,
      // #187: el portátil arranca con el CAE en "No aplica" (re-activable).
      incluida: incluidaPorDefecto(cat.codigo, data.datos),
      creado_en: now,
    }));
    // Una por una con id fijo por [visita_id+prueba_codigo] (único en Dexie
    // desde v20): si el sync ya trajo la prueba se ignora, no se duplica.
    // `sembrarPorDefecto` las deja en "pending" (si no, nunca salen del
    // dispositivo) y marcadas como semilla hasta que alguien las edite.
    void sembrarPorDefecto("conv_informe_secciones", rows, { etiqueta: "pre-informe:sembrar" });
  }, [data, visitaId]);

  // ─── Sorted secciones ───
  const secciones = useMemo(() => {
    const arr = [...(data?.secciones ?? [])];
    arr.sort((a, b) => a.orden - b.orden);
    return arr;
  }, [data?.secciones]);

  // ─── Catalog map ───
  // #196: textos predeterminados = plantilla publicada vigente del tipo
  // (este módulo es del paquete CONVENCIONAL) sobre el catálogo en código.
  // Lo que el ingeniero guarda en la sección sigue teniendo prioridad.
  // #187: el portátil usa la variante portátil de la plantilla.
  const tipoInstalacion = datos?.tipo_instalacion ?? "fijo";
  const plantilla = useLiveQuery(
    () => obtenerPlantillaVigente("CONVENCIONAL", tipoInstalacion),
    [tipoInstalacion],
    PLANTILLA_V0_CONVENCIONAL
  );
  const catalogoMap = useMemo(() => {
    const m = new Map<string, (typeof CATALOGO_SECCIONES)[0]>();
    for (const c of CATALOGO_SECCIONES) m.set(c.codigo, seccionConPlantilla(c, plantilla));
    return m;
  }, [plantilla]);

  // ─── Update helpers ───
  async function updateSeccion(id: string, fields: Partial<ConvInformeSeccion>) {
    await updateAndSync("conv_informe_secciones", id, fields);
  }

  // ─── Toggle all ───
  async function toggleAll(incluida: boolean) {
    await Promise.all(
      secciones.map((s) =>
        s.id ? updateAndSync("conv_informe_secciones", s.id, { incluida }) : undefined
      )
    );
  }

  // ─── Stats ───
  const stats = useMemo(() => {
    // Todas las pruebas van al informe; el switch apagado = No aplica.
    // El concepto se deriva automáticamente de los datos capturados.
    const conformes = secciones.filter((s) => conceptoDe(s) === "Conforme").length;
    const noConformes = secciones.filter((s) => conceptoDe(s) === "No_conforme").length;
    const noAplica = secciones.filter((s) => conceptoDe(s) === "No_aplica").length;
    const noEjecutadas = secciones.filter(
      (s) => conceptoDe(s) === "No_favorable_no_ejecutada"
    ).length;
    const referencia = secciones.filter((s) => conceptoDe(s) === "Referencia").length;
    const sinConcepto = secciones.filter(
      (s) => s.incluida && conceptoDe(s) == null && tieneCriterio(s.prueba_codigo)
    ).length;
    return {
      total: secciones.length,
      conformes,
      noConformes,
      noAplica,
      noEjecutadas,
      referencia,
      sinConcepto,
    };
  }, [secciones, conceptoDe]);

  // ─── Generate PDF ───
  const handleGenerar = useCallback(async () => {
    try {
      setGenerating(true);
      setError(null);
      setPdfUrl(null);

      const { generarPreInforme } = await import("@/lib/pdf/generar-pre-informe");
      // Regenerar un informe emitido antes del corte conserva su 2.8 "NO APLICA".
      const conceptoReferencia28 = await resolverConceptoReferencia28(visitaId);
      const blob = await generarPreInforme(visitaId, {
        usuarioGeneradorId: role?.usuarioId,
        conceptoReferencia28,
      });
      if (!blob) {
        setError("No se pudo generar el pre-informe. Verifica los datos.");
        return;
      }
      const url = URL.createObjectURL(blob);
      setPdfUrl(url);
    } catch (err) {
      console.error("Error generando PDF:", err);
      setError(err instanceof Error ? err.message : "Error desconocido al generar el PDF");
    } finally {
      setGenerating(false);
    }
  }, [visitaId, role]);

  const handleDescargar = useCallback(() => {
    if (!pdfUrl) return;
    const a = document.createElement("a");
    a.href = pdfUrl;
    a.download = `pre-informe-visita-${id}-${new Date().toISOString().slice(0, 10)}.pdf`;
    a.click();
  }, [pdfUrl, id]);

  // ─── Loading / Error ───
  if (!isReady || data === undefined) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Loader2 className="w-10 h-10 text-primary animate-spin" />
        <p className="text-slate-500 font-bold">Cargando...</p>
      </div>
    );
  }

  if (data === null) {
    return (
      <div className="space-y-6">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- navegación dura intencional (ver src/lib/visita-nav.ts): permite offline vía Service Worker */}
        <a
          href="/dashboard/visitas"
          className="flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-primary"
        >
          <ArrowLeft className="w-4 h-4" /> Volver
        </a>
        <div className="flex flex-col items-center py-20 gap-4">
          <AlertCircle className="w-10 h-10 text-red-500" />
          <p className="text-slate-500 font-bold">Visita no encontrada</p>
        </div>
      </div>
    );
  }

  const readOnly = data.visita.estado_visita !== "en_progreso";
  const cerrada = visitaCerrada(data.visita.estado_visita);

  return (
    <div className="space-y-6 pb-10">
      <button
        type="button"
        onClick={() => irAModulo(id)}
        className="flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-primary"
      >
        <ArrowLeft className="w-4 h-4" /> Volver al workspace
      </button>

      {/* Header */}
      <div>
        <p className="text-xs font-medium text-primary">Pre-Informe</p>
        <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
          Editor del Informe
        </h2>
        <p className="text-slate-500 font-medium text-sm mt-1">
          Organiza las secciones, asigna conceptos y genera el PDF.
        </p>
      </div>

      {readOnly && (
        <div className="flex items-center gap-2 py-3 px-4 bg-amber-50 rounded-lg border border-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
          <span className="text-sm font-bold text-amber-700">
            {cerrada
              ? "Visita aprobada o enviada — solo lectura. Descarga el PDF oficial publicado."
              : "Informe en revisión — solo lectura. Aún puedes generar y descargar el PDF vigente."}
          </span>
        </div>
      )}

      {/* #65 — datos faltantes de Información General, con su origen */}
      <DatosFaltantesPanel
        faltantes={data.camposFaltantes}
        visitaId={id}
        open={faltantesOpen}
        onToggle={() => setFaltantesOpen((v) => !v)}
      />

      {/* Stats bar */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-wrap gap-3 items-center justify-between">
            <div className="flex gap-4">
              <div className="text-center">
                <p className="text-lg font-semibold text-primary">{stats.total}</p>
                <p className="text-xs font-medium text-slate-400">Pruebas</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-semibold text-emerald-600">{stats.conformes}</p>
                <p className="text-xs font-medium text-slate-400">Conformes</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-semibold text-red-600">{stats.noConformes}</p>
                <p className="text-xs font-medium text-slate-400">No conf.</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-semibold text-slate-400">{stats.noAplica}</p>
                <p className="text-xs font-medium text-slate-400">N/A</p>
              </div>
              {stats.referencia > 0 && (
                <div className="text-center" data-testid="stat-referencia">
                  <p className="text-lg font-semibold text-blue-600">{stats.referencia}</p>
                  <p className="text-xs font-medium text-slate-400">Referencia</p>
                </div>
              )}
              {stats.sinConcepto > 0 && (
                <div className="text-center">
                  <p className="text-lg font-semibold text-amber-500">{stats.sinConcepto}</p>
                  <p className="text-xs font-medium text-slate-400">Pendientes</p>
                </div>
              )}
              {stats.noEjecutadas > 0 && (
                <div className="text-center">
                  <p className="text-lg font-semibold text-amber-600">{stats.noEjecutadas}</p>
                  <p className="text-xs font-medium text-slate-400">No ejec.</p>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg text-xs font-bold h-8"
                onClick={() => toggleAll(true)}
                disabled={readOnly}
              >
                Incluir todas
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg text-xs font-bold h-8"
                onClick={() => toggleAll(false)}
                disabled={readOnly}
              >
                Excluir todas
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Botones de acción — #271: cerrada → solo el PDF oficial guardado */}
      {cerrada ? (
        <div className="flex flex-col sm:flex-row gap-3">
          <PdfOficialVisita visitaId={visitaId} />
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row gap-3">
          <Button
            onClick={handleGenerar}
            disabled={generating || stats.total === 0}
            className="rounded-lg font-medium bg-primary hover:bg-primary/90 text-white h-12 px-6 flex-1"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Generando PDF...
              </>
            ) : (
              <>
                <FileText className="w-4 h-4 mr-2" />
                Generar Pre-Informe
              </>
            )}
          </Button>

          {pdfUrl && (
            <Button
              onClick={handleDescargar}
              variant="outline"
              className="rounded-lg font-medium border-slate-200 hover:bg-primary/5 h-12 px-6"
            >
              <Download className="w-4 h-4 mr-2" />
              Descargar PDF
            </Button>
          )}
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="flex items-start gap-2 bg-red-50 rounded-lg p-4 border border-red-200">
          <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-700 font-medium">{error}</p>
        </div>
      )}

      {/* Preview del PDF */}
      {pdfUrl && (
        <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
          <CardContent className="p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="bg-emerald-100 p-2.5 rounded-lg">
                <Eye className="text-emerald-600 w-5 h-5" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 text-sm">Vista previa</h3>
                <p className="text-[11px] text-slate-400 font-medium">
                  Pre-informe generado exitosamente
                </p>
              </div>
            </div>

            <div className="rounded-lg overflow-hidden border border-slate-200">
              <iframe
                src={pdfUrl}
                className="w-full h-[600px] sm:h-[700px]"
                title="Pre-informe PDF"
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Secciones fijas — Portada, Información, Introducción */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-400 px-1">Secciones fijas</p>
        {[
          { label: "Portada", desc: "Identificacion del equipo e instalacion" },
          {
            label: "Informacion de la practica",
            desc: "Datos generales, generador, tubo, colimador",
          },
          { label: "Introduccion", desc: "Texto TECDOC normativo" },
        ].map((s) => (
          <div
            key={s.label}
            className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100"
          >
            <div className="bg-slate-200 p-1.5 rounded-lg">
              <FileText className="w-3.5 h-3.5 text-slate-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-slate-600">{s.label}</p>
              <p className="text-xs text-slate-400">{s.desc}</p>
            </div>
            <span className="text-xs font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
              Fija
            </span>
          </div>
        ))}
      </div>

      {/* Secciones de pruebas */}
      <div className={`space-y-2 ${readOnly ? "pointer-events-none opacity-60" : ""}`}>
        <p className="text-xs font-medium text-slate-400 px-1">Pruebas de control de calidad</p>

        {secciones.map((seccion) => {
          const cat = catalogoMap.get(seccion.prueba_codigo);
          if (!cat) return null;

          return (
            <SeccionCard
              key={seccion.id}
              seccion={seccion}
              catalogo={cat}
              conceptoEfectivo={conceptoDe(seccion)}
              noAplicaAutomatico={reglaNoAplicaAutomatica(seccion.prueba_codigo, datos)}
              analisisDefault={analisisDefaultDe(cat)}
              expanded={expandedCodigo === seccion.prueba_codigo}
              onToggleExpand={() =>
                setExpandedCodigo(
                  expandedCodigo === seccion.prueba_codigo ? null : seccion.prueba_codigo
                )
              }
              onToggleIncluida={() =>
                seccion.id && updateSeccion(seccion.id, { incluida: !seccion.incluida })
              }
              onToggleNoEjecutada={() =>
                seccion.id &&
                updateSeccion(seccion.id, {
                  // `null`, no `undefined`: un `undefined` no sobrevive el
                  // JSON.stringify del push a Supabase, así que el valor
                  // viejo nunca se limpia server-side y vuelve en el
                  // siguiente pull (bug reportado en QA).
                  concepto:
                    seccion.concepto === "No_favorable_no_ejecutada"
                      ? null
                      : "No_favorable_no_ejecutada",
                })
              }
              onUpdateAcciones={(v) =>
                seccion.id && updateSeccion(seccion.id, { acciones_correctivas: v || undefined })
              }
              onUpdateObservaciones={(v) =>
                // `null`, no `undefined`, para limpiar: mismo motivo que
                // `concepto` arriba (un `undefined` no llega al servidor y el
                // texto viejo volvería en el siguiente pull).
                seccion.id && updateSeccion(seccion.id, { observaciones: v ?? null })
              }
              onUpdateMetodologiaNoAplica={(v) =>
                // `null` para limpiar, igual que `observaciones`.
                seccion.id && updateSeccion(seccion.id, { metodologia_no_aplica: v ?? null })
              }
              onUpdateMotivoNoEjecutada={(cambio) =>
                seccion.id && updateSeccion(seccion.id, cambio)
              }
            />
          );
        })}
      </div>

      {/* Secciones finales fijas */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-400 px-1">Secciones finales</p>
        {[
          { label: "Resumen de resultados", desc: "Tabla resumen auto-generada" },
          { label: "Concepto general", desc: "Favorable / Condicionado / No favorable" },
          { label: "Acciones correctivas", desc: "Consolidado de acciones" },
          { label: "Observaciones generales", desc: "Notas del fisico" },
          { label: "Firmas", desc: "Director tecnico y responsable de visita" },
        ].map((s) => (
          <div
            key={s.label}
            className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100"
          >
            <div className="bg-slate-200 p-1.5 rounded-lg">
              <FileText className="w-3.5 h-3.5 text-slate-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-slate-600">{s.label}</p>
              <p className="text-xs text-slate-400">{s.desc}</p>
            </div>
            <span className="text-xs font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
              Fija
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
