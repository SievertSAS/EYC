"use client";

import { EnlaceAccion } from "./compartido/enlace-accion";
import { useState, useRef, useEffect, useMemo } from "react";
import { randomUUID } from "@/lib/uuid";
import { parseDecimal } from "@/lib/decimal";
import {
  campoDesactualizado,
  leerTecnica,
  patchTecnica,
  recalcularCampo,
  registrarEdicion,
  type CampoTecnica,
} from "@/lib/tecnica-exposicion";
import { ConRecalcular } from "@/components/visita-modulos/boton-recalcular";
import type { ConvRaysafeMedicion } from "@/lib/equipos/convencional/db/types";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { useDb } from "@/components/db-provider";
import {
  SoloTecnicoAsignado,
  usePermisoPruebas,
} from "@/components/visita-modulos/compartido/permiso-pruebas";
import { deleteAndSync, pushSingle, updateAndSync } from "@/lib/supabase/sync-engine";
import {
  obtenerValoresBaseEquipo,
  upsertValoresBaseEquipo,
} from "@/lib/equipos/convencional/equipo-valores-base-sync";
import { campoDosisBasePorPrograma } from "@/lib/equipos/convencional/valores-base-equipo";
import {
  LABEL_UNIDAD_KERMA,
  LABEL_UNIDAD_DAP,
  DAP_NO_APLICA,
} from "@/lib/equipos/convencional/unidades-raysafe";
import {
  calcularResultado24,
  calcularResultado25,
  calcularResultado26,
  calcularResultado27,
  calcularResultado221,
  calcularResultado28,
  exactitudTiempoAplica,
  MOTIVO_NO_APLICA_EXACTITUD_TIEMPO,
} from "@/lib/equipos/convencional/evaluacion";
import {
  ArrowLeft,
  Check,
  Zap,
  Trash2,
  Loader2,
  AlertCircle,
  Lightbulb,
  FileSpreadsheet,
  Camera,
  ChevronDown,
  ChevronUp,
  BookOpen,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import {
  parseRaysafeFile,
  parseRaysafeXlsx,
  type RaysafeRow,
} from "@/lib/equipos/convencional/raysafe-parser";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { irAModulo } from "@/lib/modulo-nav";
import { ManualDrawer } from "@/components/manual-drawer";
import { getManualGrupo } from "@/lib/equipos/convencional/manual";
import { SetupField } from "@/components/visita-modulos/setup-field";
import { useRowSavedFlash } from "@/hooks/use-row-saved";
import { useImagenSrc } from "@/hooks/use-imagen-src";

// ─── Constants ───

/** Estructura de los 8 grupos de disparos principales */
const GRUPOS_DISPAROS = [
  { grupo: 1, kv: 60, mas: 10, repeticiones: 3, para: "Tiempo, kVp, CHR" },
  { grupo: 2, kv: 80, mas: 5, repeticiones: 3, para: "Tiempo, kVp, CHR, Rendimiento" },
  { grupo: 3, kv: 80, mas: 10, repeticiones: 3, para: "Rendimiento (repetibilidad)" },
  { grupo: 4, kv: 80, mas: null, repeticiones: 3, para: "Rendimiento (linealidad)" },
  { grupo: 5, kv: 80, mas: null, repeticiones: 3, para: "Rendimiento (linealidad)" },
  { grupo: 6, kv: 90, mas: 10, repeticiones: 3, para: "Tiempo, kVp, CHR, Rendimiento" },
  { grupo: 7, kv: 80, mas: 10, repeticiones: 1, para: "Dosis receptor (referencia)" },
  { grupo: 8, kv: 80, mas: 10, repeticiones: 1, para: "Dosis receptor (referencia)" },
];

/**
 * Grupos donde los disparos comparten la MISMA técnica nominal: el primer
 * disparo es editable y los demás se igualan a él (espejo bloqueado).
 * Aplica a todos los grupos con más de una repetición (1–6).
 */
const GRUPOS_ESPEJO = new Set(
  GRUPOS_DISPAROS.filter((g) => g.repeticiones > 1).map((g) => g.grupo)
);

type CampoNominal = "kv_nominal" | "ma_nominal" | "tiempo_nominal_s" | "mas_nominal";

/** Columnas de la técnica nominal que cumplen mA × t = mAs */
const CAMPOS_TECNICA_NOMINAL = {
  ma: "ma_nominal",
  t: "tiempo_nominal_s",
  mas: "mas_nominal",
} as const;

const CAMPO_TECNICA_POR_NOMINAL: Partial<Record<CampoNominal, CampoTecnica>> = {
  ma_nominal: "ma",
  tiempo_nominal_s: "t",
  mas_nominal: "mas",
};

const PROGRAMAS_CLINICOS = ["Extremidad", "Tórax AP", "Columna AP"];

const SLOTS_IMAGEN = [
  { slot: "montaje_raysafe", label: "Fotografía del montaje con sensor RaySafe" },
  { slot: "montaje_rejilla", label: "Fotografía del montaje con rejilla" },
];

// ─── UI Components ───

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 p-3 bg-amber-50 rounded-lg border border-amber-200 text-xs text-amber-800 font-medium">
      <AlertCircle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}

/** Celda de solo lectura: valores medidos (RaySafe) o técnica en espejo. */
function CeldaLectura({
  value,
  tono = "medido",
  widthClass,
}: {
  value?: number | null;
  tono?: "medido" | "espejo";
  widthClass: string;
}) {
  const estilos =
    tono === "medido"
      ? "bg-blue-50/50 border border-blue-100 text-slate-600"
      : "bg-slate-50 border border-slate-100 text-slate-400";
  return (
    <div
      className={`h-7 flex items-center px-2 rounded-lg text-xs font-medium ${estilos} ${widthClass}`}
    >
      {value == null ? "—" : value.toLocaleString("es-CO", { maximumFractionDigits: 4 })}
    </div>
  );
}

/** Formatea un número con coma decimal (es-CO), o "—" si falta. */
function fmtNum(value: number | null | undefined, decimales = 2): string {
  if (value == null || Number.isNaN(value)) return "—";
  return value.toLocaleString("es-CO", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  });
}

/** Badge chico de concepto para los resultados auto-calculados en vivo. */
function ConceptoBadgeChico({ conforme }: { conforme: boolean | null | undefined }) {
  if (conforme == null) return <span className="text-xs text-slate-300 font-bold">—</span>;
  return conforme ? (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
      <CheckCircle2 className="w-3 h-3" /> OK
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 bg-red-50 px-2 py-0.5 rounded-md">
      <XCircle className="w-3 h-3" /> NC
    </span>
  );
}

/** Fila de resultado: etiqueta + valor calculado + badge de concepto. */
function FilaResultado({
  label,
  valor,
  conforme,
}: {
  label: string;
  valor: string;
  conforme: boolean | null | undefined;
}) {
  return (
    <div className="flex items-center justify-between py-1.5 border-b border-slate-100 last:border-none gap-3">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <div className="flex items-center gap-2 flex-shrink-0">
        <span className="text-xs font-mono font-bold text-slate-800 text-right">{valor}</span>
        <ConceptoBadgeChico conforme={conforme} />
      </div>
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

function RaysafeUploadCard({
  onImport,
}: {
  onImport: (
    result: Awaited<ReturnType<typeof parseRaysafeXlsx>> | { tipo: "tsv"; data: RaysafeRow[] }
  ) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [count, setCount] = useState(0);

  return (
    <div className="flex items-center justify-between gap-3 p-4 bg-slate-50 rounded-lg border border-slate-200">
      <div className="flex items-center gap-3">
        <FileSpreadsheet className="w-5 h-5 text-primary flex-shrink-0" />
        <div>
          <p className="text-xs font-medium text-slate-700">Importar datos RaySafe</p>
          <p className="text-xs text-slate-400 font-medium">
            Sube la plantilla Excel completa o un archivo TSV del sensor.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        {loaded && (
          <span className="flex items-center gap-1 text-xs font-bold text-emerald-600">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {count} filas
          </span>
        )}
        <a
          href="/plantillas/plantilla-raysafe.xlsx"
          download
          className="text-xs text-primary/70 underline underline-offset-2 hover:text-primary font-medium"
        >
          Descargar plantilla
        </a>
        <Button
          variant="outline"
          size="sm"
          className="rounded-lg font-bold text-xs gap-1.5 h-8"
          onClick={() => ref.current?.click()}
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          Cargar
        </Button>
        <input
          ref={ref}
          type="file"
          accept=".txt,.tsv,.csv,.xlsx,.xls"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.name.endsWith(".xlsx") || file.name.endsWith(".xls")) {
              const result = await parseRaysafeXlsx(file);
              const total =
                result.tipo === "plantilla"
                  ? result.data.principales.length +
                    result.data.conRejilla.length +
                    result.data.sinRejilla.length +
                    result.data.kerma.length
                  : result.data.length;
              if (total > 0) {
                onImport(result);
                setCount(total);
                setLoaded(true);
              }
            } else {
              const text = await file.text();
              const { parseRaysafeTsv } = await import("@/lib/equipos/convencional/raysafe-parser");
              const rows = parseRaysafeTsv(text);
              if (rows.length > 0) {
                onImport({ tipo: "tsv", data: rows });
                setCount(rows.length);
                setLoaded(true);
              }
            }
            e.target.value = "";
          }}
        />
      </div>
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

// ─── Main Page ───

function GrupoBModuloInterno({ visitaId: id }: { visitaId: string }) {
  const visitaId = id;
  const { isReady } = useDb();
  const { puedeSembrar } = usePermisoPruebas(visitaId);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualPrueba, setManualPrueba] = useState<string | undefined>();
  const [importVersion, setImportVersion] = useState(0);
  const pruebasGrupoB = getManualGrupo("B");
  // Indicador liviano de "guardado" para las filas de las 4 tablas de
  // disparos RaySafe — ver useRowSavedFlash.
  const { isSaved, flash } = useRowSavedFlash();

  const data = useLiveQuery(async () => {
    if (!isReady || !visitaId) return null;
    const visita = await db.visitas.get(visitaId);
    if (!visita) return null;

    const [setup, mediciones, evidencias, equipoBase, equipo] = await Promise.all([
      db.conv_raysafe_setup.where("visita_id").equals(visitaId).first(),
      db.conv_raysafe_mediciones.where("visita_id").equals(visitaId).sortBy("toma_numero"),
      db.conv_evidencias
        .where("visita_id")
        .equals(visitaId)
        .filter((r) => !r.deleted_at)
        .toArray(),
      obtenerValoresBaseEquipo(visita.equipo_id),
      visita.equipo_id ? db.equipos.get(visita.equipo_id) : undefined,
    ]);

    // #190: sin tiempo nominal en la consola, la exactitud de la 2.4 no aplica.
    const parametrosConsola = equipo?.parametros_consola ?? null;
    return { visita, setup, mediciones, evidencias, equipoBase, parametrosConsola };
  }, [isReady, visitaId]);

  // ─── Initialize setup ───
  // Guard síncrono: la consulta combinada (data) se reejecuta cada vez que
  // cualquiera de sus tablas cambia — incluida la que escribe el efecto
  // hermano de disparos. Eso puede reinvocar este efecto antes de que el
  // insert previo se refleje en `data`, duplicando filas. El ref evita un
  // segundo insert dentro del mismo montaje/visita.
  const setupInsertadoRef = useRef<string | null>(null);
  useEffect(() => {
    if (!puedeSembrar || !data || data.setup) return;
    if (setupInsertadoRef.current === visitaId) return;
    setupInsertadoRef.current = visitaId;
    db.conv_raysafe_setup.add({
      id: randomUUID(),
      visita_id: visitaId,
      distancia_foco_sensor_cm: 100,
      creado_en: new Date().toISOString(),
      sync_status: "pending" as const,
      last_modified: new Date().toISOString(),
    });
  }, [data, visitaId, puedeSembrar]);

  // ─── Initialize default shots ─── (mismo guard, ver arriba)
  const disparosInsertadosRef = useRef<string | null>(null);
  useEffect(() => {
    if (!puedeSembrar || !data || data.mediciones.length > 0) return;
    if (disparosInsertadosRef.current === visitaId) return;
    disparosInsertadosRef.current = visitaId;
    const now = new Date().toISOString();
    let toma = 1;
    const rows: import("@/lib/equipos/convencional/db/types").ConvRaysafeMedicion[] = [];

    // Grupos principales 1-8
    for (const g of GRUPOS_DISPAROS) {
      for (let r = 0; r < g.repeticiones; r++) {
        rows.push({
          id: randomUUID(),
          visita_id: visitaId,
          tipo_medicion: "principal",
          grupo_numero: g.grupo,
          toma_numero: toma++,
          kv_nominal: g.kv,
          mas_nominal: g.mas ?? undefined,
          creado_en: now,
        });
      }
    }

    // Con rejilla (3 programas)
    for (const prog of PROGRAMAS_CLINICOS) {
      rows.push({
        id: randomUUID(),
        visita_id: visitaId,
        tipo_medicion: "con_rejilla",
        toma_numero: toma++,
        programa_clinico: prog,
        creado_en: now,
      });
    }

    // Sin rejilla (3 programas)
    for (const prog of PROGRAMAS_CLINICOS) {
      rows.push({
        id: randomUUID(),
        visita_id: visitaId,
        tipo_medicion: "sin_rejilla",
        toma_numero: toma++,
        programa_clinico: prog,
        creado_en: now,
      });
    }

    // Kerma en aire (3 mediciones para prueba 2.8)
    for (const prog of PROGRAMAS_CLINICOS) {
      rows.push({
        id: randomUUID(),
        visita_id: visitaId,
        tipo_medicion: "kerma",
        toma_numero: toma++,
        programa_clinico: prog,
        creado_en: now,
      });
    }

    // Una por una (no bulkAdd): [visita_id+toma_numero] es único desde v22
    // del schema, así que si el sync ya trajo esta toma, `.add()` lanza y
    // se ignora en vez de crear un duplicado local.
    (async () => {
      for (const r of rows) {
        const row = { ...r, sync_status: "pending" as const, last_modified: now };
        try {
          await db.conv_raysafe_mediciones.add(row);
          pushSingle("conv_raysafe_mediciones", row.id!);
        } catch {
          // Ya existe -- llegó por sync mientras tanto.
        }
      }
    })();
  }, [data, visitaId, puedeSembrar]);

  // ─── Backfill: rellenar sin_rejilla/kerma vacíos con la técnica ya
  //     capturada en con_rejilla (solo huecos — nunca sobreescribe lo ya
  //     digitado). Cubre visitas empezadas antes de este cambio. ───
  useEffect(() => {
    if (!puedeSembrar || !data) return;
    const conRejillaMap = new Map(
      data.mediciones
        .filter((m) => m.tipo_medicion === "con_rejilla" && m.programa_clinico)
        .map((m) => [m.programa_clinico!, m])
    );
    for (const m of data.mediciones) {
      if (!m.id || !m.programa_clinico) continue;
      const ref = conRejillaMap.get(m.programa_clinico);
      if (!ref) continue;
      const updates: Record<string, unknown> = {};
      if (m.tipo_medicion === "sin_rejilla") {
        if (m.kv_nominal == null && ref.kv_nominal != null) updates.kv_nominal = ref.kv_nominal;
        if (m.ma_nominal == null && ref.ma_nominal != null) updates.ma_nominal = ref.ma_nominal;
        if (m.tiempo_nominal_s == null && ref.tiempo_nominal_s != null)
          updates.tiempo_nominal_s = ref.tiempo_nominal_s;
        if (m.mas_nominal == null && ref.mas_nominal != null) updates.mas_nominal = ref.mas_nominal;
      } else if (m.tipo_medicion === "kerma") {
        if (m.kv_nominal == null && ref.kv_nominal != null) updates.kv_nominal = ref.kv_nominal;
        if (m.mas_nominal == null && ref.mas_nominal != null) updates.mas_nominal = ref.mas_nominal;
      }
      if (Object.keys(updates).length > 0) updateAndSync("conv_raysafe_mediciones", m.id, updates);
    }
  }, [data, visitaId, puedeSembrar]);

  // ─── RaySafe import handlers ───
  async function importarRaysafe(rows: RaysafeRow[], medicionesFiltradas: typeof principales) {
    for (let i = 0; i < Math.min(rows.length, medicionesFiltradas.length); i++) {
      const m = medicionesFiltradas[i];
      const r = rows[i];
      if (!m.id) continue;
      await updateAndSync("conv_raysafe_mediciones", m.id, {
        kv_medido: r.kv ?? undefined,
        dosis_medida_mgy: r.dosis_mgy ?? undefined,
        tiempo_medido_s: r.tiempo_s ?? undefined,
        chr_medido_mmal: r.chr_mmal ?? undefined,
      });
    }
  }

  async function importarPlantilla(
    result: Awaited<ReturnType<typeof parseRaysafeXlsx>> | { tipo: "tsv"; data: RaysafeRow[] }
  ) {
    if (result.tipo === "plantilla") {
      await Promise.all([
        importarRaysafe(result.data.principales, principales),
        importarRaysafe(result.data.conRejilla, conRejilla),
        importarRaysafe(result.data.sinRejilla, sinRejilla),
        importarRaysafe(result.data.kerma, kerma),
      ]);
    } else {
      await importarRaysafe(result.data, principales);
    }
    setImportVersion((v) => v + 1);
  }

  // ─── Save helpers ───
  const setupTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function updateSetup(fields: Record<string, unknown>) {
    if (!data?.setup?.id) return;
    if (setupTimer.current) clearTimeout(setupTimer.current);
    setupTimer.current = setTimeout(() => {
      updateAndSync("conv_raysafe_setup", data.setup!.id!, fields);
    }, 600);
  }

  async function updateMedicion(id: string, fields: Record<string, unknown>) {
    await updateAndSync("conv_raysafe_mediciones", id, fields);
    // 2.21 (#110): la dosis base al receptor persiste a nivel de equipo,
    // desglosada por programa clínico (Extremidad/Tórax/Columna).
    if ("dosis_base_mgy" in fields) {
      const row = data?.mediciones.find((m) => m.id === id);
      const campo = campoDosisBasePorPrograma(row?.programa_clinico);
      if (campo) {
        await upsertValoresBaseEquipo(data?.visita.equipo_id, {
          [campo]: fields.dosis_base_mgy as number | undefined,
        });
      }
    }
  }

  // Campos de mA / t / mAs editados en esta sesión, por toma (más reciente
  // primero): decide cuál marcar como desactualizado si dejan de cuadrar.
  const [editadosNominal, setEditadosNominal] = useState<Record<string, CampoTecnica[]>>({});

  function registrarEdicionFila(
    m: ConvRaysafeMedicion,
    campo: CampoNominal,
    val: number | undefined
  ) {
    const c = CAMPO_TECNICA_POR_NOMINAL[campo];
    const id = m.id;
    if (!c || !id || val === (m[campo] ?? undefined)) return;
    setEditadosNominal((prev) => ({ ...prev, [id]: registrarEdicion(prev[id] ?? [], c) }));
  }

  function desactualizadoFila(m: ConvRaysafeMedicion): CampoTecnica | null {
    return campoDesactualizado(
      leerTecnica(CAMPOS_TECNICA_NOMINAL, m),
      (m.id && editadosNominal[m.id]) || []
    );
  }

  /** Propaga la técnica nominal a todas las tomas del mismo grupo (espejo). */
  async function updateNominalGrupo(
    grupoNumero: number | undefined,
    fields: Record<string, unknown>
  ) {
    if (grupoNumero == null) return;
    const tomas = principales.filter((p) => p.grupo_numero === grupoNumero);
    await Promise.all(
      tomas.map((t) => (t.id ? updateAndSync("conv_raysafe_mediciones", t.id, fields) : undefined))
    );
  }

  /**
   * "Con rejilla" es la única técnica editable para un programa clínico; al
   * guardarla se propaga a la toma "sin rejilla" (mismos 4 campos) y a la
   * toma "kerma" (solo kV y mAs, los únicos que esa tabla usa) del mismo
   * programa, para no digitar la misma técnica tres veces.
   */
  async function updateNominalConRejilla(
    conRejillaId: string,
    programaClinico: string | undefined,
    fields: Partial<Record<CampoNominal, number | undefined>>
  ) {
    await updateAndSync("conv_raysafe_mediciones", conRejillaId, fields);
    if (!programaClinico) return;
    const sinRejillaMatch = sinRejilla.find((m) => m.programa_clinico === programaClinico);
    if (sinRejillaMatch?.id) {
      await updateAndSync("conv_raysafe_mediciones", sinRejillaMatch.id, fields);
    }
    const camposKerma = Object.fromEntries(
      Object.entries(fields).filter(([k]) => k === "kv_nominal" || k === "mas_nominal")
    );
    if (Object.keys(camposKerma).length > 0) {
      const kermaMatch = kerma.find((m) => m.programa_clinico === programaClinico);
      if (kermaMatch?.id) {
        await updateAndSync("conv_raysafe_mediciones", kermaMatch.id, camposKerma);
      }
    }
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

  // ─── Derived data ───
  const setup = data?.setup;
  // Unidad del DAP que reporta el panel del equipo; null si el equipo no tiene
  // medidor de DAP (se ocultan las columnas de DAP y la 2.8 no aplica).
  const unidadDap = setup?.unidad_dap ?? "mgy_cm2";
  const labelUnidadDap = unidadDap === DAP_NO_APLICA ? null : LABEL_UNIDAD_DAP[unidadDap];

  // Resultados auto-calculados en vivo (2.4/2.5/2.6/2.7/2.21/2.8): las mismas
  // funciones puras que usan el badge del pre-informe y el PDF (evaluacion.ts),
  // para que el físico vea en el editor exactamente lo que después firma.
  const resultadosCalculados = useMemo(() => {
    const mediciones = data?.mediciones ?? [];
    return {
      r24: calcularResultado24(mediciones, data?.parametrosConsola),
      r25: calcularResultado25(mediciones),
      r26: calcularResultado26(mediciones),
      r27: calcularResultado27(
        mediciones,
        setup?.distancia_foco_sensor_cm ?? 100,
        setup?.unidad_kerma
      ),
      r221: calcularResultado221(mediciones, setup),
      r28: calcularResultado28(mediciones, setup),
    };
  }, [data?.mediciones, data?.parametrosConsola, setup]);

  const principales = (data?.mediciones ?? []).filter((m) => m.tipo_medicion === "principal");
  const conRejilla = (data?.mediciones ?? []).filter((m) => m.tipo_medicion === "con_rejilla");
  const sinRejilla = (data?.mediciones ?? []).filter((m) => m.tipo_medicion === "sin_rejilla");
  const kerma = (data?.mediciones ?? []).filter((m) => m.tipo_medicion === "kerma");
  // "Con rejilla" es la única técnica editable; sin rejilla y kerma la reflejan
  // en espejo por programa clínico (misma técnica real, sin volver a digitarla).
  const conRejillaPorPrograma = new Map(
    conRejilla.filter((m) => m.programa_clinico).map((m) => [m.programa_clinico!, m])
  );

  // Precarga de dosis base al receptor desde el equipo (#110): una sola vez
  // por visita, solo para las filas sin_rejilla que todavía no tienen valor.
  const precargaDosisBaseRef = useRef<string | null>(null);
  useEffect(() => {
    if (!puedeSembrar || !data?.mediciones.length || precargaDosisBaseRef.current === visitaId)
      return;
    const pendientes = sinRejilla.filter((m) => m.dosis_base_mgy == null && m.id);
    if (pendientes.length === 0) return;
    precargaDosisBaseRef.current = visitaId;
    for (const m of pendientes) {
      const campo = campoDosisBasePorPrograma(m.programa_clinico);
      const valor = campo ? data.equipoBase?.[campo] : undefined;
      if (valor != null) updateAndSync("conv_raysafe_mediciones", m.id!, { dosis_base_mgy: valor });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, visitaId, puedeSembrar]);

  // ─── Loading ───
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
            Grupo B — Pruebas 2.4, 2.5, 2.6, 2.7, 2.21, 2.8
          </p>
          <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            RaySafe: Tiempo, kVp, CHR, Rendimiento y Dosis
          </h2>
          <p className="text-slate-500 font-medium text-sm mt-1">
            Verifica que el tubo de rayos X dispara correctamente comparando los valores
            configurados con los medidos por el sensor RaySafe X2.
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

      {/* ═══ CARGA RAYSAFE ═══ */}
      <RaysafeUploadCard onImport={importarPlantilla} />

      {/* ═══ SETUP ═══ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Paso 1" title="Preparación y montaje" icon={Zap}>
            Configura el montaje antes de hacer los disparos.
          </StepHeader>

          <Alert>
            Retire el Flat Panel o cassette del Bucky. Ubique el sensor RaySafe en el centro del haz
            a la distancia indicada.
          </Alert>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <SetupField
              label="Distancia foco-sensor (cm)"
              defaultValue={setup?.distancia_foco_sensor_cm ?? 100}
              onSave={(v) => updateSetup({ distancia_foco_sensor_cm: v ? parseDecimal(v) : 100 })}
            />
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-400">
                Unidad DAP nominal (equipo)
              </label>
              <select
                className="rounded-lg h-9 text-sm font-medium border border-slate-200 bg-white w-full px-2"
                defaultValue={setup?.unidad_dap ?? "mgy_cm2"}
                onChange={(e) => updateSetup({ unidad_dap: e.target.value })}
              >
                <option value="mgy_cm2">mGy·cm²</option>
                <option value="ugy_cm2">µGy·cm²</option>
                <option value="dgy_cm2">dGy·cm²</option>
                <option value="gy_m2">Gy·m²</option>
                <option value={DAP_NO_APLICA}>No aplica (no reporta DAP)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-400">
                Unidad Kerma/DAP medido (RaySafe)
              </label>
              <select
                className="rounded-lg h-9 text-sm font-medium border border-slate-200 bg-white w-full px-2"
                defaultValue={setup?.unidad_kerma ?? "mgy"}
                onChange={(e) => updateSetup({ unidad_kerma: e.target.value })}
              >
                <option value="ugy">µGy</option>
                <option value="mgy">mGy</option>
                <option value="cgy">cGy</option>
                <option value="dgy">dGy</option>
                <option value="gy">Gy</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {SLOTS_IMAGEN.map((s) => (
              <ImageSlot
                key={s.slot}
                label={s.label}
                evidencia={getEvidencia("2.4", s.slot)}
                onCapture={(file) => captureImage("2.4", s.slot, file)}
                onRemove={() => removeImage("2.4", s.slot)}
              />
            ))}
          </div>
        </CardContent>
      </Card>

      {/* ═══ DISPAROS PRINCIPALES ═══ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Paso 2" title="Disparos principales (sin rejilla)" icon={Zap}>
            {principales.length} tomas en 8 grupos. Configura la técnica nominal; los valores
            medidos (kV, t, Dosis, CHR) se llenan automáticamente al importar el archivo del
            RaySafe.
          </StepHeader>

          <Alert>
            No confundir con los valores de la precarga. Estos son los parámetros que configuras en
            el equipo para cada disparo de prueba.
          </Alert>

          <Tip>
            En los grupos de 3 disparos (1–6) basta con diligenciar la técnica de la primera toma:
            las otras dos se igualan automáticamente. Los grupos 7–8 son disparos únicos de
            referencia para la dosis al receptor.
          </Tip>

          <div
            key={`principales-${importVersion}`}
            className="overflow-x-auto -mx-4 sm:-mx-5 px-4 sm:px-5"
          >
            <table className="w-full min-w-[900px] text-xs">
              <thead>
                <tr className="border-b border-slate-200">
                  {[
                    ["Grp", "w-10"],
                    ["Toma", "w-12"],
                    ["kV nom.", "w-16"],
                    ["mA nom.", "w-16"],
                    ["t nom. (s)", "w-20"],
                    ["mAs nom.", "w-16"],
                    ["kV med.", "w-16"],
                    ["t med. (s)", "w-20"],
                    [`Dosis (${LABEL_UNIDAD_KERMA[setup?.unidad_kerma ?? "mgy"]})`, "w-20"],
                    ["CHR (mmAl)", "w-20"],
                    ...(labelUnidadDap ? [[`DAP (${labelUnidadDap})`, "w-16"]] : []),
                    ["Para pruebas", "min-w-[120px]"],
                  ].map(([label, cls]) => (
                    <th
                      key={label}
                      className={`text-xs font-medium text-slate-400 text-left py-2 px-1 ${cls}`}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {principales.map((m) => {
                  const grupoInfo = GRUPOS_DISPAROS.find((g) => g.grupo === m.grupo_numero);
                  const isFirstInGroup =
                    principales.find((p) => p.grupo_numero === m.grupo_numero)?.id === m.id;
                  const esEspejo = GRUPOS_ESPEJO.has(m.grupo_numero ?? -1);
                  // Tomas 2-3 de un grupo de repetibilidad: técnica en espejo (solo lectura)
                  const nominalEspejo = esEspejo && !isFirstInGroup;

                  // Técnica nominal: editable en la 1a toma (o grupos sin espejo);
                  // solo lectura en las tomas espejadas. Al editar la 1a toma de un
                  // grupo espejo, el valor se propaga a las demás tomas del grupo.
                  const guardarNominal = (fields: Record<string, unknown>) => {
                    if (!m.id) return;
                    if (esEspejo && isFirstInGroup) updateNominalGrupo(m.grupo_numero, fields);
                    else updateMedicion(m.id, fields);
                    flash(m.id);
                  };

                  const celdaNominal = (campo: CampoNominal, widthClass: string, step?: string) =>
                    nominalEspejo ? (
                      <CeldaLectura
                        value={m[campo] ?? null}
                        tono="espejo"
                        widthClass={widthClass}
                      />
                    ) : (
                      <ConRecalcular
                        mostrar={
                          !!CAMPO_TECNICA_POR_NOMINAL[campo] &&
                          CAMPO_TECNICA_POR_NOMINAL[campo] === desactualizadoFila(m)
                        }
                        onRecalcular={() => {
                          const c = CAMPO_TECNICA_POR_NOMINAL[campo];
                          const valor = c
                            ? recalcularCampo(leerTecnica(CAMPOS_TECNICA_NOMINAL, m), c)
                            : null;
                          if (valor != null) guardarNominal({ [campo]: valor });
                        }}
                      >
                        <Input
                          // Remonta el input (no controlado) cuando mA × t = mAs
                          // completa o recalcula el campo.
                          key={`${campo}-${m[campo] ?? ""}`}
                          type="number"
                          step={step}
                          className={`rounded-lg h-7 text-xs font-medium border-slate-200 ${widthClass}`}
                          defaultValue={m[campo] ?? ""}
                          onBlur={(e) => {
                            if (!m.id) return;
                            const val = e.target.value ? parseDecimal(e.target.value) : undefined;
                            registrarEdicionFila(m, campo, val);
                            guardarNominal({
                              [campo]: val,
                              ...patchTecnica(CAMPOS_TECNICA_NOMINAL, { ...m, [campo]: val }),
                            });
                          }}
                        />
                      </ConRecalcular>
                    );

                  return (
                    <tr
                      key={m.id}
                      className={`border-b border-slate-100 hover:bg-slate-50/50 ${
                        isFirstInGroup ? "border-t-2 border-t-slate-200" : ""
                      }`}
                    >
                      <td className="py-1.5 px-1 font-medium text-primary">
                        {isFirstInGroup ? m.grupo_numero : ""}
                      </td>
                      <td className="py-1.5 px-1 text-slate-500 font-mono">
                        <span className="inline-flex items-center gap-1">
                          {m.toma_numero}
                          <Check
                            className={`w-3 h-3 text-emerald-500 ${
                              m.id && isSaved(m.id) ? "opacity-100" : "opacity-0"
                            }`}
                          />
                        </span>
                      </td>
                      <td className="py-1.5 px-1">{celdaNominal("kv_nominal", "w-16")}</td>
                      <td className="py-1.5 px-1">{celdaNominal("ma_nominal", "w-16")}</td>
                      <td className="py-1.5 px-1">
                        {celdaNominal("tiempo_nominal_s", "w-20", "0.01")}
                      </td>
                      <td className="py-1.5 px-1">{celdaNominal("mas_nominal", "w-16")}</td>
                      {/* Valores medidos — solo lectura, se llenan desde el RaySafe */}
                      <td className="py-1.5 px-1">
                        <CeldaLectura value={m.kv_medido ?? null} widthClass="w-16" />
                      </td>
                      <td className="py-1.5 px-1">
                        <CeldaLectura value={m.tiempo_medido_s ?? null} widthClass="w-20" />
                      </td>
                      <td className="py-1.5 px-1">
                        <CeldaLectura value={m.dosis_medida_mgy ?? null} widthClass="w-20" />
                      </td>
                      <td className="py-1.5 px-1">
                        <CeldaLectura value={m.chr_medido_mmal ?? null} widthClass="w-20" />
                      </td>
                      {labelUnidadDap && (
                        <td className="py-1.5 px-1">
                          <Input
                            type="number"
                            step="0.01"
                            className="rounded-lg h-7 text-xs font-medium border-blue-200 bg-blue-50/50 w-16"
                            defaultValue={m.dap_medido ?? ""}
                            placeholder="—"
                            onBlur={(e) => {
                              if (!m.id) return;
                              updateMedicion(m.id, {
                                dap_medido: e.target.value
                                  ? parseDecimal(e.target.value)
                                  : undefined,
                              });
                              flash(m.id);
                            }}
                          />
                        </td>
                      )}
                      <td className="py-1.5 px-1 text-xs text-slate-400 font-medium">
                        {isFirstInGroup ? grupoInfo?.para : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ═══ MEDICIONES CON REJILLA ═══ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader
            step="Paso 3 — Prueba 2.21"
            title="Mediciones CON rejilla (programas clínicos)"
            icon={Zap}
          >
            Dispara con los programas clínicos reales del equipo, con la rejilla puesta.
          </StepHeader>

          <Alert>
            Retire el filtro de cobre. Ubique el sensor RaySafe debajo de la rejilla y ajuste la
            distancia foco-sensor.
          </Alert>

          <div
            key={`con-rejilla-${importVersion}`}
            className="overflow-x-auto -mx-4 sm:-mx-5 px-4 sm:px-5"
          >
            <table className="w-full min-w-[700px] text-xs">
              <thead>
                <tr className="border-b border-slate-200">
                  {[
                    "#",
                    "Programa",
                    "kV",
                    "mA",
                    "t (s)",
                    "mAs",
                    "kV med.",
                    "t med.",
                    "Dosis (mGy)",
                  ].map((label) => (
                    <th
                      key={label}
                      className="text-xs font-medium text-slate-400 text-left py-2 px-1.5"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {conRejilla.map((m) => (
                  <tr key={m.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                    <td className="py-1.5 px-1.5 font-medium text-primary">
                      <span className="inline-flex items-center gap-1">
                        {m.toma_numero}
                        <Check
                          className={`w-3 h-3 text-emerald-500 ${
                            m.id && isSaved(m.id) ? "opacity-100" : "opacity-0"
                          }`}
                        />
                      </span>
                    </td>
                    <td className="py-1.5 px-1.5 font-medium text-slate-700">
                      {m.programa_clinico}
                    </td>
                    {(["kv_nominal", "ma_nominal", "tiempo_nominal_s", "mas_nominal"] as const).map(
                      (field) => (
                        <td key={field} className="py-1.5 px-1.5">
                          <ConRecalcular
                            mostrar={
                              !!CAMPO_TECNICA_POR_NOMINAL[field] &&
                              CAMPO_TECNICA_POR_NOMINAL[field] === desactualizadoFila(m)
                            }
                            onRecalcular={() => {
                              const c = CAMPO_TECNICA_POR_NOMINAL[field];
                              const valor = c
                                ? recalcularCampo(leerTecnica(CAMPOS_TECNICA_NOMINAL, m), c)
                                : null;
                              if (valor == null || !m.id) return;
                              updateNominalConRejilla(m.id, m.programa_clinico, { [field]: valor });
                              flash(m.id);
                            }}
                          >
                            <Input
                              // Remonta el input (no controlado) cuando mA × t = mAs
                              // completa o recalcula el campo.
                              key={`${field}-${m[field] ?? ""}`}
                              type="number"
                              step="0.01"
                              className="rounded-lg h-7 text-xs font-medium border-slate-200 w-16"
                              defaultValue={m[field] ?? ""}
                              onBlur={(e) => {
                                if (!m.id) return;
                                const val = e.target.value
                                  ? parseDecimal(e.target.value)
                                  : undefined;
                                registrarEdicionFila(m, field, val);
                                updateNominalConRejilla(m.id, m.programa_clinico, {
                                  [field]: val,
                                  ...patchTecnica(CAMPOS_TECNICA_NOMINAL, { ...m, [field]: val }),
                                });
                                flash(m.id);
                              }}
                            />
                          </ConRecalcular>
                        </td>
                      )
                    )}
                    {(["kv_medido", "tiempo_medido_s", "dosis_medida_mgy"] as const).map(
                      (field) => (
                        <td key={field} className="py-1.5 px-1.5">
                          <Input
                            type="number"
                            step="0.001"
                            className="rounded-lg h-7 text-xs font-medium border-blue-200 bg-blue-50/50 w-20"
                            defaultValue={m[field] ?? ""}
                            placeholder="—"
                            onBlur={(e) => {
                              if (!m.id) return;
                              updateMedicion(m.id, {
                                [field]: e.target.value ? parseDecimal(e.target.value) : undefined,
                              });
                              flash(m.id);
                            }}
                          />
                        </td>
                      )
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ═══ MEDICIONES SIN REJILLA ═══ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader
            step="Paso 4 — Prueba 2.21"
            title="Mediciones SIN rejilla (programas clínicos)"
            icon={Zap}
          >
            Mismos programas pero sin rejilla. Necesario para calcular la dosis al receptor. La
            técnica (kV, mA, t, mAs) se toma automáticamente de &ldquo;Con rejilla&rdquo;.
          </StepHeader>

          <Tip>
            Ubique: Detector Flat DR o CR → Profluoro 150 → Sensor RF RaySafe → Tubo. Registre las
            distancias d1 (foco-sensor) y d2 (foco-detector).
          </Tip>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
            <SetupField
              label="Distancia foco-sensor d1 (cm)"
              defaultValue={setup?.distancia_foco_sensor_d1_cm ?? ""}
              onSave={(v) =>
                updateSetup({ distancia_foco_sensor_d1_cm: v ? parseDecimal(v) : undefined })
              }
            />
            <SetupField
              label="Distancia foco-detector d2 (cm)"
              defaultValue={setup?.distancia_foco_detector_d2_cm ?? ""}
              onSave={(v) =>
                updateSetup({ distancia_foco_detector_d2_cm: v ? parseDecimal(v) : undefined })
              }
            />
          </div>

          <div
            key={`sin-rejilla-${importVersion}`}
            className="overflow-x-auto -mx-4 sm:-mx-5 px-4 sm:px-5"
          >
            <table className="w-full min-w-[700px] text-xs">
              <thead>
                <tr className="border-b border-slate-200">
                  {[
                    "#",
                    "Programa",
                    "kV",
                    "mA",
                    "t (s)",
                    "mAs",
                    "kV med.",
                    "t med.",
                    "Dosis (mGy)",
                    "Base (mGy)",
                  ].map((label) => (
                    <th
                      key={label}
                      className="text-xs font-medium text-slate-400 text-left py-2 px-1.5"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sinRejilla.map((m) => {
                  const ref = m.programa_clinico
                    ? conRejillaPorPrograma.get(m.programa_clinico)
                    : undefined;
                  return (
                    <tr key={m.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                      <td className="py-1.5 px-1.5 font-medium text-primary">
                        <span className="inline-flex items-center gap-1">
                          {m.toma_numero}
                          <Check
                            className={`w-3 h-3 text-emerald-500 ${
                              m.id && isSaved(m.id) ? "opacity-100" : "opacity-0"
                            }`}
                          />
                        </span>
                      </td>
                      <td className="py-1.5 px-1.5 font-medium text-slate-700">
                        {m.programa_clinico}
                      </td>
                      {(
                        ["kv_nominal", "ma_nominal", "tiempo_nominal_s", "mas_nominal"] as const
                      ).map((field) => (
                        <td key={field} className="py-1.5 px-1.5">
                          <CeldaLectura
                            value={ref?.[field] ?? null}
                            tono="espejo"
                            widthClass="w-16"
                          />
                        </td>
                      ))}
                      {(["kv_medido", "tiempo_medido_s", "dosis_medida_mgy"] as const).map(
                        (field) => (
                          <td key={field} className="py-1.5 px-1.5">
                            <Input
                              type="number"
                              step="0.001"
                              className="rounded-lg h-7 text-xs font-medium border-blue-200 bg-blue-50/50 w-20"
                              defaultValue={m[field] ?? ""}
                              placeholder="—"
                              onBlur={(e) => {
                                if (!m.id) return;
                                updateMedicion(m.id, {
                                  [field]: e.target.value
                                    ? parseDecimal(e.target.value)
                                    : undefined,
                                });
                                flash(m.id);
                              }}
                            />
                          </td>
                        )
                      )}
                      <td className="py-1.5 px-1.5">
                        <Input
                          type="number"
                          step="0.001"
                          className="rounded-lg h-7 text-xs font-medium border-amber-200 bg-amber-50/50 w-20"
                          defaultValue={m.dosis_base_mgy ?? ""}
                          placeholder="—"
                          onBlur={(e) => {
                            if (!m.id) return;
                            updateMedicion(m.id, {
                              dosis_base_mgy: e.target.value
                                ? parseDecimal(e.target.value)
                                : undefined,
                            });
                            flash(m.id);
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ═══ KERMA EN AIRE (Prueba 2.8) ═══ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader
            step="Paso 5 — Prueba 2.8"
            title="Mediciones de Kerma en aire y estimación DAP"
            icon={Zap}
          >
            Mide el Kerma en aire y calcula el factor de corrección del producto dosis-área (PKA).
            El kV y mAs se toman automáticamente de &ldquo;Con rejilla&rdquo;.
          </StepHeader>

          <Alert>Retire el filtro de cobre antes de estas mediciones.</Alert>

          <Tip>
            El factor de corrección PKA = DAP estimado / DAP nominal. Permite verificar si el
            medidor de dosis-área del equipo está calibrado correctamente.
          </Tip>

          <div
            key={`kerma-${importVersion}`}
            className="overflow-x-auto -mx-4 sm:-mx-5 px-4 sm:px-5"
          >
            <table className="w-full min-w-[900px] text-xs">
              <thead>
                <tr className="border-b border-slate-200">
                  {[
                    "#",
                    "Programa",
                    "kV",
                    "mAs",
                    ...(labelUnidadDap ? [`DAP nom. (${labelUnidadDap})`] : []),
                    "Foco-sensor (cm)",
                    "Foco-detector (cm)",
                    "Ancho (cm)",
                    "Largo (cm)",
                    `Kerma (${LABEL_UNIDAD_KERMA[setup?.unidad_kerma ?? "mgy"]})`,
                  ].map((label) => (
                    <th
                      key={label}
                      className="text-xs font-medium text-slate-400 text-left py-2 px-1"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {kerma.map((m) => {
                  const ref = m.programa_clinico
                    ? conRejillaPorPrograma.get(m.programa_clinico)
                    : undefined;
                  return (
                    <tr key={m.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                      <td className="py-1.5 px-1 font-medium text-primary">
                        <span className="inline-flex items-center gap-1">
                          {m.toma_numero}
                          <Check
                            className={`w-3 h-3 text-emerald-500 ${
                              m.id && isSaved(m.id) ? "opacity-100" : "opacity-0"
                            }`}
                          />
                        </span>
                      </td>
                      <td className="py-1.5 px-1 font-medium text-slate-700">
                        {m.programa_clinico}
                      </td>
                      <td className="py-1.5 px-1">
                        <CeldaLectura
                          value={ref?.kv_nominal ?? null}
                          tono="espejo"
                          widthClass="w-20"
                        />
                      </td>
                      <td className="py-1.5 px-1">
                        <CeldaLectura
                          value={ref?.mas_nominal ?? null}
                          tono="espejo"
                          widthClass="w-20"
                        />
                      </td>
                      {(
                        [
                          "dap_nominal",
                          "distancia_foco_sensor_cm" as "dap_nominal",
                          "distancia_foco_detector_cm" as "dap_nominal",
                          "ancho_irradiacion_cm",
                          "largo_irradiacion_cm",
                          "dosis_medida_mgy",
                        ] as const
                      )
                        // Sin DAP en el equipo no hay DAP nominal que cargar.
                        .filter((field) => labelUnidadDap || field !== "dap_nominal")
                        .map((field) => (
                          <td key={field} className="py-1.5 px-1">
                            <Input
                              type="number"
                              step="0.01"
                              className="rounded-lg h-7 text-xs font-medium border-blue-200 bg-blue-50/50 w-20"
                              defaultValue={
                                ((m as unknown as Record<string, unknown>)[field] as string) ?? ""
                              }
                              placeholder="—"
                              onBlur={(e) => {
                                if (!m.id) return;
                                updateMedicion(m.id, {
                                  [field]: e.target.value
                                    ? parseDecimal(e.target.value)
                                    : undefined,
                                });
                                flash(m.id);
                              }}
                            />
                          </td>
                        ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ═══ RESULTADOS AUTO-CALCULADOS EN VIVO ═══ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <StepHeader step="Resultados" title="2.4 Tiempo de exposición" icon={Zap}>
            {exactitudTiempoAplica(data?.parametrosConsola)
              ? "Desviación ≤ 10% respecto al nominal, CV ≤ 10% entre repeticiones."
              : `Exactitud no aplica: ${MOTIVO_NO_APLICA_EXACTITUD_TIEMPO}. CV ≤ 10% entre repeticiones.`}
          </StepHeader>
          {resultadosCalculados.r24.length === 0 ? (
            <ConceptoBadgeChico conforme={null} />
          ) : (
            resultadosCalculados.r24.map((r) => (
              <FilaResultado
                key={r.grupoNumero}
                label={`Grupo ${r.grupoNumero} (${fmtNum(r.tiempoNominal, 3)}s nominal)`}
                valor={`${fmtNum(r.tiempoProm, 3)}s · desv ${
                  r.conformeExactitud === null ? "N/A" : `${fmtNum(r.desvPct, 1)}%`
                } · CV ${fmtNum(r.cvPct, 1)}%`}
                conforme={r.conforme}
              />
            ))
          )}
        </CardContent>
      </Card>

      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <StepHeader step="Resultados" title="2.5 Tensión (kVp)" icon={Zap}>
            Desviación ≤ 10% respecto al nominal, CV ≤ 5% entre repeticiones.
          </StepHeader>
          {resultadosCalculados.r25.length === 0 ? (
            <ConceptoBadgeChico conforme={null} />
          ) : (
            resultadosCalculados.r25.map((r) => (
              <FilaResultado
                key={r.grupoNumero}
                label={`Grupo ${r.grupoNumero} (${fmtNum(r.kvNominal, 0)} kV nominal)`}
                valor={`${fmtNum(r.kvProm, 1)} kV · desv ${fmtNum(r.desvPct, 1)}% · CV ${fmtNum(r.cvPct, 1)}%`}
                conforme={r.conforme}
              />
            ))
          )}
        </CardContent>
      </Card>

      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <StepHeader step="Resultados" title="2.6 Capa hemirreductora (CHR)" icon={Zap}>
            CHR promedio ≥ mínimo de referencia TECDOC según el kV del grupo.
          </StepHeader>
          {resultadosCalculados.r26.length === 0 ? (
            <ConceptoBadgeChico conforme={null} />
          ) : (
            resultadosCalculados.r26.map((r) => (
              <FilaResultado
                key={r.grupoNumero}
                label={`Grupo ${r.grupoNumero} (${fmtNum(r.kvNominal, 0)} kV)`}
                valor={`CHR ${fmtNum(r.chrProm, 2)} mmAl (mín ${r.chrMin != null ? fmtNum(r.chrMin, 1) : "—"})`}
                conforme={r.chrMin != null ? r.conforme : null}
              />
            ))
          )}
        </CardContent>
      </Card>

      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <StepHeader step="Resultados" title="2.7 Rendimiento del tubo" icon={Zap}>
            Linealidad ≤ 10% entre grupos de mAs, repetibilidad (CV) ≤ 5%.
          </StepHeader>
          {resultadosCalculados.r27.linealidad.length === 0 &&
          resultadosCalculados.r27.repetibilidad.kermasRep.length === 0 ? (
            <ConceptoBadgeChico conforme={null} />
          ) : (
            <>
              <FilaResultado
                label="Linealidad (desviación máxima entre grupos)"
                valor={`${fmtNum(resultadosCalculados.r27.linealidadMaxPct, 2)}%`}
                conforme={
                  resultadosCalculados.r27.linealidad.length > 0
                    ? resultadosCalculados.r27.conformeLin
                    : null
                }
              />
              <FilaResultado
                label="Repetibilidad (CV, grupo 3)"
                valor={`${fmtNum(resultadosCalculados.r27.repetibilidad.cvRep, 2)}%`}
                conforme={
                  resultadosCalculados.r27.repetibilidad.kermasRep.length > 0
                    ? resultadosCalculados.r27.conformeRep
                    : null
                }
              />
              {resultadosCalculados.r27.linealidad.length > 0 && (
                <CollapsibleSection title="Rendimiento por grupo (µGy/mAs)" defaultOpen={false}>
                  {resultadosCalculados.r27.linealidad.map((l) => (
                    <FilaResultado
                      key={l.grupoNumero}
                      label={`Grupo ${l.grupoNumero} (${fmtNum(l.masNominal, 1)} mAs)`}
                      valor={`${fmtNum(l.rendimiento, 1)} µGy/mAs`}
                      conforme={null}
                    />
                  ))}
                </CollapsibleSection>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <StepHeader step="Resultados" title="2.21 Dosis al receptor" icon={Zap}>
            Diferencia vs. línea base &lt; 0,01 mGy, por programa clínico.
          </StepHeader>
          {resultadosCalculados.r221.filas.length === 0 ? (
            <ConceptoBadgeChico conforme={null} />
          ) : (
            <>
              {!resultadosCalculados.r221.hayBase && (
                <Tip>Sin línea base previa: esta visita establece la referencia.</Tip>
              )}
              {resultadosCalculados.r221.filas.map((f, i) => (
                <FilaResultado
                  key={`${f.programa}-${i}`}
                  label={f.programa}
                  valor={`${f.dosisReceptor != null ? fmtNum(f.dosisReceptor, 5) : "—"} mGy (base ${f.dosisBase != null ? fmtNum(f.dosisBase, 5) : "—"}, Δ ${f.diferencia != null ? fmtNum(f.diferencia, 5) : "—"})`}
                  conforme={f.conforme}
                />
              ))}
            </>
          )}
        </CardContent>
      </Card>

      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <StepHeader step="Resultados" title="2.8 Factor de corrección PKA" icon={Zap}>
            Solo informativo — esta prueba no tiene criterio de aceptación.
          </StepHeader>
          {!labelUnidadDap ? (
            <p className="text-xs font-medium text-slate-500">
              No aplica: el equipo no reporta DAP.
            </p>
          ) : resultadosCalculados.r28.length === 0 ? (
            <ConceptoBadgeChico conforme={null} />
          ) : (
            resultadosCalculados.r28.map((r, i) => (
              <FilaResultado
                key={i}
                label={`${fmtNum(r.kvNominal, 0)} kV / ${fmtNum(r.masNominal, 1)} mAs`}
                valor={`Factor ${r.factorCorreccion != null ? fmtNum(r.factorCorreccion, 2) : "—"}`}
                conforme={null}
              />
            ))
          )}
        </CardContent>
      </Card>

      <ManualDrawer
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        pruebas={pruebasGrupoB}
        pruebaCodigo={manualPrueba}
      />
    </div>
  );
}

/** Solo el técnico asignado edita las pruebas; el resto las ve en solo lectura. */
export function GrupoBModulo({ visitaId }: { visitaId: string }) {
  return (
    <SoloTecnicoAsignado
      visitaId={visitaId}
      tablas={["conv_raysafe_setup", "conv_raysafe_mediciones"]}
    >
      <GrupoBModuloInterno visitaId={visitaId} />
    </SoloTecnicoAsignado>
  );
}
