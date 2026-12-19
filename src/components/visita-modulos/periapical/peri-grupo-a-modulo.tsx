"use client";

import { EnlaceAccion } from "../compartido/enlace-accion";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowLeft,
  AlertCircle,
  Check,
  Eye,
  Gauge,
  Image as ImageIcon,
  Loader2,
  Plus,
  Shield,
  Trash2,
  Zap,
} from "lucide-react";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { parseDecimal } from "@/lib/decimal";
import { randomUUID } from "@/lib/uuid";
import { useDb } from "@/components/db-provider";
import {
  SoloTecnicoAsignado,
  usePermisoPruebas,
} from "@/components/visita-modulos/compartido/permiso-pruebas";
import { deleteAndSync, pushSingle, updateAndSync } from "@/lib/supabase/sync-engine";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { irAModulo } from "@/lib/modulo-nav";
import { useRowSavedFlash } from "@/hooks/use-row-saved";
import { SetupField } from "@/components/visita-modulos/setup-field";
import { BotonRecalcular } from "@/components/visita-modulos/boton-recalcular";
import {
  Alert,
  CollapsibleSection,
  ConceptoSelect,
  ImageSlot,
  StepHeader,
  Tip,
} from "@/components/visita-modulos/compartido";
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
import {
  ITEMS_CONDICIONES_OPERACION_PERI,
  ITEMS_INSPECCION_EQUIPO_PERI,
} from "@/lib/equipos/periapical/inspeccion-items";
import type {
  PeriInspeccionItem,
  PeriMedicionRadiometrica,
} from "@/lib/equipos/periapical/db/types";
import { calcularCamposPunto, type CamposCalculadosPunto } from "./calculo-punto";
import { ElementoFotoCell, ElementoProteccionCombo } from "./elemento-proteccion-ui";
import { agregarIgnorandoDuplicado, sembrarFilaUnica, useSembrarUnaVez } from "./sembrar";

// ============================================================
//  PeriGrupoAModulo — Grupo A de PERIAPICAL.
//  Cubre 3.A.1 (levantamiento radiométrico) y 3.A.2 (inspección visual,
//  elementos de protección y fotografías).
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

/** Códigos de prueba y slots de las evidencias (`conv_evidencias`) */
const PRUEBA_LEVANTAMIENTO = "3.A.1";
const PRUEBA_INSPECCION = "3.A.2";
const SLOT_PLANO = { slot: "plano_radiometrico", label: "Plano / Croquis radiométrico de la sala" };
const SLOT_EQUIPO = { slot: "equipo_rayos_x", label: "Equipo de rayos X" };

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

function PeriGrupoAModuloInterno({ visitaId }: { visitaId: string }) {
  const { isReady } = useDb();
  const { puedeEditar, puedeSembrar } = usePermisoPruebas(visitaId);
  const { isSaved, flash } = useRowSavedFlash();

  // ─── Live data ───
  const data = useLiveQuery(async () => {
    if (!isReady || !visitaId) return null;
    const visita = await db.visitas.get(visitaId);
    if (!visita) return null;
    const [setup, mediciones, inspeccion, elementos, evidencias] = await Promise.all([
      db.conv_levantamiento_setup.where("visita_id").equals(visitaId).first(),
      db.conv_mediciones
        .where("visita_id")
        .equals(visitaId)
        .filter((r) => !r.deleted_at)
        .sortBy("punto_numero"),
      db.conv_inspeccion_items.where("visita_id").equals(visitaId).toArray(),
      db.conv_elementos_proteccion
        .where("visita_id")
        .equals(visitaId)
        .filter((r) => !r.deleted_at)
        .sortBy("creado_en"),
      db.conv_evidencias
        .where("visita_id")
        .equals(visitaId)
        .filter((r) => !r.deleted_at)
        .toArray(),
    ]);
    return { visita, setup, mediciones, inspeccion, elementos, evidencias };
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
  useSembrarUnaVez(visitaId, puedeSembrar && !!data && !data.setup, sembrarSetup);

  // ─── Siembra de los ítems de inspección (3.A.2): 6 equipo + 12 condiciones ───
  // Una a una: el índice único [visita_id+seccion+item_numero] descarta los
  // que ya existen (StrictMode, otra pestaña, sync) sin duplicar ni pisar.
  const sembrarInspeccion = useCallback(() => {
    const ahora = new Date().toISOString();
    const fila = (seccion: PeriInspeccionItem["seccion"], i: number) => ({
      id: randomUUID(),
      visita_id: visitaId,
      seccion,
      item_numero: i + 1,
      concepto: "Conforme" as const,
      creado_en: ahora,
      sync_status: "pending" as const,
      last_modified: ahora,
    });
    void agregarIgnorandoDuplicado("conv_inspeccion_items", [
      ...ITEMS_INSPECCION_EQUIPO_PERI.map((_, i) => fila("equipo", i)),
      ...ITEMS_CONDICIONES_OPERACION_PERI.map((_, i) => fila("condiciones_operacion", i)),
    ]);
  }, [visitaId]);
  const totalItems = ITEMS_INSPECCION_EQUIPO_PERI.length + ITEMS_CONDICIONES_OPERACION_PERI.length;
  useSembrarUnaVez(
    visitaId,
    puedeSembrar && !!data && data.inspeccion.length < totalItems,
    sembrarInspeccion
  );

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

  // Las escrituras de puntos se encolan: cada una lee la fila recién cuando
  // terminó la anterior. Sin esto, dos ediciones seguidas del mismo punto
  // (área y lectura) leían la misma fila vieja y la segunda pisaba a la
  // primera (dosis guardada con concepto vacío hasta el próximo recálculo).
  const colaPuntos = useRef<Promise<unknown>>(Promise.resolve());
  function encolarPunto(tarea: () => Promise<void>): Promise<void> {
    const siguiente = colaPuntos.current.then(tarea, tarea);
    colaPuntos.current = siguiente.catch(() => undefined);
    return siguiente;
  }

  function updateMedicion(id: string, fields: Partial<PeriMedicionRadiometrica>) {
    return encolarPunto(async () => {
      const actual = await db.conv_mediciones.get(id);
      if (!actual) return;
      const calc = calcularCamposPunto(
        { ...actual, ...fields },
        { w: wUsado, corrienteMa: corrientePrueba, semanas: semanasLaborales }
      );
      await updateAndSync("conv_mediciones", id, { ...fields, ...calc });
    });
  }

  function guardarMedicion(id: string | undefined, fields: Partial<PeriMedicionRadiometrica>) {
    if (!id) return;
    updateMedicion(id, fields).catch(falloEscritura("guardar el punto de medición"));
    flash(id);
  }

  function removeMedicion(id: string) {
    deleteAndSync("conv_mediciones", id).catch(falloEscritura("eliminar el punto de medición"));
  }

  // ─── Inspección, elementos de protección y evidencias ───
  function updateInspeccionItem(id: string, fields: Partial<PeriInspeccionItem>) {
    updateAndSync("conv_inspeccion_items", id, fields).catch(
      falloEscritura("guardar el ítem de inspección")
    );
  }

  const addElementoLock = useRef(false);
  async function addElemento() {
    if (addElementoLock.current) return;
    addElementoLock.current = true;
    try {
      const ahora = new Date().toISOString();
      const id = randomUUID();
      await db.conv_elementos_proteccion.add({
        id,
        visita_id: visitaId,
        descripcion: "",
        creado_en: ahora,
        sync_status: "pending" as const,
        last_modified: ahora,
      });
      void pushSingle("conv_elementos_proteccion", id);
    } catch (e) {
      falloEscritura("agregar el elemento de protección")(e);
    } finally {
      addElementoLock.current = false;
    }
  }

  function updateElemento(id: string, fields: Record<string, unknown>) {
    updateAndSync("conv_elementos_proteccion", id, fields).catch(
      falloEscritura("guardar el elemento de protección")
    );
    flash(id);
  }

  async function removeElemento(id: string) {
    try {
      await deleteAndSync("conv_elementos_proteccion", id);
      // La foto del elemento se borra con él para no dejar evidencias huérfanas.
      const foto = getEvidencia(PRUEBA_INSPECCION, `elemento_${id}`);
      if (foto?.id) await deleteAndSync("conv_evidencias", foto.id);
    } catch (e) {
      falloEscritura("eliminar el elemento de protección")(e);
    }
  }

  function getEvidencia(prueba: string, slot: string) {
    return data?.evidencias?.find((e) => e.prueba_codigo === prueba && e.slot === slot);
  }

  async function captureImage(prueba: string, slot: string, file: File) {
    try {
      const blob = new Blob([await file.arrayBuffer()], { type: file.type });
      const ahora = new Date().toISOString();
      const existente = getEvidencia(prueba, slot);
      if (existente?.id) {
        // Reemplazo: re-marcar pending y limpiar url_storage para que el push
        // vuelva a subir el binario nuevo al bucket.
        await db.conv_evidencias.update(existente.id, {
          blob_local: blob,
          url_storage: null,
          sync_status: "pending",
          last_modified: ahora,
        });
        void pushSingle("conv_evidencias", existente.id);
      } else {
        const id = randomUUID();
        await db.conv_evidencias.add({
          id,
          visita_id: visitaId,
          prueba_codigo: prueba,
          slot,
          blob_local: blob,
          fecha_captura: ahora,
          creado_en: ahora,
          sync_status: "pending" as const,
          last_modified: ahora,
        });
        void pushSingle("conv_evidencias", id);
      }
    } catch (e) {
      falloEscritura("guardar la fotografía")(e);
    }
  }

  function removeImage(prueba: string, slot: string) {
    const existente = getEvidencia(prueba, slot);
    if (existente?.id)
      deleteAndSync("conv_evidencias", existente.id).catch(
        falloEscritura("eliminar la fotografía")
      );
  }

  // Recalcula los puntos cuando cambia W, I o las semanas (o llega una fila
  // con valores viejos). Solo escribe si el resultado difiere de lo guardado.
  useEffect(() => {
    if (!puedeEditar || !setup) return;
    for (const m of data?.mediciones ?? []) {
      const id = m.id;
      if (!id) continue;
      const ctx = { w: wUsado, corrienteMa: corrientePrueba, semanas: semanasLaborales };
      if (!difiere(m, calcularCamposPunto(m, ctx))) continue;
      // Se recalcula sobre la fila actual (no la del render) dentro de la cola.
      encolarPunto(async () => {
        const actual = await db.conv_mediciones.get(id);
        if (!actual) return;
        const calc = calcularCamposPunto(actual, ctx);
        if (difiere(actual, calc)) await updateAndSync("conv_mediciones", id, { ...calc });
      }).catch(falloEscritura("recalcular el punto de medición"));
    }
  }, [puedeEditar, setup, data?.mediciones, wUsado, corrientePrueba, semanasLaborales]);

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

  /**
   * (Función de render, no componente: un componente definido aquí se remontaría en cada
   * render y perdería el estado abierto/cerrado de la sección.)
   * Lista de ítems de una sección de inspección, en el orden exacto del arreglo
   * de plantilla (`item_numero = índice + 1`). Colapsada por defecto: la
   * sección con 18 selectores no debe dominar la pantalla del levantamiento.
   */
  function listaInspeccion({
    seccion,
    titulo,
    textos,
  }: {
    seccion: PeriInspeccionItem["seccion"];
    titulo: string;
    textos: readonly string[];
  }) {
    const items = (data?.inspeccion ?? []).filter((i) => i.seccion === seccion);
    return (
      <CollapsibleSection title={titulo}>
        <div className="space-y-3" data-testid={`peri-inspeccion-${seccion}`}>
          {textos.map((desc, idx) => {
            const item = items.find((i) => i.item_numero === idx + 1);
            return (
              <div
                key={idx}
                className="p-3 bg-slate-50 rounded-lg border border-slate-100 space-y-2"
              >
                <div className="flex items-start gap-3">
                  <span className="text-xs font-medium text-primary bg-primary/10 rounded-full w-6 h-6 flex items-center justify-center flex-shrink-0">
                    {idx + 1}
                  </span>
                  <p
                    data-testid="peri-item-texto"
                    className="text-xs text-slate-700 font-medium leading-relaxed flex-1"
                  >
                    {desc}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 pl-9">
                  <ConceptoSelect
                    value={item?.concepto}
                    onChange={(v) =>
                      item?.id &&
                      updateInspeccionItem(item.id, {
                        concepto: v,
                        // La observación solo aplica a no conformidades — limpiar al cambiar
                        ...(v !== "No_conforme" ? { observacion: undefined } : {}),
                      })
                    }
                  />
                  <Input
                    key={`${item?.id}-${item?.concepto}`}
                    aria-label={`Observación ítem ${idx + 1}`}
                    className="rounded-lg h-9 text-xs font-medium flex-1 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                    placeholder={
                      item?.concepto === "No_conforme"
                        ? "Describe la no conformidad"
                        : "Solo aplica si es no conforme"
                    }
                    disabled={item?.concepto !== "No_conforme"}
                    defaultValue={item?.observacion ?? ""}
                    onBlur={(e) =>
                      item?.id && updateInspeccionItem(item.id, { observacion: e.target.value })
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>
      </CollapsibleSection>
    );
  }

  const claseSelect =
    "rounded-lg border border-slate-200 h-7 text-xs font-medium px-1 bg-white w-full";

  return (
    <div className="space-y-6 pb-10">
      <EnlaceAccion
        href={`/dashboard/visitas/${visitaId}`}
        onClick={() => irAModulo(visitaId)}
        className="flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-primary"
      >
        <ArrowLeft className="w-4 h-4" /> Volver al workspace
      </EnlaceAccion>

      <div>
        <p className="text-xs font-medium text-primary">Grupo A — Pruebas 3.A.1 y 3.A.2</p>
        <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
          Levantamiento Radiométrico e Inspección Visual
        </h2>
        <p className="text-slate-500 font-medium text-sm mt-1">
          Registra las mediciones de tasa de dosis alrededor de la sala y completa la inspección
          visual del equipo e instalación.
        </p>
      </div>

      {/* Imágenes y fotografías (plano 3.A.1 + equipo 3.A.2) */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader
            step="Pruebas 3.A.1 y 3.A.2 — Imágenes"
            title="Imágenes y fotografías"
            icon={ImageIcon}
          >
            Captura el plano radiométrico de la sala y el equipo de rayos X. Las fotos de los
            elementos de protección se cargan en su tabla más abajo.
          </StepHeader>
          <Tip>
            Usa planos anteriores si están vigentes; lo ideal es solicitar el plano al cliente antes
            de la visita. Puedes arrastrar una imagen sobre el recuadro o elegir un archivo, además
            de tomar la foto.
          </Tip>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ImageSlot
              label={SLOT_PLANO.label}
              evidencia={getEvidencia(PRUEBA_LEVANTAMIENTO, SLOT_PLANO.slot)}
              onCapture={(file) => captureImage(PRUEBA_LEVANTAMIENTO, SLOT_PLANO.slot, file)}
              onRemove={() => removeImage(PRUEBA_LEVANTAMIENTO, SLOT_PLANO.slot)}
            />
            <ImageSlot
              label={SLOT_EQUIPO.label}
              evidencia={getEvidencia(PRUEBA_INSPECCION, SLOT_EQUIPO.slot)}
              onCapture={(file) => captureImage(PRUEBA_INSPECCION, SLOT_EQUIPO.slot, file)}
              onRemove={() => removeImage(PRUEBA_INSPECCION, SLOT_EQUIPO.slot)}
            />
          </div>
        </CardContent>
      </Card>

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

      {/* Paso 3: Inspección del equipo */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Prueba 3.A.2 — Paso 3" title="Inspección visual del equipo" icon={Eye}>
            Evalúa el estado físico y funcional del equipo de rayos X.
          </StepHeader>
          {listaInspeccion({
            seccion: "equipo",
            titulo: `Ítems de inspección del equipo (${ITEMS_INSPECCION_EQUIPO_PERI.length})`,
            textos: ITEMS_INSPECCION_EQUIPO_PERI,
          })}
        </CardContent>
      </Card>

      {/* Paso 4: Condiciones de operación */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Prueba 3.A.2 — Paso 4" title="Condiciones de operación" icon={Shield}>
            Verifica las condiciones de seguridad y protección radiológica de la instalación.
          </StepHeader>
          {listaInspeccion({
            seccion: "condiciones_operacion",
            titulo: `Ítems de condiciones de operación (${ITEMS_CONDICIONES_OPERACION_PERI.length})`,
            textos: ITEMS_CONDICIONES_OPERACION_PERI,
          })}
        </CardContent>
      </Card>

      {/* Paso 5: Elementos de protección */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader
            step="Prueba 3.A.2 — Paso 5"
            title="Elementos de protección radiológica"
            icon={Shield}
          >
            Registra los elementos disponibles en la sala (chalecos, protectores de tiroides,
            guantes plomados, etc.)
          </StepHeader>

          <div className="overflow-x-auto -mx-4 sm:-mx-5 px-4 sm:px-5">
            <table className="w-full min-w-[760px] text-xs">
              <thead>
                <tr className="border-b border-slate-200">
                  {[
                    ["#", "w-8"],
                    ["Elemento", "min-w-[200px]"],
                    ["Cant.", "w-16"],
                    ["Tipo", "w-24"],
                    ["Concepto", "w-28"],
                    ["Observaciones", "min-w-[160px]"],
                    ["Foto", "w-16"],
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
                {data.elementos.map((elem, idx) => (
                  <tr
                    key={elem.id}
                    aria-label={`Elemento de protección ${idx + 1}`}
                    className="border-b border-slate-100 hover:bg-slate-50/50"
                  >
                    <td className="py-1.5 px-1.5 font-medium text-primary">
                      <span className="inline-flex items-center gap-1">
                        {idx + 1}
                        {elem.id && isSaved(elem.id) && (
                          <Check className="w-3 h-3 text-emerald-500" />
                        )}
                      </span>
                    </td>
                    <td className="py-1.5 px-1.5">
                      <ElementoProteccionCombo
                        value={elem.descripcion ?? ""}
                        onChange={(v) => elem.id && updateElemento(elem.id, { descripcion: v })}
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <Input
                        aria-label={`Cantidad elemento ${idx + 1}`}
                        type="number"
                        className="rounded-lg h-7 text-xs font-medium border-slate-200 w-16"
                        defaultValue={elem.cantidad ?? ""}
                        onBlur={(e) =>
                          elem.id &&
                          updateElemento(elem.id, {
                            cantidad: e.target.value ? parseInt(e.target.value, 10) : undefined,
                          })
                        }
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <select
                        aria-label={`Tipo de paciente elemento ${idx + 1}`}
                        className="rounded-lg font-bold text-xs h-9 px-2 border border-slate-200 bg-white text-slate-600 min-w-[110px]"
                        defaultValue={elem.tipo_paciente ?? ""}
                        onChange={(e) =>
                          elem.id &&
                          updateElemento(elem.id, { tipo_paciente: e.target.value || undefined })
                        }
                      >
                        <option value="">Seleccionar</option>
                        <option value="adulto">Adulto</option>
                        <option value="pediatrico">Pediátrico</option>
                      </select>
                    </td>
                    <td className="py-1.5 px-1.5">
                      <ConceptoSelect
                        value={elem.concepto}
                        onChange={(v) => elem.id && updateElemento(elem.id, { concepto: v })}
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <Input
                        aria-label={`Observaciones elemento ${idx + 1}`}
                        className="rounded-lg h-7 text-xs font-medium border-slate-200"
                        placeholder="Estado, grosor, etc."
                        defaultValue={elem.observacion ?? ""}
                        onBlur={(e) =>
                          elem.id && updateElemento(elem.id, { observacion: e.target.value })
                        }
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      {elem.id && (
                        <ElementoFotoCell
                          evidencia={getEvidencia(PRUEBA_INSPECCION, `elemento_${elem.id}`)}
                          onCapture={(file) =>
                            captureImage(PRUEBA_INSPECCION, `elemento_${elem.id}`, file)
                          }
                          onRemove={() => removeImage(PRUEBA_INSPECCION, `elemento_${elem.id}`)}
                        />
                      )}
                    </td>
                    <td className="py-1.5 px-1.5">
                      <button
                        type="button"
                        aria-label={`Eliminar elemento ${idx + 1}`}
                        onClick={() => elem.id && removeElemento(elem.id)}
                        className="text-red-300 hover:text-red-500 p-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Button
            variant="outline"
            className="w-full rounded-lg border-dashed border-2 h-10 font-bold text-sm"
            onClick={addElemento}
          >
            <Plus className="w-4 h-4 mr-2" /> Agregar elemento de protección
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

/** Solo el técnico asignado edita las pruebas; el resto las ve en solo lectura. */
export function PeriGrupoAModulo({ visitaId }: { visitaId: string }) {
  return (
    <SoloTecnicoAsignado
      visitaId={visitaId}
      tablas={["conv_levantamiento_setup", "conv_inspeccion_items", "conv_mediciones"]}
    >
      <PeriGrupoAModuloInterno visitaId={visitaId} />
    </SoloTecnicoAsignado>
  );
}
