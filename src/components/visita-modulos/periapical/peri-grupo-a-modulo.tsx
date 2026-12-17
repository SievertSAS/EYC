"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, AlertCircle, Check, Gauge, Loader2, Plus, Trash2, Zap } from "lucide-react";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { parseDecimal } from "@/lib/decimal";
import { randomUUID } from "@/lib/uuid";
import { useDb } from "@/components/db-provider";
import { deleteAndSync, pushSingle, updateAndSync } from "@/lib/supabase/sync-engine";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { irAModulo } from "@/lib/modulo-nav";
import { useRowSavedFlash } from "@/hooks/use-row-saved";
import { SetupField } from "@/components/visita-modulos/setup-field";
import { BotonRecalcular } from "@/components/visita-modulos/boton-recalcular";
import { Alert, CollapsibleSection, StepHeader, Tip } from "@/components/visita-modulos/compartido";
import {
  campoDeColumna,
  campoDesactualizado,
  leerTecnica,
  patchTecnica,
  recalcularCampo,
  registrarEdicion,
  type CampoTecnica,
} from "@/lib/tecnica-exposicion";
import { calcularWUsado, cargaTrabajoEstimada } from "@/lib/equipos/pruebas/levantamiento";
import { CONFIG_PERI } from "@/lib/equipos/periapical/config-pruebas";
import type { PeriMedicionRadiometrica } from "@/lib/equipos/periapical/db/types";
import { calcularCamposPunto, type CamposCalculadosPunto } from "./calculo-punto";
import { sembrarFilaUnica, useSembrarUnaVez } from "./sembrar";

// ============================================================
//  PeriGrupoAModulo — Grupo A de PERIAPICAL.
//  Esta entrega cubre solo la prueba 3.A.1 (levantamiento radiométrico).
//  La W, las semanas y los límites salen de `CONFIG_PERI.levantamiento`
//  (W 4, 50 semanas, 5 / 0.5 mSv/año); el `w_estandar` guardado en el setup
//  no se lee nunca.
// ============================================================

/** Columnas de la técnica del levantamiento que cumplen mA × t = mAs */
const CAMPOS_TECNICA_SETUP = {
  ma: "tecnica_ma",
  t: "tecnica_tiempo_s",
  mas: "tecnica_mas",
} as const;

const DEBOUNCE_SETUP_MS = 600;
const FACTORES_T = [1, 0.5, 0.2, 0.05, 0.025];
const FACTORES_U = [0.3, 0.7, 1];

function num(v: string | number | undefined | null): number {
  if (v == null || v === "") return 0;
  return (typeof v === "number" ? v : parseDecimal(v)) ?? 0;
}

/** Campos calculados que difieren de lo persistido en la fila. */
function difiere(p: PeriMedicionRadiometrica, calc: CamposCalculadosPunto): boolean {
  return (Object.keys(calc) as (keyof CamposCalculadosPunto)[]).some((k) => p[k] !== calc[k]);
}

function falloEscritura(operacion: string) {
  return (e: unknown) => logger.error("peri:levantamiento", `No se pudo ${operacion}`, e);
}

export function PeriGrupoAModulo({ visitaId }: { visitaId: string }) {
  const { isReady } = useDb();
  const { isSaved, flash } = useRowSavedFlash();

  // ─── Live data ───
  const data = useLiveQuery(async () => {
    if (!isReady || !visitaId) return null;
    const visita = await db.visitas.get(visitaId);
    if (!visita) return null;
    const [setup, mediciones] = await Promise.all([
      db.conv_levantamiento_setup.where("visita_id").equals(visitaId).first(),
      db.conv_mediciones
        .where("visita_id")
        .equals(visitaId)
        .filter((r) => !r.deleted_at)
        .sortBy("punto_numero"),
    ]);
    return { visita, setup, mediciones };
  }, [isReady, visitaId]);

  // ─── Siembra del setup: id = visitaId, una sola vez por visita ───
  const sembrarSetup = useCallback(() => {
    const ahora = new Date().toISOString();
    void sembrarFilaUnica("conv_levantamiento_setup", {
      id: visitaId,
      visita_id: visitaId,
      w_estandar: CONFIG_PERI.levantamiento.wEstandar,
      semanas_laborales: CONFIG_PERI.levantamiento.semanasDefecto,
      creado_en: ahora,
      sync_status: "pending" as const,
      last_modified: ahora,
    });
  }, [visitaId]);
  useSembrarUnaVez(visitaId, !!data && !data.setup, sembrarSetup);

  // ─── Derived values ───
  const setup = data?.setup;
  const nrSemana = data?.visita?.radiografias_por_semana ?? 0;
  const masMaxClinico = data?.visita?.mas_maximo_usado ?? 0;
  const wEstimada = setup?.w_estimada ?? cargaTrabajoEstimada(nrSemana, masMaxClinico);
  const cargaTrabajoModo = setup?.carga_trabajo_modo;
  const wEstandar = CONFIG_PERI.levantamiento.wEstandar;
  const modoActivo = cargaTrabajoModo ?? (wEstimada >= wEstandar ? "estimada" : "tipica");
  const wUsado = calcularWUsado(wEstimada, wEstandar, cargaTrabajoModo);
  const corrientePrueba = num(setup?.tecnica_ma);
  const semanasLaborales =
    num(setup?.semanas_laborales) || CONFIG_PERI.levantamiento.semanasDefecto;

  // Campos de mA / t / mAs editados en esta sesión (más reciente primero)
  const [editadosTecnica, setEditadosTecnica] = useState<CampoTecnica[]>([]);
  const desactualizadoSetup = campoDesactualizado(
    leerTecnica(CAMPOS_TECNICA_SETUP, setup ?? {}),
    editadosTecnica
  );

  // ─── Save helpers ───
  const setupTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Acumula los campos pendientes: con un solo timer, editar varios campos
  // seguidos descartaría todos menos el último.
  const setupPending = useRef<Record<string, unknown>>({});

  function updateSetup(fields: Record<string, unknown>) {
    const setupId = setup?.id;
    if (!setupId) return;
    Object.assign(setupPending.current, fields);
    if (setupTimer.current) clearTimeout(setupTimer.current);
    setupTimer.current = setTimeout(() => {
      const payload = setupPending.current;
      setupPending.current = {};
      updateAndSync("conv_levantamiento_setup", setupId, payload).catch(
        falloEscritura("guardar el setup del levantamiento")
      );
    }, DEBOUNCE_SETUP_MS);
  }

  // Lock contra doble-disparo (doble click/tap): dos llamadas casi simultáneas
  // calcularían el mismo `punto_numero` y violarían el UNIQUE remoto
  // (visita_id, punto_numero).
  const addMedicionLock = useRef(false);
  async function addMedicion() {
    if (addMedicionLock.current) return;
    addMedicionLock.current = true;
    try {
      // Cuenta también los borrados: el UNIQUE remoto no distingue soft-delete.
      const todos = await db.conv_mediciones.where("visita_id").equals(visitaId).toArray();
      const siguiente = Math.max(0, ...todos.map((m) => m.punto_numero)) + 1;
      const ahora = new Date().toISOString();
      const id = randomUUID();
      await db.conv_mediciones.add({
        id,
        visita_id: visitaId,
        punto_numero: siguiente,
        ubicacion_descripcion: "",
        factor_ocupacion_t: 1,
        factor_uso_u: 1,
        creado_en: ahora,
        sync_status: "pending" as const,
        last_modified: ahora,
      });
      void pushSingle("conv_mediciones", id);
    } catch (e) {
      falloEscritura("agregar el punto de medición")(e);
    } finally {
      addMedicionLock.current = false;
    }
  }

  async function updateMedicion(id: string, fields: Partial<PeriMedicionRadiometrica>) {
    const actual = await db.conv_mediciones.get(id);
    if (!actual) return;
    const calc = calcularCamposPunto(
      { ...actual, ...fields },
      { w: wUsado, corrienteMa: corrientePrueba, semanas: semanasLaborales }
    );
    await updateAndSync("conv_mediciones", id, { ...fields, ...calc });
  }

  function guardarMedicion(id: string | undefined, fields: Partial<PeriMedicionRadiometrica>) {
    if (!id) return;
    updateMedicion(id, fields).catch(falloEscritura("guardar el punto de medición"));
    flash(id);
  }

  function removeMedicion(id: string) {
    deleteAndSync("conv_mediciones", id).catch(falloEscritura("eliminar el punto de medición"));
  }

  // Recalcula los puntos cuando cambia W, I o las semanas (o llega una fila
  // con valores viejos). Solo escribe si el resultado difiere de lo guardado.
  useEffect(() => {
    if (!setup) return;
    for (const m of data?.mediciones ?? []) {
      if (!m.id) continue;
      const calc = calcularCamposPunto(m, {
        w: wUsado,
        corrienteMa: corrientePrueba,
        semanas: semanasLaborales,
      });
      if (difiere(m, calc)) {
        updateAndSync("conv_mediciones", m.id, { ...calc }).catch(
          falloEscritura("recalcular el punto de medición")
        );
      }
    }
  }, [setup, data?.mediciones, wUsado, corrientePrueba, semanasLaborales]);

  // ─── Loading / Error ───
  if (!isReady || data === undefined) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Loader2 className="w-10 h-10 text-primary animate-spin" />
        <p className="text-slate-500 font-bold">Cargando módulo...</p>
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

  const claseSelect =
    "rounded-lg border border-slate-200 h-7 text-xs font-medium px-1 bg-white w-full";

  return (
    <div className="space-y-6 pb-10">
      <button
        type="button"
        onClick={() => irAModulo(visitaId)}
        className="flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-primary"
      >
        <ArrowLeft className="w-4 h-4" /> Volver al workspace
      </button>

      <div>
        <p className="text-xs font-medium text-primary">Grupo A — Prueba 3.A.1</p>
        <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
          Levantamiento Radiométrico
        </h2>
        <p className="text-slate-500 font-medium text-sm mt-1">
          Registra las mediciones de tasa de dosis alrededor de la sala.
        </p>
      </div>

      {/* Paso 1: Parámetros */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Prueba 3.A.1 — Paso 1" title="Parámetros de la prueba" icon={Gauge}>
            Configura los datos base antes de tomar las mediciones.
          </StepHeader>

          <Alert>
            No irradiar el sensor o la película — retírelo del campo antes de iniciar las
            mediciones.
          </Alert>

          <CollapsibleSection title="Fondo natural y distancia">
            <Tip>
              Toma varias muestras de fondo natural en 10 segundos con el equipo apagado y obtén la
              tasa promedio.
            </Tip>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SetupField
                label="Fondo natural (μSv/h)"
                step="0.001"
                defaultValue={setup?.fondo_natural_usv_h ?? ""}
                onSave={(v) =>
                  updateSetup({ fondo_natural_usv_h: v ? parseDecimal(v) : undefined })
                }
              />
              <SetupField
                label="Distancia tubo — operario (m)"
                step="0.1"
                defaultValue={setup?.distancia_tubo_operario_m ?? ""}
                onSave={(v) =>
                  updateSetup({ distancia_tubo_operario_m: v ? parseDecimal(v) : undefined })
                }
              />
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Técnica radiográfica utilizada en la prueba">
            <Alert>
              Estos son los parámetros con los que vas a irradiar durante el levantamiento — no
              confundir con los máximos clínicos de la precarga.
            </Alert>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  ["tecnica_kv", "Tensión (kV)"],
                  ["tecnica_ma", "Corriente (mA)"],
                  ["tecnica_tiempo_s", "Tiempo (s)"],
                  ["tecnica_mas", "Exposición (mAs)"],
                ] as const
              ).map(([field, label]) => {
                const campo = campoDeColumna(CAMPOS_TECNICA_SETUP, field);
                return (
                  <SetupField
                    // El valor en la key remonta el input (no controlado) cuando
                    // mA × t = mAs completa o recalcula el campo.
                    key={`${field}-${setup?.[field] ?? ""}`}
                    label={label}
                    step="0.01"
                    defaultValue={setup?.[field] ?? ""}
                    labelExtra={
                      campo && campo === desactualizadoSetup ? (
                        <BotonRecalcular
                          onClick={() => {
                            const valor = recalcularCampo(
                              leerTecnica(CAMPOS_TECNICA_SETUP, {
                                ...setup,
                                ...setupPending.current,
                              }),
                              campo
                            );
                            if (valor != null) updateSetup({ [field]: valor });
                          }}
                        />
                      ) : undefined
                    }
                    onSave={(v) => {
                      const val = v ? parseDecimal(v) : undefined;
                      if (campo && val !== setup?.[field])
                        setEditadosTecnica((h) => registrarEdicion(h, campo));
                      updateSetup({
                        [field]: val,
                        // Incluye lo que aún espera el debounce de updateSetup.
                        ...patchTecnica(CAMPOS_TECNICA_SETUP, {
                          ...setup,
                          ...setupPending.current,
                          [field]: val,
                        }),
                      });
                    }}
                  />
                );
              })}
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Carga de trabajo">
            <Tip>
              Por defecto se usa el mayor entre W estimada y W estándar ({wEstandar} mA·min/sem),
              pero puedes fijar manualmente cuál aplica según la operación real del equipo. El
              factor de uso U se selecciona por punto en la tabla de mediciones.
            </Tip>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400">
                  Radiografías / semana (precarga)
                </label>
                <div className="h-9 flex items-center text-sm font-bold text-slate-700 bg-slate-50 rounded-lg px-3">
                  {nrSemana || "—"}
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400">
                  mAs máx. clínico (precarga)
                </label>
                <div className="h-9 flex items-center text-sm font-bold text-slate-700 bg-slate-50 rounded-lg px-3">
                  {masMaxClinico || "—"}
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400">
                  W estimada (mA·min/sem)
                </label>
                <div className="h-9 flex items-center text-sm font-medium text-primary bg-primary/5 rounded-lg px-3">
                  {wEstimada.toFixed(1)}
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400">
                  W estándar (mA·min/sem)
                </label>
                <div className="h-9 flex items-center text-sm font-bold text-slate-700 bg-slate-50 rounded-lg px-3">
                  {wEstandar}{" "}
                  <span className="ml-2 text-xs text-slate-400 font-medium">fija — paquete</span>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                  W usado
                  {!cargaTrabajoModo && (
                    <span className="normal-case font-medium text-slate-400">(auto: máximo)</span>
                  )}
                </label>
                <div className="h-9 flex items-center text-sm font-medium text-emerald-700 bg-emerald-50 rounded-lg px-3">
                  {wUsado.toFixed(1)}
                </div>
                <div className="flex rounded-lg overflow-hidden border border-slate-200">
                  {(
                    [
                      ["estimada", "Estimada"],
                      ["tipica", "Típica"],
                    ] as const
                  ).map(([modo, etiqueta]) => (
                    <button
                      key={modo}
                      type="button"
                      onClick={() => updateSetup({ carga_trabajo_modo: modo })}
                      className={`flex-1 h-7 text-xs font-medium transition-colors ${
                        modo === "tipica" ? "border-l border-slate-200 " : ""
                      }${
                        modoActivo === modo
                          ? "bg-primary text-white"
                          : "bg-white text-slate-500 hover:bg-slate-50"
                      }`}
                    >
                      {etiqueta}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400">
                  Corriente prueba I (mA)
                </label>
                <div className="h-9 flex items-center text-sm font-bold text-slate-700 bg-slate-50 rounded-lg px-3">
                  {corrientePrueba || "← Llena técnica"}
                </div>
              </div>
              <div className="space-y-1">
                <SetupField
                  label="Semanas laborales"
                  defaultValue={
                    setup?.semanas_laborales ?? CONFIG_PERI.levantamiento.semanasDefecto
                  }
                  onSave={(v) =>
                    updateSetup({
                      semanas_laborales: v
                        ? parseDecimal(v)
                        : CONFIG_PERI.levantamiento.semanasDefecto,
                    })
                  }
                />
                {semanasLaborales < CONFIG_PERI.levantamiento.semanasDefecto && (
                  <p className="text-xs font-bold text-amber-600">
                    Menos de {CONFIG_PERI.levantamiento.semanasDefecto} semanas reduce la dosis
                    anual calculada — justifícalo en el informe.
                  </p>
                )}
              </div>
            </div>
          </CollapsibleSection>
        </CardContent>
      </Card>

      {/* Paso 2: Tabla de mediciones */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Prueba 3.A.1 — Paso 2" title="Mediciones radiométricas" icon={Zap}>
            Registra la lectura de tasa de dosis en cada punto de la sala.
          </StepHeader>

          <Tip>
            Fórmula: H*(10) = Lectura(mSv/h) × (1/60) × T × U × W × semanas laborales / I. Área
            controlada ≤ {CONFIG_PERI.levantamiento.limiteControlada} mSv/año, supervisada ≤{" "}
            {CONFIG_PERI.levantamiento.limiteSupervisada} mSv/año.
          </Tip>

          <div className="overflow-x-auto -mx-4 sm:-mx-5 px-4 sm:px-5">
            <table className="w-full min-w-[900px] text-xs">
              <thead>
                <tr className="border-b border-slate-200">
                  {[
                    ["#", "w-10"],
                    ["PUNTO DE MEDICIÓN", "min-w-[160px]"],
                    ["LECTURA (μSv/h)", "w-24"],
                    ["DOSIS (mSv/h)", "w-24"],
                    ["T", "w-16"],
                    ["U", "w-16"],
                    ["TIPO ÁREA", "w-28"],
                    ["H*(10) (mSv/año)", "w-28"],
                    ["CONCEPTO", "w-24"],
                    ["", "w-8"],
                  ].map(([label, cls]) => (
                    <th
                      key={label || "acciones"}
                      className={`text-xs font-medium text-slate-400 text-left py-2 px-1.5 ${cls}`}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.mediciones.map((m) => {
                  const n = m.punto_numero;
                  const usvH = m.tasa_dosis_usv_h ?? 0;
                  const dosis = m.dosis_anual_msv ?? 0;
                  const isConf = m.concepto === "Conforme";
                  const isNoConf = m.concepto === "No_conforme";
                  return (
                    <tr key={m.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                      <td className="py-1.5 px-1.5 font-medium text-primary">
                        <span className="inline-flex items-center gap-1">
                          {n}
                          <Check
                            className={`w-3 h-3 text-emerald-500 ${
                              m.id && isSaved(m.id) ? "opacity-100" : "opacity-0"
                            }`}
                          />
                        </span>
                      </td>
                      <td className="py-1.5 px-1.5">
                        <Input
                          aria-label={`Ubicación punto ${n}`}
                          className="rounded-lg h-7 text-xs font-medium border-slate-200"
                          defaultValue={m.ubicacion_descripcion}
                          placeholder="Ej: Puerta principal"
                          onBlur={(e) =>
                            guardarMedicion(m.id, { ubicacion_descripcion: e.target.value })
                          }
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <Input
                          aria-label={`Lectura punto ${n} (μSv/h)`}
                          type="number"
                          step="0.001"
                          className="rounded-lg h-7 text-xs font-medium border-slate-200 w-20"
                          defaultValue={m.tasa_dosis_usv_h ?? ""}
                          onBlur={(e) =>
                            guardarMedicion(m.id, {
                              tasa_dosis_usv_h: e.target.value
                                ? parseDecimal(e.target.value)
                                : undefined,
                            })
                          }
                        />
                      </td>
                      <td className="py-1.5 px-1.5 text-slate-500 font-mono">
                        {(usvH / 1000).toFixed(5)}
                      </td>
                      <td className="py-1.5 px-1.5">
                        <select
                          aria-label={`Factor de ocupación T punto ${n}`}
                          className={claseSelect}
                          defaultValue={m.factor_ocupacion_t ?? 1}
                          onChange={(e) =>
                            guardarMedicion(m.id, {
                              factor_ocupacion_t: parseDecimal(e.target.value),
                            })
                          }
                        >
                          {FACTORES_T.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-1.5">
                        <select
                          aria-label={`Factor de uso U punto ${n}`}
                          className={claseSelect}
                          defaultValue={m.factor_uso_u ?? 1}
                          onChange={(e) =>
                            guardarMedicion(m.id, { factor_uso_u: parseDecimal(e.target.value) })
                          }
                        >
                          {FACTORES_U.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-1.5">
                        <select
                          aria-label={`Tipo de área punto ${n}`}
                          className={claseSelect}
                          defaultValue={m.tipo_area ?? ""}
                          onChange={(e) =>
                            guardarMedicion(m.id, {
                              tipo_area:
                                e.target.value === "controlada" || e.target.value === "supervisada"
                                  ? e.target.value
                                  : undefined,
                            })
                          }
                        >
                          <option value="">—</option>
                          <option value="controlada">Controlada</option>
                          <option value="supervisada">Supervisada</option>
                        </select>
                      </td>
                      <td className="py-1.5 px-1.5 font-medium text-primary font-mono">
                        {dosis > 0 ? dosis.toFixed(6) : "—"}
                      </td>
                      <td className="py-1.5 px-1.5">
                        <span
                          className={`text-xs font-medium px-1.5 py-0.5 rounded-md ${
                            isConf
                              ? "bg-emerald-50 text-emerald-700"
                              : isNoConf
                                ? "bg-red-50 text-red-700"
                                : "text-slate-300"
                          }`}
                        >
                          {isConf ? "Conforme" : isNoConf ? "No conforme" : "—"}
                        </span>
                      </td>
                      <td className="py-1.5 px-1.5">
                        <button
                          type="button"
                          aria-label={`Eliminar punto ${n}`}
                          onClick={() => m.id && removeMedicion(m.id)}
                          className="text-red-300 hover:text-red-500 p-0.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Button
            variant="outline"
            className="w-full rounded-lg border-dashed border-2 h-10 font-bold text-sm"
            onClick={addMedicion}
          >
            <Plus className="w-4 h-4 mr-2" /> Agregar punto de medición
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
