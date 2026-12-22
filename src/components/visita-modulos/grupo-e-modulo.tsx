"use client";

import { EnlaceAccion } from "./compartido/enlace-accion";
import { useState, useRef, useEffect, useMemo } from "react";
import { randomUUID } from "@/lib/uuid";
import { formatDecimal, parseDecimal } from "@/lib/decimal";
import { nyquistDesdePixel } from "@/lib/equipos/convencional/nyquist";
import {
  campoDeColumna,
  campoDesactualizado,
  leerTecnica,
  patchTecnica,
  recalcularCampo,
  registrarEdicion,
  type CampoTecnica,
} from "@/lib/tecnica-exposicion";
import { BotonRecalcular } from "@/components/visita-modulos/boton-recalcular";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { useDb } from "@/components/db-provider";
import {
  SoloTecnicoAsignado,
  usePermisoPruebas,
} from "@/components/visita-modulos/compartido/permiso-pruebas";
import { deleteAndSync, pushSingle, updateAndSync } from "@/lib/supabase/sync-engine";
import { sembrarPorDefecto } from "@/lib/supabase/siembra";
import {
  obtenerValoresBaseEquipo,
  upsertValoresBaseEquipo,
} from "@/lib/equipos/convencional/equipo-valores-base-sync";
import {
  CAMPOS_BASE_MTF,
  calcularPrecarga,
  extraerValoresBaseParaEquipo,
} from "@/lib/equipos/convencional/valores-base-equipo";
import { tolerancia211Default } from "@/lib/equipos/convencional/evaluacion";
import { mayorOIgual, menor, menorOIgual } from "@/lib/equipos/pruebas/comparar";
import {
  ArrowLeft,
  Check,
  Target,
  Loader2,
  AlertCircle,
  Lightbulb,
  Camera,
  Trash2,
  Plus,
  ChevronDown,
  ChevronUp,
  BookOpen,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { irAModulo } from "@/lib/modulo-nav";
import { ManualDrawer } from "@/components/manual-drawer";
import { getManualGrupo } from "@/lib/equipos/convencional/manual";
import { SetupField } from "@/components/visita-modulos/setup-field";
import { useRowSavedFlash } from "@/hooks/use-row-saved";
import { useImagenSrc } from "@/hooks/use-imagen-src";

// ─── Helpers ───

/** Columnas de la técnica de la 2.16 que cumplen mA × t = mAs */
const CAMPOS_TECNICA_MTF = {
  ma: "tecnica_ma",
  t: "tecnica_tiempo_s",
  mas: "tecnica_mas",
} as const;

function num(v: unknown): number {
  if (v == null || v === "") return 0;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return isNaN(n) ? 0 : n;
}

// ─── UI Components ───

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 p-3 bg-amber-50 rounded-lg border border-amber-200 text-xs text-amber-800 font-medium">
      <AlertCircle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}

function Tip({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 p-3 bg-primary/5 rounded-lg border border-primary/20 text-xs text-primary font-medium">
      <Lightbulb className="w-4 h-4 text-primary/70 flex-shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}

function StepHeader({
  step,
  title,
  icon: Icon,
  children,
}: {
  step: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="bg-primary/10 p-2.5 rounded-lg flex-shrink-0">
        <Icon className="text-primary w-5 h-5" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-primary">{step}</p>
        <h3 className="font-semibold text-slate-900 text-sm sm:text-base">{title}</h3>
        {children && <p className="text-[11px] text-slate-400 font-medium mt-0.5">{children}</p>}
      </div>
    </div>
  );
}

function CollapsibleSection({
  title,
  defaultOpen = true,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-slate-100 rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 transition-colors"
      >
        <span className="text-xs font-medium text-slate-600">{title}</span>
        {open ? (
          <ChevronUp className="w-4 h-4 text-slate-400" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400" />
        )}
      </button>
      {open && <div className="p-3 space-y-3">{children}</div>}
    </div>
  );
}

function ImageSlot({
  label,
  evidencia,
  onCapture,
  onRemove,
}: {
  label: string;
  evidencia?: { id?: string; blob_local?: Blob | null; url_storage?: string | null };
  onCapture: (file: File) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const preview = useImagenSrc(evidencia ?? {});

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-slate-400">{label}</p>
      {preview ? (
        <div className="relative rounded-lg overflow-hidden border border-slate-200">
          <img src={preview} alt={label} className="w-full h-48 object-cover" />
          <button
            type="button"
            onClick={onRemove}
            className="absolute top-2 right-2 bg-red-500 text-white p-1.5 rounded-lg hover:bg-red-600"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full h-32 border-2 border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center gap-2 text-slate-400 hover:border-primary hover:text-primary transition-colors"
        >
          <Camera className="w-6 h-6" />
          <span className="text-xs font-bold">Tomar foto o seleccionar</span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onCapture(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function ConceptoBadge({ concepto }: { concepto: "Conforme" | "No_conforme" | null | undefined }) {
  if (!concepto) return <span className="text-xs text-slate-300 font-bold">—</span>;
  return concepto === "Conforme" ? (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
      <CheckCircle2 className="w-3 h-3" /> Conforme
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 bg-red-50 px-2 py-0.5 rounded-md">
      <XCircle className="w-3 h-3" /> No conforme
    </span>
  );
}

/**
 * Diagrama de posiciones de los ROI de uniformidad (2.11): ROI1 en el centro
 * de la imagen, ROI2-5 en las cuatro esquinas — misma numeración que la
 * plantilla de referencia del área técnica. Puramente visual (sin estado de
 * React, se resalta por CSS `:hover`): vive dentro de un `.map()` por
 * detector, así que no puede usar hooks.
 */
function RoiDiagrama() {
  const posiciones: { n: number; className: string }[] = [
    { n: 2, className: "top-1 left-1" },
    { n: 3, className: "top-1 right-1" },
    { n: 1, className: "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" },
    { n: 4, className: "bottom-1 left-1" },
    { n: 5, className: "bottom-1 right-1" },
  ];
  return (
    <div className="flex items-center gap-3 py-1">
      <div className="relative w-20 h-20 shrink-0 border-2 border-slate-200 rounded-lg bg-white">
        {posiciones.map(({ n, className }) => (
          <span
            key={n}
            className={`absolute w-7 h-7 flex items-center justify-center rounded-md text-xs font-medium text-white transition-all hover:scale-110 hover:bg-primary cursor-default ${
              n === 1 ? "bg-primary" : "bg-primary/60"
            } ${className}`}
          >
            {n}
          </span>
        ))}
      </div>
      <p className="text-xs text-slate-400 leading-snug">
        ROI1 = centro de la imagen.
        <br />
        ROI2-5 = esquinas (sup. izq., sup. der., inf. izq., inf. der.).
      </p>
    </div>
  );
}

// ─── Constants ───

const DIRECCIONES = [
  { key: "anodo", label: "Anodo (cabeza)" },
  { key: "catodo", label: "Catodo (pies)" },
  { key: "izquierda", label: "Izquierda" },
  { key: "derecha", label: "Derecha" },
] as const;

const NIVELES_CONTRASTE = [
  { key: "contraste_9_4" as const, label: "9.4%" },
  { key: "contraste_8_0" as const, label: "8.0%" },
  { key: "contraste_5_6" as const, label: "5.6%" },
  { key: "contraste_4_0" as const, label: "4.0%" },
  { key: "contraste_2_8" as const, label: "2.8%" },
  { key: "contraste_1_8" as const, label: "1.8%" },
  { key: "contraste_1_3" as const, label: "1.3%" },
  { key: "contraste_0_9" as const, label: "0.9%" },
];

const NIVELES_MASAS = [
  { key: "masa_1" as const, label: "8 mm" },
  { key: "masa_2" as const, label: "6 mm" },
  { key: "masa_3" as const, label: "4 mm" },
  { key: "masa_4" as const, label: "2 mm" },
];

const POSICIONES_ESFERA = [
  { value: "Centro", label: "Centro — < 1.5°" },
  { value: "Primer circulo", label: "Primer circulo — < 3°" },
  { value: "Segundo circulo", label: "Segundo circulo — < 3°" },
  { value: "Fuera del circulo externo", label: "Fuera del circulo externo — > 3°" },
] as const;

// ─── Main Page ───

function GrupoEModuloInterno({ visitaId: id }: { visitaId: string }) {
  const visitaId = id;
  const { isReady } = useDb();
  const { puedeSembrar } = usePermisoPruebas(visitaId);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualPrueba, setManualPrueba] = useState<string | undefined>();
  // Campos de mA / t / mAs de la 2.16 editados en esta sesión (más reciente
  // primero): decide cuál marcar como desactualizado si dejan de cuadrar.
  const [editadosTecnicaMtf, setEditadosTecnicaMtf] = useState<CampoTecnica[]>([]);
  const pruebasManual = getManualGrupo("E");
  // Indicador liviano de "guardado" para la tabla de uniformidad de
  // detectores — ver useRowSavedFlash.
  const { isSaved, flash } = useRowSavedFlash();

  // ─── Live data ───
  const data = useLiveQuery(async () => {
    if (!isReady || !visitaId) return null;
    const visita = await db.visitas.get(visitaId);
    if (!visita) return null;

    const [
      colimacion,
      uniformidadDet,
      resolucion,
      bajoContraste,
      mtf,
      evidencias,
      equipoBase,
      equipo,
    ] = await Promise.all([
      db.conv_colimacion.where("visita_id").equals(visitaId).first(),
      db.conv_uniformidad_detector
        .where("visita_id")
        .equals(visitaId)
        .filter((r) => !r.deleted_at)
        .sortBy("item_numero"),
      db.conv_resolucion.where("visita_id").equals(visitaId).first(),
      db.conv_bajo_contraste.where("visita_id").equals(visitaId).first(),
      db.conv_mtf.where("visita_id").equals(visitaId).first(),
      db.conv_evidencias
        .where("visita_id")
        .equals(visitaId)
        .filter((r) => !r.deleted_at)
        .toArray(),
      obtenerValoresBaseEquipo(visita.equipo_id),
      visita.equipo_id ? db.equipos.get(visita.equipo_id) : undefined,
    ]);

    return {
      visita,
      colimacion,
      uniformidadDet,
      resolucion,
      bajoContraste,
      mtf,
      evidencias,
      equipoBase,
      equipo,
    };
  }, [isReady, visitaId]);

  // ─── Initialize singletons ───
  // Guard síncrono por tabla: la consulta combinada se reejecuta cada vez que
  // cualquiera de las 6 tablas cambia (incluida la que escribe este mismo
  // efecto), pudiendo reinvocarlo antes de que un insert previo se refleje
  // en `data` y duplicar filas. Un ref por singleton evita el doble insert.
  const colimacionInsertadaRef = useRef<string | null>(null);
  const resolucionInsertadaRef = useRef<string | null>(null);
  const bajoContrasteInsertadoRef = useRef<string | null>(null);
  const mtfInsertadoRef = useRef<string | null>(null);
  // Id = visitaId y marca de semilla (#275): nunca pisa la fila del servidor.
  useEffect(() => {
    if (!puedeSembrar || !data) return;
    const now = new Date().toISOString();
    if (!data.colimacion && colimacionInsertadaRef.current !== visitaId) {
      colimacionInsertadaRef.current = visitaId;
      void sembrarPorDefecto(
        "conv_colimacion",
        [{ visita_id: visitaId, sid_cm: 100, tecnica_kv: 75, creado_en: now }],
        { etiqueta: "grupo-e:sembrar" }
      );
    }
    if (!data.resolucion && resolucionInsertadaRef.current !== visitaId) {
      resolucionInsertadaRef.current = visitaId;
      void sembrarPorDefecto(
        "conv_resolucion",
        [{ visita_id: visitaId, sid_cm: 100, tecnica_kv: 75, creado_en: now }],
        { etiqueta: "grupo-e:sembrar" }
      );
    }
    if (!data.bajoContraste && bajoContrasteInsertadoRef.current !== visitaId) {
      bajoContrasteInsertadoRef.current = visitaId;
      void sembrarPorDefecto(
        "conv_bajo_contraste",
        [{ visita_id: visitaId, sid_cm: 100, tecnica_kv: 75, creado_en: now }],
        { etiqueta: "grupo-e:sembrar" }
      );
    }
    if (!data.mtf && mtfInsertadoRef.current !== visitaId) {
      mtfInsertadoRef.current = visitaId;
      void sembrarPorDefecto(
        "conv_mtf",
        [{ visita_id: visitaId, distancia_foco_sensor_cm: 150, tecnica_kv: 70, creado_en: now }],
        { etiqueta: "grupo-e:sembrar" }
      );
    }
  }, [data, visitaId, puedeSembrar]);

  // ─── Save helpers ───
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function updateColimacion(fields: Record<string, unknown>) {
    if (!data?.colimacion?.id) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      updateAndSync("conv_colimacion", data.colimacion!.id!, fields);
    }, 600);
  }

  function updateResolucion(fields: Record<string, unknown>) {
    if (!data?.resolucion?.id) return;
    updateAndSync("conv_resolucion", data.resolucion.id, fields);
  }

  function updateBajoContraste(fields: Record<string, unknown>) {
    if (!data?.bajoContraste?.id) return;
    updateAndSync("conv_bajo_contraste", data.bajoContraste.id, fields);
  }

  function updateMtf(fields: Record<string, unknown>) {
    if (!data?.mtf?.id) return;
    updateAndSync("conv_mtf", data.mtf.id, fields);
    upsertValoresBaseEquipo(
      data.visita.equipo_id,
      extraerValoresBaseParaEquipo(fields, CAMPOS_BASE_MTF)
    );
  }

  // Precarga desde el equipo (#110): una sola vez por visita, solo los
  // campos de MTF que la visita todavía no tiene y el equipo sí.
  const precargaMtfHechaRef = useRef<string | null>(null);
  useEffect(() => {
    if (!puedeSembrar || !data?.mtf || precargaMtfHechaRef.current === visitaId) return;
    const aPrecargar = calcularPrecarga(data.equipoBase, data.mtf, CAMPOS_BASE_MTF);
    if (!aPrecargar) return;
    precargaMtfHechaRef.current = visitaId;
    // Precarga automática del equipo: la semilla se conserva (no pisa lo medido).
    updateAndSync("conv_mtf", data.mtf.id!, aPrecargar, { conservarSemilla: true });
  }, [data, visitaId, puedeSembrar]);

  // Lock contra doble-disparo (doble click/tap): `data.uniformidadDet` puede
  // no reflejar el insert anterior todavía, y dos llamadas casi simultáneas
  // calcularían el mismo `item_numero` -- eso viola el UNIQUE remoto
  // (visita_id, item_numero) y el push queda atascado en "failed" (#119).
  const addUniformidadDetLock = useRef(false);
  async function addUniformidadDet() {
    if (addUniformidadDetLock.current) return;
    addUniformidadDetLock.current = true;
    const next = (data?.uniformidadDet?.length ?? 0) + 1;
    const newId = await db.conv_uniformidad_detector.add({
      id: randomUUID(),
      visita_id: visitaId,
      item_numero: next,
      creado_en: new Date().toISOString(),
      sync_status: "pending" as const,
      last_modified: new Date().toISOString(),
    });
    pushSingle("conv_uniformidad_detector", newId as string);
    addUniformidadDetLock.current = false;
  }

  async function updateUniformidadDet(id: string, fields: Record<string, unknown>) {
    await updateAndSync("conv_uniformidad_detector", id, fields);
  }

  async function removeUniformidadDet(id: string) {
    await deleteAndSync("conv_uniformidad_detector", id);
  }

  async function captureImage(pruebaCodigo: string, slot: string, file: File) {
    const blob = new Blob([await file.arrayBuffer()], { type: file.type });
    const now = new Date().toISOString();
    const existing = data?.evidencias?.find(
      (e) => e.prueba_codigo === pruebaCodigo && e.slot === slot
    );
    if (existing?.id) {
      // Reemplazo: re-marcar pending y limpiar url_storage para que el push
      // vuelva a subir el binario nuevo al bucket (#67).
      await db.conv_evidencias.update(existing.id, {
        blob_local: blob,
        url_storage: null,
        sync_status: "pending",
        last_modified: now,
      });
      pushSingle("conv_evidencias", existing.id);
    } else {
      const nuevoId = randomUUID();
      await db.conv_evidencias.add({
        id: nuevoId,
        visita_id: visitaId,
        prueba_codigo: pruebaCodigo,
        slot,
        blob_local: blob,
        fecha_captura: now,
        creado_en: now,
        sync_status: "pending" as const,
        last_modified: now,
      });
      pushSingle("conv_evidencias", nuevoId);
    }
  }

  async function removeImage(pruebaCodigo: string, slot: string) {
    const existing = data?.evidencias?.find(
      (e) => e.prueba_codigo === pruebaCodigo && e.slot === slot
    );
    if (existing?.id) await deleteAndSync("conv_evidencias", existing.id);
  }

  function getEvidencia(prueba: string, slot: string) {
    return data?.evidencias?.find((e) => e.prueba_codigo === prueba && e.slot === slot);
  }

  // ─── Cálculos colimación ───
  const colimacionResults = useMemo(() => {
    const c = data?.colimacion;
    if (!c) return null;
    const sid = num(c.sid_cm) || 100;
    const dirs = DIRECCIONES.map((d) => {
      const nominal = num(c[`${d.key}_nominal` as keyof typeof c]);
      const medido = num(c[`${d.key}_medido` as keyof typeof c]);
      const diff = Math.abs(medido - nominal);
      const varPct = (diff * 100) / sid;
      const concepto: "Conforme" | "No_conforme" = menor(varPct, 2) ? "Conforme" : "No_conforme";
      return { ...d, nominal, medido, diff, varPct, concepto };
    });
    const totalVar = dirs.reduce((s, d) => s + d.varPct, 0);
    const conceptoTotal: "Conforme" | "No_conforme" =
      dirs.every((d) => menor(d.varPct, 2)) && menor(totalVar, 4) ? "Conforme" : "No_conforme";

    const esfera = c.posicion_esfera;
    const perpConcepto: "Conforme" | "No_conforme" | null =
      esfera === "Centro" || esfera === "Primer circulo" || esfera === "Segundo circulo"
        ? "Conforme"
        : esfera === "Fuera del circulo externo"
          ? "No_conforme"
          : null;

    return { dirs, totalVar, conceptoTotal, perpConcepto };
  }, [data?.colimacion]);

  // ─── Cálculos uniformidad detector ───
  const uniformidadResults = useMemo(() => {
    return (data?.uniformidadDet ?? []).map((det) => {
      const calcOrientation = (suffix: "ac" | "ca") => {
        const center = num(det[`roi_0_vmp_${suffix}` as keyof typeof det]);
        if (!center) return { uniformidades: [] as number[], max: null as number | null };
        const uniformidades = [1, 2, 3, 4].map((i) => {
          const roi = num(det[`roi_${i}_vmp_${suffix}` as keyof typeof det]);
          return roi && center ? Math.abs((100 * (roi - center)) / center) : 0;
        });
        return { uniformidades, max: Math.max(...uniformidades) };
      };
      const ac = calcOrientation("ac");
      const ca = calcOrientation("ca");
      const maxGlobal =
        ac.max !== null && ca.max !== null ? Math.max(ac.max, ca.max) : (ac.max ?? ca.max);
      return { det, ac, ca, maxGlobal };
    });
  }, [data?.uniformidadDet]);

  // ─── Loading / Error ───
  if (!isReady || data === undefined) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Loader2 className="w-10 h-10 text-primary animate-spin" />
        <p className="text-slate-500 font-bold">Cargando modulo...</p>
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

  const colim = data.colimacion;
  const resol = data.resolucion;
  const bc = data.bajoContraste;
  const mtfData = data.mtf;
  const desactualizadoMtf = campoDesactualizado(
    leerTecnica(CAMPOS_TECNICA_MTF, mtfData ?? {}),
    editadosTecnicaMtf
  );

  return (
    <div className="space-y-6 pb-10">
      <EnlaceAccion
        href={`/dashboard/visitas/${id}`}
        onClick={() => irAModulo(id)}
        className="flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-primary"
      >
        <ArrowLeft className="w-4 h-4" /> Volver al workspace
      </EnlaceAccion>

      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-primary">
            Grupo E — Pruebas 2.3, 2.11, 2.12, 2.13, 2.16
          </p>
          <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Colimacion, Resolucion, Contraste y MTF
          </h2>
          <p className="text-slate-500 font-medium text-sm mt-1">
            Sistema de colimacion, uniformidad del detector, resolucion espacial, bajo contraste y
            funcion de transferencia de modulacion.
          </p>
        </div>
        <EnlaceAccion
          className="inline-flex items-center justify-center rounded-lg border border-input bg-background px-3 py-1.5 hover:bg-accent font-bold text-xs flex-shrink-0 gap-1.5"
          onClick={() => {
            setManualPrueba(undefined);
            setManualOpen(true);
          }}
        >
          <BookOpen className="w-4 h-4" />
          <span className="hidden sm:inline">Ver manual</span>
        </EnlaceAccion>
      </div>

      {/* ═══════════════════════════════════════════
          PRUEBA 2.3 — COLIMACIÓN
          ═══════════════════════════════════════════ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader
            step="Prueba 2.3"
            title="Sistema de colimacion y perpendicularidad"
            icon={Target}
          >
            Coincidencia del campo luminoso con el campo de radiacion. Tolerancia: &lt; 2% por lado,
            &lt; 4% total.
          </StepHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ImageSlot
              label="Montaje experimental colimacion"
              evidencia={getEvidencia("2.3", "montaje_colimacion")}
              onCapture={(file) => captureImage("2.3", "montaje_colimacion", file)}
              onRemove={() => removeImage("2.3", "montaje_colimacion")}
            />
            <ImageSlot
              label="Imagen del patron de prueba (radiografia)"
              evidencia={getEvidencia("2.3", "patron_colimacion")}
              onCapture={(file) => captureImage("2.3", "patron_colimacion", file)}
              onRemove={() => removeImage("2.3", "patron_colimacion")}
            />
          </div>

          <CollapsibleSection title="Tecnica y distancia">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <SetupField
                label="SID (cm)"
                defaultValue={colim?.sid_cm ?? 100}
                onSave={(v) => updateColimacion({ sid_cm: v ? parseDecimal(v) : 100 })}
              />
              {[
                ["tecnica_kv", "kVp"],
                ["tecnica_ma", "mA"],
                ["tecnica_mas", "mAs"],
              ].map(([field, label]) => (
                <SetupField
                  key={field}
                  label={label}
                  step="0.01"
                  defaultValue={
                    ((colim as Record<string, unknown> | undefined)?.[field] as string) ?? ""
                  }
                  onSave={(v) => updateColimacion({ [field]: v ? parseDecimal(v) : undefined })}
                />
              ))}
            </div>
          </CollapsibleSection>

          {/* Nominal / Medido por dirección */}
          <CollapsibleSection title="Mediciones por direccion">
            <div className="space-y-3">
              {DIRECCIONES.map((d) => (
                <div key={d.key} className="grid grid-cols-3 gap-2 items-end">
                  <div className="text-xs font-medium text-primary">{d.label}</div>
                  <SetupField
                    label="Nominal (cm)"
                    step="0.1"
                    className="rounded-lg h-8 text-xs font-medium"
                    defaultValue={
                      ((colim as Record<string, unknown> | undefined)?.[
                        `${d.key}_nominal`
                      ] as string) ?? ""
                    }
                    placeholder="—"
                    onSave={(v) =>
                      updateColimacion({ [`${d.key}_nominal`]: v ? parseDecimal(v) : undefined })
                    }
                  />
                  <SetupField
                    label="Medido (cm)"
                    step="0.1"
                    className="rounded-lg h-8 text-xs font-medium border-blue-200 bg-blue-50/50"
                    defaultValue={
                      ((colim as Record<string, unknown> | undefined)?.[
                        `${d.key}_medido`
                      ] as string) ?? ""
                    }
                    placeholder="—"
                    onSave={(v) =>
                      updateColimacion({ [`${d.key}_medido`]: v ? parseDecimal(v) : undefined })
                    }
                  />
                </div>
              ))}
            </div>
          </CollapsibleSection>

          {/* Resultados colimación */}
          {colimacionResults && (
            <CollapsibleSection title="Resultados colimacion">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200">
                      {["Direccion", "Nominal", "Medido", "Dif (cm)", "Var %", "Tol", ""].map(
                        (h) => (
                          <th
                            key={h}
                            className="text-xs font-medium text-slate-400 text-left py-1.5 px-1.5"
                          >
                            {h}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {colimacionResults.dirs.map((d) => (
                      <tr key={d.key} className="border-b border-slate-100">
                        <td className="py-1.5 px-1.5 font-medium text-slate-700">{d.label}</td>
                        <td className="py-1.5 px-1.5 font-mono">{d.nominal || "—"}</td>
                        <td className="py-1.5 px-1.5 font-mono">{d.medido || "—"}</td>
                        <td className="py-1.5 px-1.5 font-mono">{d.diff.toFixed(1)}</td>
                        <td className="py-1.5 px-1.5 font-mono font-bold">
                          {d.varPct.toFixed(1)}%
                        </td>
                        <td className="py-1.5 px-1.5 text-slate-400">&lt; 2%</td>
                        <td className="py-1.5 px-1.5">
                          <ConceptoBadge concepto={d.concepto} />
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-slate-200">
                      <td className="py-1.5 px-1.5 font-medium text-slate-700" colSpan={4}>
                        Total
                      </td>
                      <td className="py-1.5 px-1.5 font-mono font-medium">
                        {colimacionResults.totalVar.toFixed(1)}%
                      </td>
                      <td className="py-1.5 px-1.5 text-slate-400">&lt; 4%</td>
                      <td className="py-1.5 px-1.5">
                        <ConceptoBadge concepto={colimacionResults.conceptoTotal} />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </CollapsibleSection>
          )}

          {/* Perpendicularidad */}
          <CollapsibleSection title="Perpendicularidad del rayo central">
            <Tip>Selecciona donde se ubico la esfera en la imagen del patron de colimacion.</Tip>
            <select
              className="w-full rounded-lg border border-slate-200 h-9 text-xs font-medium px-3 bg-white"
              value={colim?.posicion_esfera ?? ""}
              onChange={(e) => updateColimacion({ posicion_esfera: e.target.value || undefined })}
            >
              <option value="">Seleccionar posicion</option>
              {POSICIONES_ESFERA.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            {colimacionResults?.perpConcepto && (
              <div className="flex items-center justify-between mt-2">
                <span className="text-xs font-medium text-slate-600">
                  Concepto perpendicularidad
                </span>
                <ConceptoBadge concepto={colimacionResults.perpConcepto} />
              </div>
            )}
          </CollapsibleSection>
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════
          PRUEBA 2.11 — UNIFORMIDAD DETECTOR
          ═══════════════════════════════════════════ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader
            step="Prueba 2.11"
            title="Uniformidad y artefactos del detector"
            icon={Target}
          >
            Analisis de ROIs en imagenes DICOM a 0° y 180°. Se repite por cada chasis CR o DR.
          </StepHeader>

          <Alert>Poner el lado mas largo del detector en orientacion anodo-catodo.</Alert>
          <Alert>Hacer esta prueba ANTES que el resto o dejar reposar el detector 30 min.</Alert>
          <Alert>Poner filtro de cobre a la salida del tubo. Colimar para cubrir el cobre.</Alert>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ImageSlot
              label="Imagen DICOM 0°"
              evidencia={getEvidencia("2.11", "dicom_0")}
              onCapture={(f) => captureImage("2.11", "dicom_0", f)}
              onRemove={() => removeImage("2.11", "dicom_0")}
            />
            <ImageSlot
              label="Imagen DICOM 180°"
              evidencia={getEvidencia("2.11", "dicom_180")}
              onCapture={(f) => captureImage("2.11", "dicom_180", f)}
              onRemove={() => removeImage("2.11", "dicom_180")}
            />
          </div>

          {uniformidadResults.map((ur, idx) => (
            <CollapsibleSection
              key={ur.det.id}
              title={`Detector ${idx + 1}${ur.det.serie_detector ? ` — ${ur.det.serie_detector}` : ""}`}
            >
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                    Serie del detector
                    {ur.det.id && isSaved(ur.det.id) && (
                      <Check className="w-3 h-3 text-emerald-500" />
                    )}
                  </label>
                  <Input
                    className="rounded-lg h-8 text-xs font-medium"
                    placeholder="Serie del detector"
                    defaultValue={ur.det.serie_detector ?? ""}
                    onBlur={(e) => {
                      if (!ur.det.id) return;
                      updateUniformidadDet(ur.det.id, {
                        serie_detector: e.target.value || undefined,
                      });
                      flash(ur.det.id);
                    }}
                  />
                </div>

                {/* Tolerancia — solo lectura: la define el sistema de adquisicion del
                    equipo (tolerancia211Default), no el tecnico. */}
                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-slate-400 whitespace-nowrap">
                    Tolerancia (%)
                  </label>
                  <span className="rounded-lg h-7 px-2.5 inline-flex items-center text-xs font-bold text-slate-600 bg-slate-100">
                    {ur.det.tolerancia_pct ??
                      tolerancia211Default(data?.equipo?.sistema_adquisicion)}
                    %
                  </span>
                </div>

                <RoiDiagrama />

                {(["ac", "ca"] as const).map((orient) => (
                  <div key={orient} className="space-y-2">
                    <p className="text-xs font-medium text-slate-500">
                      {orient === "ac" ? "0° (Anodo-Catodo)" : "180° (Catodo-Anodo)"}
                    </p>
                    <div className="grid grid-cols-5 gap-2">
                      {[0, 1, 2, 3, 4].map((i) => {
                        const vmpField = `roi_${i}_vmp_${orient}` as keyof typeof ur.det;
                        const desvField = `roi_${i}_desv_${orient}` as keyof typeof ur.det;
                        return (
                          <div key={i} className="space-y-1">
                            <label className="text-xs font-medium text-slate-400">
                              {`ROI${i + 1}`}
                            </label>
                            <Input
                              type="number"
                              step="0.1"
                              className="rounded-lg h-7 text-xs font-medium border-blue-200 bg-blue-50/50"
                              defaultValue={(ur.det[vmpField] as number) ?? ""}
                              placeholder="VMP"
                              onBlur={(e) => {
                                if (!ur.det.id) return;
                                updateUniformidadDet(ur.det.id, {
                                  [vmpField]: e.target.value
                                    ? parseDecimal(e.target.value)
                                    : undefined,
                                });
                                flash(ur.det.id);
                              }}
                            />
                            <Input
                              type="number"
                              step="0.1"
                              className="rounded-lg h-7 text-xs font-medium border-slate-200"
                              defaultValue={(ur.det[desvField] as number) ?? ""}
                              placeholder="Desv."
                              onBlur={(e) => {
                                if (!ur.det.id) return;
                                updateUniformidadDet(ur.det.id, {
                                  [desvField]: e.target.value
                                    ? parseDecimal(e.target.value)
                                    : undefined,
                                });
                                flash(ur.det.id);
                              }}
                            />
                          </div>
                        );
                      })}
                    </div>
                    {(orient === "ac" ? ur.ac : ur.ca).max !== null && (
                      <p className="text-xs text-slate-500">
                        Uniformidad max:{" "}
                        <span className="font-medium text-slate-800">
                          {(orient === "ac" ? ur.ac : ur.ca).max?.toFixed(1)}%
                        </span>
                      </p>
                    )}
                  </div>
                ))}

                {/* Artefactos */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="rounded"
                      checked={ur.det.pixeles_defectuosos ?? false}
                      onChange={(e) =>
                        ur.det.id &&
                        updateUniformidadDet(ur.det.id, { pixeles_defectuosos: e.target.checked })
                      }
                    />
                    <span className="text-xs text-slate-600">Pixeles defectuosos</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="rounded"
                      checked={ur.det.artefactos ?? false}
                      onChange={(e) =>
                        ur.det.id &&
                        updateUniformidadDet(ur.det.id, { artefactos: e.target.checked })
                      }
                    />
                    <span className="text-xs text-slate-600">Artefactos visibles</span>
                  </div>
                </div>

                {ur.maxGlobal !== null &&
                  (() => {
                    const tolerancia =
                      ur.det.tolerancia_pct ??
                      tolerancia211Default(data?.equipo?.sistema_adquisicion);
                    const conforme =
                      menorOIgual(ur.maxGlobal, tolerancia) &&
                      !ur.det.pixeles_defectuosos &&
                      !ur.det.artefactos;
                    return (
                      <div
                        className={`flex items-center justify-between p-2 rounded-lg ${conforme ? "bg-green-50" : "bg-red-50"}`}
                      >
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs font-bold text-slate-700">
                            Uniformidad max global
                          </span>
                          <span
                            className={`text-xs font-medium ${conforme ? "text-green-700" : "text-red-600"}`}
                          >
                            {conforme ? "FAVORABLE" : "NO FAVORABLE"}
                          </span>
                        </div>
                        <span
                          className={`text-xs font-medium ${conforme ? "text-green-700" : "text-red-600"}`}
                        >
                          {ur.maxGlobal.toFixed(1)}%
                        </span>
                      </div>
                    );
                  })()}

                <button
                  type="button"
                  onClick={() => ur.det.id && removeUniformidadDet(ur.det.id)}
                  className="text-xs text-red-400 hover:text-red-600 font-bold"
                >
                  Eliminar detector
                </button>
              </div>
            </CollapsibleSection>
          ))}

          <Button
            variant="outline"
            className="w-full rounded-lg border-dashed border-2 h-10 font-bold text-sm"
            onClick={addUniformidadDet}
          >
            <Plus className="w-4 h-4 mr-2" /> Agregar detector / chasis
          </Button>
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════
          PRUEBA 2.12 — RESOLUCIÓN ALTO CONTRASTE
          ═══════════════════════════════════════════ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader
            step="Prueba 2.12"
            title="Resolucion espacial de alto contraste"
            icon={Target}
          >
            Identifica el grupo de barras mas fino visible en el patron de resolucion.
          </StepHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ImageSlot
              label="Foto montaje experimental"
              evidencia={getEvidencia("2.12", "montaje_resolucion")}
              onCapture={(f) => captureImage("2.12", "montaje_resolucion", f)}
              onRemove={() => removeImage("2.12", "montaje_resolucion")}
            />
            <ImageSlot
              label="Radiografía del patrón de resolución"
              evidencia={getEvidencia("2.12", "dicom_resolucion")}
              onCapture={(f) => captureImage("2.12", "dicom_resolucion", f)}
              onRemove={() => removeImage("2.12", "dicom_resolucion")}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <SetupField
              label="SID (cm)"
              defaultValue={resol?.sid_cm ?? 100}
              onSave={(v) => updateResolucion({ sid_cm: v ? parseDecimal(v) : 100 })}
            />
            <SetupField
              label="kVp"
              defaultValue={resol?.tecnica_kv ?? 75}
              onSave={(v) => updateResolucion({ tecnica_kv: v ? parseDecimal(v) : undefined })}
            />
            <SetupField
              label="mAs"
              defaultValue={resol?.tecnica_mas ?? ""}
              onSave={(v) => updateResolucion({ tecnica_mas: v ? parseDecimal(v) : undefined })}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-400">pl/mm visibles</label>
            <select
              className="w-full rounded-lg h-9 text-sm font-medium border border-blue-200 bg-blue-50/50 px-3 focus:outline-none focus:ring-2 focus:ring-primary"
              value={resol?.pares_lineas_plmm ?? ""}
              onChange={(e) =>
                updateResolucion({
                  pares_lineas_plmm: e.target.value ? parseDecimal(e.target.value) : undefined,
                })
              }
            >
              <option value="">— Seleccionar —</option>
              {[
                5.0, 4.6, 4.3, 4.0, 3.9, 3.7, 3.4, 3.1, 2.8, 2.5, 2.4, 2.3, 2.0, 1.8, 1.6, 1.4, 1.2,
                1.0, 0.9, 0.8, 0.7, 0.6,
              ].map((v) => (
                <option key={v} value={v}>
                  {v.toFixed(1)} pl/mm
                </option>
              ))}
            </select>
          </div>

          {resol?.pares_lineas_plmm != null &&
            (() => {
              const conforme = mayorOIgual(resol.pares_lineas_plmm, 2.4);
              return (
                <div
                  className={`flex items-center justify-between p-2 rounded-lg ${conforme ? "bg-green-50" : "bg-red-50"}`}
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-bold text-slate-700">Resolución espacial</span>
                    <span
                      className={`text-xs font-medium ${conforme ? "text-green-700" : "text-red-600"}`}
                    >
                      {conforme ? "FAVORABLE" : "NO FAVORABLE"}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-medium ${conforme ? "text-green-700" : "text-red-600"}`}
                  >
                    {resol.pares_lineas_plmm.toFixed(1)} pl/mm
                  </span>
                </div>
              );
            })()}
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════
          PRUEBA 2.13 — BAJO CONTRASTE
          ═══════════════════════════════════════════ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader
            step="Prueba 2.13"
            title="Umbral de sensibilidad a bajo contraste"
            icon={Target}
          >
            Marca los niveles de contraste visibles en la imagen del phantom.
          </StepHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ImageSlot
              label="Foto montaje experimental"
              evidencia={getEvidencia("2.13", "montaje_experimental_bajo_contraste")}
              onCapture={(f) => captureImage("2.13", "montaje_experimental_bajo_contraste", f)}
              onRemove={() => removeImage("2.13", "montaje_experimental_bajo_contraste")}
            />
            {/* El slot del patrón conserva su nombre histórico (`montaje_bajo_contraste`). */}
            <ImageSlot
              label="Patrón de bajo contraste"
              evidencia={getEvidencia("2.13", "montaje_bajo_contraste")}
              onCapture={(f) => captureImage("2.13", "montaje_bajo_contraste", f)}
              onRemove={() => removeImage("2.13", "montaje_bajo_contraste")}
            />
          </div>

          {(() => {
            const formato = bc?.formato ?? "contraste";
            const niveles = formato === "masas" ? NIVELES_MASAS : NIVELES_CONTRASTE;
            return (
              <>
                <div className="inline-flex rounded-lg border border-slate-200 p-1 bg-slate-50">
                  {(
                    [
                      { value: "contraste" as const, label: "% Contraste" },
                      { value: "masas" as const, label: "Masas (mm)" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => updateBajoContraste({ formato: opt.value })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                        formato === opt.value
                          ? "bg-white text-primary shadow-sm"
                          : "text-slate-400 hover:text-slate-600"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {niveles.map((nc) => {
                    const checked = bc?.[nc.key] ?? false;
                    return (
                      <button
                        key={nc.key}
                        type="button"
                        onClick={() => updateBajoContraste({ [nc.key]: !checked })}
                        className={`p-3 rounded-lg border-2 text-center transition-all ${
                          checked
                            ? "border-emerald-400 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-white text-slate-400 hover:border-slate-300"
                        }`}
                      >
                        <p className="text-xs font-medium">{nc.label}</p>
                        <p className="text-xs mt-0.5">{checked ? "Visible" : "No visible"}</p>
                      </button>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════
          PRUEBA 2.16 — MTF
          ═══════════════════════════════════════════ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader
            step="Prueba 2.16"
            title="Funcion de transferencia de modulacion (MTF)"
            icon={Target}
          >
            Analisis MTF con ImageJ. Registra los valores MTF50 y MTF20 horizontal y vertical.
          </StepHeader>

          <Alert>Quitar el filtro de cobre para esta prueba.</Alert>

          <ImageSlot
            label="Imagen DICOM para MTF"
            evidencia={getEvidencia("2.16", "dicom_mtf")}
            onCapture={(f) => captureImage("2.16", "dicom_mtf", f)}
            onRemove={() => removeImage("2.16", "dicom_mtf")}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <ImageSlot
              label="Curva MTF Horizontal"
              evidencia={getEvidencia("2.16", "curva_mtf_horizontal")}
              onCapture={(f) => captureImage("2.16", "curva_mtf_horizontal", f)}
              onRemove={() => removeImage("2.16", "curva_mtf_horizontal")}
            />
            <ImageSlot
              label="Curva MTF Vertical"
              evidencia={getEvidencia("2.16", "curva_mtf_vertical")}
              onCapture={(f) => captureImage("2.16", "curva_mtf_vertical", f)}
              onRemove={() => removeImage("2.16", "curva_mtf_vertical")}
            />
          </div>

          <CollapsibleSection title="Tecnica y parametros">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  ["distancia_foco_sensor_cm", "Foco-sensor (cm)"],
                  ["tecnica_kv", "kVp"],
                  ["tecnica_ma", "mA"],
                  ["tecnica_tiempo_s", "Tiempo (s)"],
                  ["tecnica_mas", "mAs"],
                  ["pixel_size_mm", "Pixel size (mm)"],
                ] as const
              ).map(([field, label]) => {
                const campo = campoDeColumna(CAMPOS_TECNICA_MTF, field);
                return (
                  <SetupField
                    // El valor en la key remonta el input (no controlado) cuando
                    // mA × t = mAs completa o recalcula el campo.
                    key={`${field}-${mtfData?.[field] ?? ""}`}
                    label={label}
                    step="0.01"
                    defaultValue={mtfData?.[field] ?? ""}
                    labelExtra={
                      campo && campo === desactualizadoMtf ? (
                        <BotonRecalcular
                          onClick={() => {
                            const valor = recalcularCampo(
                              leerTecnica(CAMPOS_TECNICA_MTF, mtfData ?? {}),
                              campo
                            );
                            if (valor != null) updateMtf({ [field]: valor });
                          }}
                        />
                      ) : undefined
                    }
                    onSave={(v) => {
                      const val = v ? parseDecimal(v) : undefined;
                      if (field === "pixel_size_mm") {
                        // Nyquist se deriva del píxel: se guarda junto para el informe.
                        updateMtf({ pixel_size_mm: val, nyquist_lpmm: nyquistDesdePixel(val) });
                        return;
                      }
                      if (campo && val !== mtfData?.[field])
                        setEditadosTecnicaMtf((h) => registrarEdicion(h, campo));
                      updateMtf({
                        [field]: val,
                        ...patchTecnica(CAMPOS_TECNICA_MTF, { ...mtfData, [field]: val }),
                      });
                    }}
                  />
                );
              })}
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400">Nyquist (lp/mm)</label>
                <Input
                  readOnly
                  tabIndex={-1}
                  title="Calculado: 1 / (2 × pixel size)"
                  className="rounded-lg h-9 text-sm font-medium bg-slate-50 text-slate-600"
                  value={formatDecimal(
                    nyquistDesdePixel(mtfData?.pixel_size_mm) ?? mtfData?.nyquist_lpmm,
                    2,
                    ""
                  )}
                />
              </div>
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Valores MTF medidos">
            <div className="grid grid-cols-2 gap-3">
              {[
                ["mtf50_horizontal", "MTF50 Horizontal (lp/mm)"],
                ["mtf20_horizontal", "MTF20 Horizontal (lp/mm)"],
                ["mtf50_vertical", "MTF50 Vertical (lp/mm)"],
                ["mtf20_vertical", "MTF20 Vertical (lp/mm)"],
              ].map(([field, label]) => (
                <SetupField
                  key={field}
                  label={label}
                  step="0.01"
                  className="rounded-lg h-9 text-sm font-medium border-blue-200 bg-blue-50/50"
                  defaultValue={
                    ((mtfData as Record<string, unknown> | undefined)?.[field] as string) ?? ""
                  }
                  placeholder="—"
                  onSave={(v) => updateMtf({ [field]: v ? parseDecimal(v) : undefined })}
                />
              ))}
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Valores base (referencia)" defaultOpen={false}>
            <Tip>Valores de la visita anterior. Si es primera visita, dejar vacios.</Tip>
            <div className="grid grid-cols-2 gap-3">
              {[
                ["mtf50_base_horizontal", "MTF50 Base Horiz."],
                ["mtf20_base_horizontal", "MTF20 Base Horiz."],
                ["mtf50_base_vertical", "MTF50 Base Vert."],
                ["mtf20_base_vertical", "MTF20 Base Vert."],
              ].map(([field, label]) => (
                <SetupField
                  key={field}
                  label={label}
                  step="0.01"
                  defaultValue={
                    ((mtfData as Record<string, unknown> | undefined)?.[field] as string) ?? ""
                  }
                  placeholder="—"
                  onSave={(v) => updateMtf({ [field]: v ? parseDecimal(v) : undefined })}
                />
              ))}
            </div>
          </CollapsibleSection>
        </CardContent>
      </Card>

      <ManualDrawer
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        pruebas={pruebasManual}
        pruebaCodigo={manualPrueba}
      />
    </div>
  );
}

/** Solo el técnico asignado edita las pruebas; el resto las ve en solo lectura. */
export function GrupoEModulo({ visitaId }: { visitaId: string }) {
  return (
    <SoloTecnicoAsignado
      visitaId={visitaId}
      tablas={["conv_colimacion", "conv_resolucion", "conv_bajo_contraste", "conv_mtf"]}
    >
      <GrupoEModuloInterno visitaId={visitaId} />
    </SoloTecnicoAsignado>
  );
}
