"use client";

import { EnlaceAccion } from "./compartido/enlace-accion";
import { useState, useRef, useEffect } from "react";
import { randomUUID } from "@/lib/uuid";
import { parseDecimal } from "@/lib/decimal";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { useDb } from "@/components/db-provider";
import {
  SoloTecnicoAsignado,
  usePermisoPruebas,
} from "@/components/visita-modulos/compartido/permiso-pruebas";
import { deleteAndSync, pushSingle, updateAndSync } from "@/lib/supabase/sync-engine";
import {
  ArrowLeft,
  Check,
  Gauge,
  Plus,
  Trash2,
  Loader2,
  AlertCircle,
  Lightbulb,
  Zap,
  Shield,
  Eye,
  ChevronDown,
  ChevronUp,
  Camera,
  ImageIcon,
  BookOpen,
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
import { ImagenConTitulo } from "@/components/imagen-con-titulo";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
} from "@/components/ui/combobox";
import type { ConvInspeccionItem } from "@/lib/equipos/convencional/db/types";
import { calcularWUsado } from "@/lib/equipos/convencional/carga-trabajo";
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

// ─── Constants ───

import {
  ITEMS_INSPECCION_EQUIPO,
  ITEMS_CONDICIONES_OPERACION,
  itemsInspeccionEquipo,
} from "@/lib/equipos/convencional/inspeccion-items";

/** Columnas de la técnica del levantamiento que cumplen mA × t = mAs */
const CAMPOS_TECNICA_SETUP = {
  ma: "tecnica_ma",
  t: "tecnica_tiempo_s",
  mas: "tecnica_mas",
} as const;

/** Catálogo de elementos de protección radiológica estandarizados */
const CATALOGO_ELEMENTOS_PROTECCION = [
  "Biombo plomado / mampara móvil",
  "Chaleco plomado",
  "Delantal con cuello incluido",
  "Delantal plomado",
  "Falda plomada",
  "Gafas plomadas",
  "Guantes plomados",
  "Porta-sueros plomado",
  "Protector de tiroides",
  "Protector gonadal",
  "Otro",
];

const SLOTS_IMAGEN_21 = [
  { slot: "plano_radiometrico", label: "Plano / Croquis radiométrico de la sala" },
];

/**
 * Slots FIJOS de fotografías de la prueba 2.2 (sección 2.2.8 del informe).
 * Los avisos de protección son una lista dinámica aparte (#66): una evidencia
 * por aviso, `slot: "aviso_<uuid>"`, `descripcion` = título.
 */
const SLOTS_FOTOS_22 = [
  { slot: "equipo_rayos_x", label: "Equipo de rayos X" },
  { slot: "consola", label: "Consola del equipo" },
];

/** Carga de trabajo estándar para radiografía convencional (mA·min/sem) — piso del cálculo, metodología IAEA-TECDOC-1958 */
const W_ESTANDAR = 160;

type Concepto = "Conforme" | "No_conforme" | "No_aplica";

// ─── Helpers ───

function num(v: string | number | undefined | null): number {
  if (v == null || v === "") return 0;
  return (typeof v === "number" ? v : parseDecimal(v)) ?? 0;
}

// ─── UI Components ───

/** Alerta amarilla — advertencia crítica (si no la sigues, invalidas la prueba o dañas algo) */
function Alert({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 p-3 bg-amber-50 rounded-lg border border-amber-200 text-xs text-amber-800 font-medium">
      <AlertCircle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}

/** Recomendación morada — tip metodológico, buena práctica */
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

function ConceptoSelect({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (v: Concepto) => void;
}) {
  const color =
    value === "Conforme"
      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
      : value === "No_conforme"
        ? "border-red-300 bg-red-50 text-red-700"
        : value === "No_aplica"
          ? "border-slate-300 bg-slate-50 text-slate-500"
          : "border-slate-200 bg-white text-slate-600";
  return (
    <select
      className={`rounded-lg font-bold text-xs h-9 px-2 border ${color} min-w-[120px]`}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value as Concepto)}
    >
      <option value="">Seleccionar</option>
      <option value="Conforme">Conforme</option>
      <option value="No_conforme">No conforme</option>
      <option value="No_aplica">No aplica</option>
    </select>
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
  const [dragOver, setDragOver] = useState(false);
  const preview = useImagenSrc(evidencia ?? {});

  function pick(file?: File | null) {
    if (file && file.type.startsWith("image/")) onCapture(file);
  }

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
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          className={`w-full h-32 border-2 border-dashed rounded-lg flex flex-col items-center justify-center gap-2 transition-colors ${
            dragOver
              ? "border-primary text-primary bg-primary/5"
              : "border-slate-300 text-slate-400 hover:border-primary hover:text-primary"
          }`}
        >
          <Camera className="w-6 h-6" />
          <span className="text-xs font-bold">Tomar foto, elegir o arrastrar</span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

/** Captura compacta de foto para una fila de tabla (elementos de protección) */
function ElementoFotoCell({
  evidencia,
  onCapture,
  onRemove,
}: {
  evidencia?: { id?: string; blob_local?: Blob | null; url_storage?: string | null };
  onCapture: (file: File) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const preview = useImagenSrc(evidencia ?? {});

  function pick(file?: File | null) {
    if (file && file.type.startsWith("image/")) onCapture(file);
  }

  return (
    <>
      {preview ? (
        <div className="relative w-10 h-10">
          <img
            src={preview}
            alt="Foto"
            className="w-10 h-10 object-cover rounded-lg border border-slate-200"
          />
          <button
            type="button"
            onClick={onRemove}
            className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full p-0.5 hover:bg-red-600"
            aria-label="Quitar foto"
          >
            <Trash2 className="w-2.5 h-2.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          className={`w-10 h-10 border-2 border-dashed rounded-lg flex items-center justify-center transition-colors ${
            dragOver
              ? "border-primary text-primary bg-primary/5"
              : "border-slate-300 text-slate-400 hover:border-primary hover:text-primary"
          }`}
          aria-label="Tomar foto del elemento"
        >
          <Camera className="w-4 h-4" />
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );
}

/**
 * Selector de elemento de protección (#69): Combobox buscable sobre el catálogo
 * estándar; al elegir "Otro" habilita un input de texto libre. Controlado: el
 * padre pasa `value` (= `descripcion`) y recibe el texto efectivo.
 */
function ElementoProteccionCombo({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const enCatalogo = CATALOGO_ELEMENTOS_PROTECCION.includes(value);
  const [modoOtro, setModoOtro] = useState(value !== "" && !enCatalogo);
  const seleccion = modoOtro ? "Otro" : value;

  return (
    <div className="space-y-1">
      <Combobox
        items={CATALOGO_ELEMENTOS_PROTECCION}
        value={seleccion || null}
        onValueChange={(v: string | null) => {
          if (v === "Otro") {
            setModoOtro(true);
            onChange("");
          } else {
            setModoOtro(false);
            onChange(v ?? "");
          }
        }}
      >
        <ComboboxTrigger className="w-full rounded-lg border border-slate-200 h-7 text-xs font-medium px-1.5 bg-white data-[placeholder]:text-slate-400">
          <ComboboxValue placeholder="Seleccionar elemento" />
        </ComboboxTrigger>
        <ComboboxContent>
          <ComboboxInput placeholder="Buscar..." />
          <ComboboxEmpty>Sin resultados.</ComboboxEmpty>
          <ComboboxList>
            {(item: string) => (
              <ComboboxItem key={item} value={item}>
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {modoOtro && (
        <Input
          className="rounded-lg h-7 text-xs font-medium border-slate-200 w-full"
          placeholder="Especificar elemento"
          defaultValue={enCatalogo ? "" : value}
          onBlur={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

/**
 * Fila de aviso de protección (#66): título + foto con drag & drop + eliminar.
 * Wrapper delgado que resuelve la URL de la imagen (hook) y delega en
 * `<ImagenConTitulo>`.
 */
function AvisoRow({
  evidencia,
  onTitulo,
  onCapture,
  onRemoveImagen,
  onDelete,
}: {
  evidencia: {
    id?: string;
    descripcion?: string;
    blob_local?: Blob | null;
    url_storage?: string | null;
  };
  onTitulo: (v: string) => void;
  onCapture: (file: File) => void;
  onRemoveImagen: () => void;
  onDelete: () => void;
}) {
  const src = useImagenSrc(evidencia ?? {});
  return (
    <ImagenConTitulo
      nombre={evidencia.descripcion ?? ""}
      placeholder="Título del aviso (ej: Puerta de la sala de control)"
      src={src}
      onNombreChange={onTitulo}
      onCapture={onCapture}
      onRemoveImagen={src ? onRemoveImagen : undefined}
      onDelete={onDelete}
    />
  );
}

// ─── Main Page ───

function GrupoAModuloInterno({ visitaId: id }: { visitaId: string }) {
  const visitaId = id;
  const { isReady } = useDb();
  const { puedeEditar, puedeSembrar } = usePermisoPruebas(visitaId);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualPrueba, setManualPrueba] = useState<string | undefined>();
  const pruebasGrupoA = getManualGrupo("A");
  // Indicador liviano de "guardado" para filas de las tablas de mediciones,
  // elementos de protección e inspección visual — ver useRowSavedFlash.
  const { isSaved, flash } = useRowSavedFlash();

  // ─── Live data from dedicated conv_ tables ───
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
        .toArray(),
      db.conv_evidencias
        .where("visita_id")
        .equals(visitaId)
        .filter((r) => !r.deleted_at)
        .toArray(),
    ]);

    // #187: el portátil tiene su propia redacción de los ítems 1 y 2 de inspección.
    const equipo = visita.equipo_id ? await db.equipos.get(visita.equipo_id) : undefined;

    return {
      visita,
      setup,
      mediciones,
      inspeccion,
      elementos,
      evidencias,
      tipoInstalacion: equipo?.tipo_instalacion,
    };
  }, [isReady, visitaId]);

  // ─── Initialize setup if missing ───
  // Guard síncrono: la consulta combinada (data) se vuelve a ejecutar cada vez
  // que CUALQUIERA de sus 5 tablas cambia — incluida la que escribe este mismo
  // efecto u otro hermano (p.ej. inspección). Eso puede reinvocar el efecto
  // antes de que el insert previo se refleje en `data`, duplicando filas. El
  // ref evita un segundo insert dentro del mismo montaje/visita.
  const setupInsertadoRef = useRef<string | null>(null);
  useEffect(() => {
    if (!puedeSembrar || !data || data.setup) return;
    if (setupInsertadoRef.current === visitaId) return;
    setupInsertadoRef.current = visitaId;
    db.conv_levantamiento_setup.add({
      id: randomUUID(),
      visita_id: visitaId,
      w_estandar: 160,
      semanas_laborales: 50,
      creado_en: new Date().toISOString(),
      sync_status: "pending" as const,
      last_modified: new Date().toISOString(),
    });
  }, [data, visitaId, puedeSembrar]);

  // ─── Initialize inspection items if missing ─── (mismo guard, ver arriba)
  const inspeccionInsertadaRef = useRef<string | null>(null);
  useEffect(() => {
    if (!puedeSembrar || !data || data.inspeccion.length > 0) return;
    if (inspeccionInsertadaRef.current === visitaId) return;
    inspeccionInsertadaRef.current = visitaId;
    const now = new Date().toISOString();
    const items: ConvInspeccionItem[] = [
      ...ITEMS_INSPECCION_EQUIPO.map((_, i) => ({
        id: randomUUID(),
        visita_id: visitaId,
        seccion: "equipo" as const,
        item_numero: i + 1,
        concepto: "Conforme" as const,
        creado_en: now,
      })),
      ...ITEMS_CONDICIONES_OPERACION.map((_, i) => ({
        id: randomUUID(),
        visita_id: visitaId,
        seccion: "condiciones_operacion" as const,
        item_numero: i + 1,
        concepto: "Conforme" as const,
        creado_en: now,
      })),
    ];
    // Una por una (no bulkAdd): [visita_id+seccion+item_numero] es único
    // desde v22 del schema, así que si el sync ya trajo este ítem, `.add()`
    // lanza y se ignora en vez de crear un duplicado local.
    (async () => {
      for (const i of items) {
        const row = { ...i, sync_status: "pending" as const, last_modified: now };
        try {
          await db.conv_inspeccion_items.add(row);
          pushSingle("conv_inspeccion_items", row.id!);
        } catch {
          // Ya existe -- llegó por sync mientras tanto.
        }
      }
    })();
  }, [data, visitaId, puedeSembrar]);

  // ─── Save helpers ───
  const setupTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Acumula los campos pendientes — con un solo timer, editar varios campos
  // seguidos descartaba todos menos el último.
  const setupPending = useRef<Record<string, unknown>>({});
  // Campos de mA / t / mAs editados en esta sesión (más reciente primero):
  // decide cuál marcar como desactualizado si dejan de cuadrar.
  const [editadosTecnica, setEditadosTecnica] = useState<CampoTecnica[]>([]);

  function updateSetup(fields: Record<string, unknown>) {
    if (!data?.setup?.id) return;
    Object.assign(setupPending.current, fields);
    if (setupTimer.current) clearTimeout(setupTimer.current);
    setupTimer.current = setTimeout(() => {
      const payload = setupPending.current;
      setupPending.current = {};
      updateAndSync("conv_levantamiento_setup", data.setup!.id!, payload);
    }, 600);
  }

  // Lock contra doble-disparo (doble click/tap): `data.mediciones` puede no
  // reflejar el insert anterior todavía, y dos llamadas casi simultáneas
  // calcularían el mismo `punto_numero` -- eso viola el UNIQUE remoto
  // (visita_id, punto_numero) y el push queda atascado en "failed" (#119).
  const addMedicionLock = useRef(false);
  async function addMedicion() {
    if (addMedicionLock.current) return;
    addMedicionLock.current = true;
    const next = (data?.mediciones?.length ?? 0) + 1;
    const newId = await db.conv_mediciones.add({
      id: randomUUID(),
      visita_id: visitaId,
      punto_numero: next,
      ubicacion_descripcion: "",
      factor_ocupacion_t: 1,
      factor_uso_u: 1,
      creado_en: new Date().toISOString(),
      sync_status: "pending" as const,
      last_modified: new Date().toISOString(),
    });
    pushSingle("conv_mediciones", newId as string);
    addMedicionLock.current = false;
  }

  async function updateMedicion(id: string, fields: Record<string, unknown>) {
    // Merge fields with current row to recalculate
    const current = await db.conv_mediciones.get(id);
    if (!current) return;

    const merged = { ...current, ...fields };
    const usvH = num(merged.tasa_dosis_usv_h);
    const t = num(merged.factor_ocupacion_t) || 1;
    const u = num(merged.factor_uso_u) || 1;
    const w = wUsado;
    const i = corrientePrueba;
    const msvH = usvH / 1000;
    const dosis = i > 0 ? (msvH * (1 / 60) * t * u * w * semanasLaborales) / i : 0;
    const tipoArea = (merged.tipo_area ?? "") as string;
    let concepto: "Conforme" | "No_conforme" | undefined;
    if (tipoArea === "controlada") concepto = dosis <= 5 ? "Conforme" : "No_conforme";
    else if (tipoArea === "supervisada") concepto = dosis <= 0.5 ? "Conforme" : "No_conforme";

    await updateAndSync("conv_mediciones", id, {
      ...fields,
      tasa_dosis_msv_h: msvH || undefined,
      factor_uso_u: u,
      carga_trabajo_w: w,
      corriente_prueba_i: i,
      dosis_anual_msv: i > 0 ? dosis : undefined,
      concepto,
    });
  }

  async function removeMedicion(id: string) {
    await deleteAndSync("conv_mediciones", id);
  }

  async function updateInspeccionItem(id: string, fields: Record<string, unknown>) {
    await updateAndSync("conv_inspeccion_items", id, fields);
  }

  async function addElemento() {
    const newId = await db.conv_elementos_proteccion.add({
      id: randomUUID(),
      visita_id: visitaId,
      descripcion: "",
      creado_en: new Date().toISOString(),
      sync_status: "pending" as const,
      last_modified: new Date().toISOString(),
    });
    pushSingle("conv_elementos_proteccion", newId as string);
  }

  async function updateElemento(id: string, fields: Record<string, unknown>) {
    await updateAndSync("conv_elementos_proteccion", id, fields);
  }

  async function removeElemento(id: string) {
    await deleteAndSync("conv_elementos_proteccion", id);
    // Limpiar la foto asociada al elemento para no dejar evidencias huérfanas
    const foto = data?.evidencias?.find(
      (e) => e.prueba_codigo === "2.2" && e.slot === `elemento_${id}`
    );
    if (foto?.id) await deleteAndSync("conv_evidencias", foto.id);
  }

  // Avisos de protección — lista dinámica (#66): una evidencia por aviso,
  // `slot: "aviso_<uuid>"`, `descripcion` = título.
  async function addAviso() {
    const now = new Date().toISOString();
    const id = randomUUID();
    await db.conv_evidencias.add({
      id,
      visita_id: visitaId,
      prueba_codigo: "2.2",
      slot: `aviso_${randomUUID()}`,
      descripcion: "",
      creado_en: now,
      sync_status: "pending" as const,
      last_modified: now,
    });
    pushSingle("conv_evidencias", id);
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

  // ─── Derived values ───
  const setup = data?.setup;
  const nrSemana = data?.visita?.radiografias_por_semana ?? 0;
  const masMaxClinico = data?.visita?.mas_maximo_usado ?? 0;
  const wEstimada = (nrSemana * masMaxClinico) / 60;
  const cargaTrabajoModo = setup?.carga_trabajo_modo;
  const modoActivo = cargaTrabajoModo ?? (wEstimada >= W_ESTANDAR ? "estimada" : "tipica");
  const wUsado = calcularWUsado(wEstimada, W_ESTANDAR, cargaTrabajoModo);
  const corrientePrueba = num(setup?.tecnica_ma);
  const desactualizadoSetup = campoDesactualizado(
    leerTecnica(CAMPOS_TECNICA_SETUP, setup ?? {}),
    editadosTecnica
  );
  const semanasLaborales = num(setup?.semanas_laborales) || 50;

  // Recalcular todas las mediciones cuando cambia un parámetro global del cálculo
  // (W, corriente I, semanas) — si no, las filas conservan la dosis vieja.
  useEffect(() => {
    if (!puedeEditar || !data?.mediciones?.length) return;
    for (const m of data.mediciones) {
      if (m.id != null) updateMedicion(m.id, {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wUsado, corrientePrueba, semanasLaborales, puedeEditar]);

  const inspeccionEquipo = (data?.inspeccion ?? []).filter((i) => i.seccion === "equipo");
  const condicionesOp = (data?.inspeccion ?? []).filter(
    (i) => i.seccion === "condiciones_operacion"
  );

  function getEvidencia(prueba: string, slot: string) {
    return data?.evidencias?.find((e) => e.prueba_codigo === prueba && e.slot === slot);
  }

  const avisos = (data?.evidencias ?? [])
    .filter((e) => e.prueba_codigo === "2.2" && e.slot?.startsWith("aviso_"))
    .sort((a, b) => (a.creado_en ?? "").localeCompare(b.creado_en ?? ""));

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
          <p className="text-xs font-medium text-primary">Grupo A — Pruebas 2.1 y 2.2</p>
          <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Levantamiento Radiométrico e Inspección Visual
          </h2>
          <p className="text-slate-500 font-medium text-sm mt-1">
            Registra las mediciones de tasa de dosis alrededor de la sala y completa la inspección
            visual del equipo e instalación.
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

      {/* ════════════════════════════════════════════
          PRUEBA 2.1 — LEVANTAMIENTO RADIOMÉTRICO
          ════════════════════════════════════════════ */}

      {/* Imágenes y fotografías (plano 2.1 + fotos 2.2) */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader
            step="Pruebas 2.1 y 2.2 — Imágenes"
            title="Imágenes y fotografías"
            icon={ImageIcon}
          >
            Captura el plano radiométrico de la sala, el equipo de rayos X, la consola y los avisos
            de protección radiológica. Las fotos de los elementos de protección se cargan en su
            tabla más abajo.
          </StepHeader>
          <Tip>
            Usa planos anteriores si están vigentes; lo ideal es solicitar el plano al cliente antes
            de la visita. Podés arrastrar una imagen sobre el recuadro o elegir un archivo, además
            de tomar la foto.
          </Tip>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {SLOTS_IMAGEN_21.map((s) => (
              <ImageSlot
                key={s.slot}
                label={s.label}
                evidencia={getEvidencia("2.1", s.slot)}
                onCapture={(file) => captureImage("2.1", s.slot, file)}
                onRemove={() => removeImage("2.1", s.slot)}
              />
            ))}
            {SLOTS_FOTOS_22.map((s) => (
              <ImageSlot
                key={s.slot}
                label={s.label}
                evidencia={getEvidencia("2.2", s.slot)}
                onCapture={(file) => captureImage("2.2", s.slot, file)}
                onRemove={() => removeImage("2.2", s.slot)}
              />
            ))}
          </div>

          {/* Avisos de protección radiológica — lista dinámica (#66) */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-400">Avisos de protección radiológica</p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={addAviso}
                className="h-7 text-xs text-primary hover:text-primary"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Agregar aviso
              </Button>
            </div>
            {avisos.length === 0 ? (
              <p className="text-xs text-slate-400">
                Sin avisos cargados. Agregá uno por cada aviso que haya en la sala (título + foto).
              </p>
            ) : (
              <div className="space-y-3">
                {avisos.map((e) => (
                  <AvisoRow
                    key={e.id}
                    evidencia={e}
                    onTitulo={(v) =>
                      e.id && updateAndSync("conv_evidencias", e.id, { descripcion: v })
                    }
                    onCapture={(file) => captureImage("2.2", e.slot, file)}
                    onRemoveImagen={() => removeImage("2.2", e.slot)}
                    onDelete={() => e.id && deleteAndSync("conv_evidencias", e.id)}
                  />
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Paso 1: Parámetros */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Prueba 2.1 — Paso 1" title="Parámetros de la prueba" icon={Gauge}>
            Configura los datos base antes de tomar las mediciones.
          </StepHeader>

          <Alert>
            No irradiar el Flat Panel o cassette — retírelo del Bucky antes de iniciar las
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
              Por defecto se usa el mayor entre W estimada y W estándar (160 mA·min/sem), pero podés
              fijar manualmente cuál aplica según la operación real del equipo. El factor de uso U
              se selecciona por punto en la tabla de mediciones.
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
                  {W_ESTANDAR}{" "}
                  <span className="ml-2 text-xs text-slate-400 font-medium">
                    fija — TECDOC-1958
                  </span>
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
                  <button
                    type="button"
                    onClick={() => updateSetup({ carga_trabajo_modo: "estimada" })}
                    className={`flex-1 h-7 text-xs font-medium transition-colors ${
                      modoActivo === "estimada"
                        ? "bg-primary text-white"
                        : "bg-white text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    Estimada
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSetup({ carga_trabajo_modo: "tipica" })}
                    className={`flex-1 h-7 text-xs font-medium transition-colors border-l border-slate-200 ${
                      modoActivo === "tipica"
                        ? "bg-primary text-white"
                        : "bg-white text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    Típica
                  </button>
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
                  defaultValue={setup?.semanas_laborales ?? 50}
                  onSave={(v) => updateSetup({ semanas_laborales: v ? parseDecimal(v) : 50 })}
                />
                {semanasLaborales < 50 && (
                  <p className="text-xs font-bold text-amber-600">
                    Menos de 50 semanas reduce la dosis anual calculada — justifícalo en el informe.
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
          <StepHeader step="Prueba 2.1 — Paso 2" title="Mediciones radiométricas" icon={Zap}>
            Registra la lectura de tasa de dosis en cada punto de la sala.
          </StepHeader>

          <Tip>
            Fórmula: H*(10) = Lectura(mSv/h) × (1/60) × T × U × W × semanas laborales / I. Área
            controlada ≤ 5 mSv/año, supervisada ≤ 0.5 mSv/año.
          </Tip>

          {/* Table header */}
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
                      key={label}
                      className={`text-xs font-medium text-slate-400 text-left py-2 px-1.5 ${cls}`}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.mediciones.map((m) => {
                  const usvH = m.tasa_dosis_usv_h ?? 0;
                  const dosis = m.dosis_anual_msv ?? 0;
                  const isConf = m.concepto === "Conforme";
                  const isNoConf = m.concepto === "No_conforme";

                  return (
                    <tr key={m.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                      <td className="py-1.5 px-1.5 font-medium text-primary">
                        <span className="inline-flex items-center gap-1">
                          {m.punto_numero}
                          <Check
                            className={`w-3 h-3 text-emerald-500 ${
                              m.id && isSaved(m.id) ? "opacity-100" : "opacity-0"
                            }`}
                          />
                        </span>
                      </td>
                      <td className="py-1.5 px-1.5">
                        <Input
                          className="rounded-lg h-7 text-xs font-medium border-slate-200"
                          defaultValue={m.ubicacion_descripcion}
                          placeholder="Ej: Puerta principal"
                          onBlur={(e) => {
                            if (!m.id) return;
                            updateMedicion(m.id, { ubicacion_descripcion: e.target.value });
                            flash(m.id);
                          }}
                        />
                      </td>
                      <td className="py-1.5 px-1.5">
                        <Input
                          type="number"
                          step="0.001"
                          className="rounded-lg h-7 text-xs font-medium border-slate-200 w-20"
                          defaultValue={m.tasa_dosis_usv_h ?? ""}
                          onBlur={(e) => {
                            if (!m.id) return;
                            const usv = e.target.value ? parseDecimal(e.target.value) : undefined;
                            updateMedicion(m.id, { tasa_dosis_usv_h: usv });
                            flash(m.id);
                          }}
                        />
                      </td>
                      <td className="py-1.5 px-1.5 text-slate-500 font-mono">
                        {(usvH / 1000).toFixed(5)}
                      </td>
                      <td className="py-1.5 px-1.5">
                        <select
                          className="rounded-lg border border-slate-200 h-7 text-xs font-medium px-1 bg-white w-full"
                          defaultValue={m.factor_ocupacion_t ?? 1}
                          onChange={(e) => {
                            if (!m.id) return;
                            updateMedicion(m.id, {
                              factor_ocupacion_t: parseDecimal(e.target.value),
                            });
                            flash(m.id);
                          }}
                        >
                          <option value={1}>1</option>
                          <option value={0.5}>0.5</option>
                          <option value={0.2}>0.2</option>
                          <option value={0.05}>0.05</option>
                          <option value={0.025}>0.025</option>
                        </select>
                      </td>
                      <td className="py-1.5 px-1.5">
                        <select
                          className="rounded-lg border border-slate-200 h-7 text-xs font-medium px-1 bg-white w-full"
                          defaultValue={m.factor_uso_u ?? 1}
                          onChange={(e) => {
                            if (!m.id) return;
                            updateMedicion(m.id, { factor_uso_u: parseDecimal(e.target.value) });
                            flash(m.id);
                          }}
                        >
                          <option value={0.3}>0.3</option>
                          <option value={0.7}>0.7</option>
                          <option value={1}>1</option>
                        </select>
                      </td>
                      <td className="py-1.5 px-1.5">
                        <select
                          className="rounded-lg border border-slate-200 h-7 text-xs font-medium px-1 bg-white w-full"
                          defaultValue={m.tipo_area ?? ""}
                          onChange={(e) => {
                            if (!m.id) return;
                            updateMedicion(m.id, { tipo_area: e.target.value || undefined });
                            flash(m.id);
                          }}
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

      {/* ════════════════════════════════════════════
          PRUEBA 2.2 — INSPECCIÓN VISUAL
          ════════════════════════════════════════════ */}

      {/* Paso 3: Inspección del equipo */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Prueba 2.2 — Paso 3" title="Inspección visual del equipo" icon={Eye}>
            Evalúa el estado físico y funcional del equipo de rayos X.
          </StepHeader>

          <div className="space-y-3">
            {itemsInspeccionEquipo(data?.tipoInstalacion).map((desc, idx) => {
              const item = inspeccionEquipo.find((i) => i.item_numero === idx + 1);
              return (
                <div
                  key={idx}
                  className="p-3 bg-slate-50 rounded-lg border border-slate-100 space-y-2"
                >
                  <div className="flex items-start gap-3">
                    <span className="text-xs font-medium text-primary bg-primary/10 rounded-full w-6 h-6 flex items-center justify-center flex-shrink-0">
                      {idx + 1}
                    </span>
                    <p className="text-xs text-slate-700 font-medium leading-relaxed flex-1">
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
        </CardContent>
      </Card>

      {/* Paso 4: Condiciones de operación */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Prueba 2.2 — Paso 4" title="Condiciones de operación" icon={Shield}>
            Verifica las condiciones de seguridad y protección radiológica de la instalación.
          </StepHeader>

          <div className="space-y-3">
            {ITEMS_CONDICIONES_OPERACION.map((desc, idx) => {
              const item = condicionesOp.find((i) => i.item_numero === idx + 1);
              return (
                <div
                  key={idx}
                  className="p-3 bg-slate-50 rounded-lg border border-slate-100 space-y-2"
                >
                  <div className="flex items-start gap-3">
                    <span className="text-xs font-medium text-primary bg-primary/10 rounded-full w-6 h-6 flex items-center justify-center flex-shrink-0">
                      {idx + 1}
                    </span>
                    <p className="text-xs text-slate-700 font-medium leading-relaxed flex-1">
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
        </CardContent>
      </Card>

      {/* Paso 5: Elementos de protección */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader
            step="Prueba 2.2 — Paso 5"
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
                      key={label}
                      className={`text-xs font-medium text-slate-400 text-left py-2 px-1.5 ${cls}`}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(data.elementos ?? []).map((elem, idx) => (
                  <tr key={elem.id} className="border-b border-slate-100 hover:bg-slate-50/50">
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
                        onChange={(v) => {
                          if (!elem.id) return;
                          updateElemento(elem.id, { descripcion: v });
                          flash(elem.id);
                        }}
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <Input
                        type="number"
                        className="rounded-lg h-7 text-xs font-medium border-slate-200 w-16"
                        defaultValue={elem.cantidad ?? ""}
                        onBlur={(e) => {
                          if (!elem.id) return;
                          updateElemento(elem.id, {
                            cantidad: e.target.value ? parseInt(e.target.value) : undefined,
                          });
                          flash(elem.id);
                        }}
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <select
                        className="rounded-lg font-bold text-xs h-9 px-2 border border-slate-200 bg-white text-slate-600 min-w-[110px]"
                        defaultValue={elem.tipo_paciente ?? ""}
                        onChange={(e) => {
                          if (!elem.id) return;
                          updateElemento(elem.id, { tipo_paciente: e.target.value || undefined });
                          flash(elem.id);
                        }}
                      >
                        <option value="">Seleccionar</option>
                        <option value="adulto">Adulto</option>
                        <option value="pediatrico">Pediátrico</option>
                      </select>
                    </td>
                    <td className="py-1.5 px-1.5">
                      <ConceptoSelect
                        value={elem.concepto}
                        onChange={(v) => {
                          if (!elem.id) return;
                          updateElemento(elem.id, { concepto: v });
                          flash(elem.id);
                        }}
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      <Input
                        className="rounded-lg h-7 text-xs font-medium border-slate-200"
                        placeholder="Estado, grosor, etc."
                        defaultValue={elem.observacion ?? ""}
                        onBlur={(e) => {
                          if (!elem.id) return;
                          updateElemento(elem.id, { observacion: e.target.value });
                          flash(elem.id);
                        }}
                      />
                    </td>
                    <td className="py-1.5 px-1.5">
                      {elem.id && (
                        <ElementoFotoCell
                          evidencia={getEvidencia("2.2", `elemento_${elem.id}`)}
                          onCapture={(file) => captureImage("2.2", `elemento_${elem.id}`, file)}
                          onRemove={() => removeImage("2.2", `elemento_${elem.id}`)}
                        />
                      )}
                    </td>
                    <td className="py-1.5 px-1.5">
                      <button
                        type="button"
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

      <ManualDrawer
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        pruebas={pruebasGrupoA}
        pruebaCodigo={manualPrueba}
      />
    </div>
  );
}

/** Solo el técnico asignado edita las pruebas; el resto las ve en solo lectura. */
export function GrupoAModulo({ visitaId }: { visitaId: string }) {
  return (
    <SoloTecnicoAsignado
      visitaId={visitaId}
      tablas={["conv_levantamiento_setup", "conv_inspeccion_items", "conv_mediciones"]}
    >
      <GrupoAModuloInterno visitaId={visitaId} />
    </SoloTecnicoAsignado>
  );
}
