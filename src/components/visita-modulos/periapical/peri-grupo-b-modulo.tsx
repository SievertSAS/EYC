"use client";

import { EnlaceAccion } from "../compartido/enlace-accion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Plus,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { MOTIVO_TECNICA_DISTINTA_3A7 } from "@/lib/equipos/periapical/informe-secciones";
import { parseDecimal } from "@/lib/decimal";
import { randomUUID } from "@/lib/uuid";
import { useDb } from "@/components/db-provider";
import {
  SoloTecnicoAsignado,
  usePermisoPruebas,
} from "@/components/visita-modulos/compartido/permiso-pruebas";
import { deleteAndSync, updateAndSync } from "@/lib/supabase/sync-engine";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { irAModulo } from "@/lib/modulo-nav";
import { useRowSavedFlash } from "@/hooks/use-row-saved";
import { SetupField } from "@/components/visita-modulos/setup-field";
import { Alert, StepHeader, Tip } from "@/components/visita-modulos/compartido";
import { patchTecnica } from "@/lib/tecnica-exposicion";
import { parseRaysafeFile } from "@/lib/equipos/raysafe-archivo";
import { LABEL_UNIDAD_KERMA, type UnidadKerma } from "@/lib/equipos/pruebas/raysafe/unidades";
import type { Veredicto } from "@/lib/equipos/pruebas/tipos";
import {
  calcularChrPeri,
  calcularKermaBasePeri,
  calcularKvPeri,
  calcularRendimientoPeri,
  calcularTiempoPeri,
  cargarTablasPeri,
  evaluarConceptoPruebaPeri,
  type DatosEvalPeri,
} from "@/lib/equipos/periapical/evaluacion";
import {
  filasImportadas,
  siguienteToma,
  tecnicaLineaBase,
  type NominalBloque,
} from "@/lib/equipos/periapical/captura-raysafe";
import { CONFIG_PERI } from "@/lib/equipos/periapical/config-pruebas";
import type { PeriRaysafeMedicion, PeriValoresBase } from "@/lib/equipos/periapical/db/types";
import { agregarIgnorandoDuplicado, sembrarFilaUnica, useSembrarUnaVez } from "./sembrar";

// ============================================================
//  PeriGrupoBModulo — Grupo B de PERIAPICAL (RaySafe 3.A.4 a 3.A.8).
//  Tres bloques de disparos principales (`grupo_numero` 1–3; el 3 es el del
//  molar superior y marca el kVp clínico), técnica nominal por bloque, series
//  extra de kVp, importación de archivo RaySafe y resultados en vivo con los
//  evaluadores PERIAPICAL. `toma_numero` es único por visita entre todos los
//  bloques (índice `&[visita_id+toma_numero]`, soft-deleted incluidas).
// ============================================================

const BLOQUES = [1, 2, 3] as const;
const BLOQUE_CLINICO = CONFIG_PERI.rendimiento.bloqueKerma;
const TOMAS_POR_BLOQUE = 3;
const TOMAS_POR_SERIE = 3;
const DISTANCIA_DEFECTO_CM = 100;
const UNIDAD_KERMA_DEFECTO: UnidadKerma = "mgy";

type CampoNominal = "kv_nominal" | "ma_nominal" | "tiempo_nominal_s" | "mas_nominal";
type CampoMedido = "kv_medido" | "tiempo_medido_s" | "dosis_medida_mgy" | "chr_medido_mmal";

/** Columnas de la técnica nominal que cumplen mA × t = mAs */
const CAMPOS_TECNICA_NOMINAL = {
  ma: "ma_nominal",
  t: "tiempo_nominal_s",
  mas: "mas_nominal",
} as const;

const NOMINALES: { campo: CampoNominal; etiqueta: string; corta: string; step: string }[] = [
  { campo: "kv_nominal", etiqueta: "kV nominal", corta: "kV nom.", step: "any" },
  { campo: "ma_nominal", etiqueta: "mA nominal", corta: "mA nom.", step: "any" },
  { campo: "tiempo_nominal_s", etiqueta: "t nominal", corta: "t nom. (s)", step: "any" },
  { campo: "mas_nominal", etiqueta: "mAs nominal", corta: "mAs nom.", step: "any" },
];

const esPrincipal = (m: PeriRaysafeMedicion) => m.tipo_medicion === "principal";
const vivo = (m: { deleted_at?: string | null }) => !m.deleted_at;

function fmt(value: number | null | undefined, decimales = 2): string {
  if (value == null || Number.isNaN(value)) return "—";
  return value.toLocaleString("es-CO", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  });
}

function numeroODefecto(raw: string): number | undefined {
  return raw ? (parseDecimal(raw) ?? undefined) : undefined;
}

/** Quita las claves con valor `undefined` (no se persisten claves vacías). */
function soloDefinidos<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

/** Valor que comparten todas las tomas del bloque, o `undefined` si difieren o faltan. */
function valorComun(filas: PeriRaysafeMedicion[], campo: CampoNominal): number | undefined {
  const valores = filas.map((f) => f[campo]);
  if (valores.length === 0 || valores.some((v) => v == null)) return undefined;
  return valores.every((v) => v === valores[0]) ? valores[0] : undefined;
}

/** Patch de un campo nominal más el tercer valor de mA × t = mAs si queda determinado. */
function patchNominal(fila: PeriRaysafeMedicion, campo: CampoNominal, valor: number | undefined) {
  return {
    [campo]: valor,
    ...patchTecnica(CAMPOS_TECNICA_NOMINAL, { ...fila, [campo]: valor }),
  };
}

function falloEscritura(operacion: string) {
  return (e: unknown) => logger.error("peri:raysafe", `No se pudo ${operacion}`, e);
}

// ─── Línea base de kerma (3.A.7) ───

const CODIGO_TRIGGER_RECHAZADO = "42501";

const CAMPOS_BASE: { campo: keyof PeriValoresBase; etiqueta: string }[] = [
  { campo: "kerma_base_mgy", etiqueta: "Kerma base (mGy)" },
  { campo: "tecnica_kv", etiqueta: "kV de la base" },
  { campo: "tecnica_ma", etiqueta: "mA de la base" },
  { campo: "tecnica_tiempo_s", etiqueta: "t de la base (s)" },
  { campo: "tecnica_mas", etiqueta: "mAs de la base" },
  { campo: "distancia_foco_sensor_cm", etiqueta: "Distancia foco-sensor de la base (cm)" },
];

/**
 * Línea base de kerma del equipo (`peri_valores_base`, `id = equipo_id`).
 * Solo se escribe con la acción explícita; una vez fijada queda de solo lectura.
 * `updateAndSync`/`pushSingle` tragan los errores, así que el rechazo del trigger
 * (42501) se detecta leyendo `sync_retry` en vivo.
 */
function PanelLineaBase({
  visitaId,
  equipoId,
  datos,
}: {
  visitaId: string;
  equipoId: string;
  datos: DatosEvalPeri | undefined;
}) {
  const guardandoRef = useRef(false);
  const [noFijada, setNoFijada] = useState(false);
  const avisadoRef = useRef(false);

  const estado = useLiveQuery(async () => {
    const base = await db.peri_valores_base
      .where("equipo_id")
      .equals(equipoId)
      .filter(vivo)
      .first();
    const reintento = await db.sync_retry.get(["peri_valores_base", base?.id ?? equipoId]);
    return { base, rechazada: reintento?.last_error_code === CODIGO_TRIGGER_RECHAZADO };
  }, [equipoId]);

  const rechazada = estado?.rechazada ?? false;
  useEffect(() => {
    if (!rechazada || avisadoRef.current) return;
    avisadoRef.current = true;
    logger.warn(
      "peri:linea-base",
      `El servidor rechazó la línea base del equipo ${equipoId.slice(0, 8)} (42501)`
    );
  }, [rechazada, equipoId]);

  // El candidato se calcula sin la base actual: una fila con kerma nulo sigue sin base.
  const candidato = useMemo(
    () =>
      datos ? calcularKermaBasePeri({ ...datos, valoresBase: undefined }).candidatoBase : undefined,
    [datos]
  );

  const fijar = useCallback(async () => {
    if (!datos || candidato == null || guardandoRef.current) return;
    guardandoRef.current = true;
    try {
      const datosBase = soloDefinidos({
        kerma_base_mgy: candidato,
        ...tecnicaLineaBase({
          raysafeMediciones: datos.raysafeMediciones,
          raysafeSetup: datos.raysafeSetup,
        }),
        visita_origen_id: visitaId,
      });
      const resultado = await sembrarFilaUnica("peri_valores_base", {
        id: equipoId,
        equipo_id: equipoId,
        ...datosBase,
        creado_en: new Date().toISOString(),
        sync_status: "pending" as const,
        last_modified: new Date().toISOString(),
      });
      if (resultado !== "existente") return;
      // Fila previa (p. ej. llegada por sync con kerma vacío): se actualiza esa misma fila.
      const previa = await db.peri_valores_base.where("equipo_id").equals(equipoId).first();
      if (previa?.id && previa.kerma_base_mgy == null && !previa.deleted_at) {
        await updateAndSync("peri_valores_base", previa.id, datosBase);
        return;
      }
      // La fila existe pero no se puede reutilizar (p. ej. un coordinador la
      // reinició marcándola como borrada): el trigger solo deja a un
      // coordinador cambiarla. No se escribe nada y se avisa en vez de callar.
      setNoFijada(true);
      logger.warn(
        "peri:linea-base",
        `no se pudo fijar la línea base del equipo ${equipoId.slice(0, 8)}: ya existe una fila previa`
      );
    } catch (e) {
      falloEscritura("fijar la línea base")(e);
    } finally {
      guardandoRef.current = false;
    }
  }, [datos, candidato, visitaId, equipoId]);

  if (estado === undefined) return null;
  const { base } = estado;
  const fijada = base?.kerma_base_mgy != null;

  return (
    <section
      aria-label="Línea base de kerma"
      className="rounded-lg border border-slate-200 p-4 space-y-3 bg-white"
    >
      <h3 className="text-sm font-semibold text-slate-800">Línea base de kerma del equipo</h3>
      {rechazada && (
        <div role="status">
          <Alert>
            El servidor rechazó la línea base de este equipo porque ya existe una fijada en otra
            visita. Puedes seguir capturando; la base local se corregirá al sincronizar.
          </Alert>
        </div>
      )}
      {noFijada && !fijada && (
        <div role="status">
          <Alert>
            No se pudo fijar la línea base: este equipo ya tiene una registrada (posiblemente
            reiniciada). Un coordinador debe habilitar una nueva.
          </Alert>
        </div>
      )}
      {fijada ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {CAMPOS_BASE.map(({ campo, etiqueta }) => (
              <label key={campo} className="space-y-1 text-xs font-medium text-slate-500">
                {etiqueta}
                <Input
                  readOnly
                  aria-readonly="true"
                  aria-label={etiqueta}
                  className="rounded-lg h-8 text-xs bg-slate-50"
                  value={base?.[campo] == null ? "" : String(base[campo])}
                />
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-500 font-medium">
            Fijada en la visita{" "}
            <span className="font-mono">{base?.visita_origen_id?.slice(0, 8) ?? "—"}</span>. No se
            puede modificar.
          </p>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600 font-medium">
            {candidato == null
              ? `Sin kerma medido en el bloque ${BLOQUE_CLINICO}: no hay candidato a línea base.`
              : `Candidato del bloque ${BLOQUE_CLINICO}: ${fmt(candidato, 2)} mGy.`}
          </p>
          <Button type="button" size="sm" disabled={candidato == null} onClick={() => void fijar()}>
            Fijar línea base
          </Button>
        </div>
      )}
    </section>
  );
}

// ─── Presentación ───

function EntradaNumero({
  valor,
  etiqueta,
  ancho = "w-16",
  placeholder,
  onGuardar,
}: {
  valor: number | undefined;
  etiqueta: string;
  ancho?: string;
  placeholder?: string;
  onGuardar: (v: number | undefined) => void;
}) {
  return (
    <Input
      // No controlado: se remonta cuando cambia el valor persistido (fan-out, mA × t = mAs).
      key={`${etiqueta}-${valor ?? ""}`}
      type="number"
      step="any"
      aria-label={etiqueta}
      placeholder={placeholder}
      className={`rounded-lg h-7 text-xs font-medium border-slate-200 ${ancho}`}
      defaultValue={valor ?? ""}
      onBlur={(e) => {
        const nuevo = numeroODefecto(e.target.value);
        if (nuevo !== valor) onGuardar(nuevo);
      }}
    />
  );
}

const ETIQUETA_VEREDICTO: Record<NonNullable<Veredicto>, string> = {
  Conforme: "Conforme",
  No_conforme: "No conforme",
  No_aplica: "No aplica",
  No_favorable_no_ejecutada: "No ejecutada",
};

function BadgeVeredicto({ veredicto }: { veredicto: Veredicto }) {
  const texto = veredicto ? ETIQUETA_VEREDICTO[veredicto] : "Pendiente";
  const tono =
    veredicto === "Conforme"
      ? "text-emerald-700 bg-emerald-50"
      : veredicto === "No_conforme"
        ? "text-red-700 bg-red-50"
        : "text-slate-500 bg-slate-100";
  return (
    <span className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-md ${tono}`}>
      {texto}
    </span>
  );
}

function MiniBadge({ conforme }: { conforme: boolean | null | undefined }) {
  if (conforme == null) return <span className="text-xs text-slate-300 font-bold">—</span>;
  return conforme ? (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
      <CheckCircle2 className="w-3 h-3" /> OK
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
      <XCircle className="w-3 h-3" /> NC
    </span>
  );
}

function ResultadoPrueba({
  codigo,
  titulo,
  veredicto,
  children,
}: {
  codigo: string;
  titulo: string;
  veredicto: Veredicto;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={`Resultado ${codigo}`}
      className="rounded-lg border border-slate-200 p-3 space-y-2"
    >
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-xs font-semibold text-slate-700">
          {codigo} — {titulo}
        </h4>
        <BadgeVeredicto veredicto={veredicto} />
      </div>
      <div className="space-y-1 text-xs text-slate-600 font-medium">{children}</div>
    </section>
  );
}

const SinDatos = () => <p className="text-slate-400">Sin datos medidos todavía.</p>;

function ResultadosEnVivo({ datos }: { datos: DatosEvalPeri | undefined }) {
  const r = useMemo(() => {
    if (!datos) return null;
    return {
      tiempo: calcularTiempoPeri(datos),
      kv: calcularKvPeri(datos),
      chr: calcularChrPeri(datos),
      kermaBase: calcularKermaBasePeri(datos),
      rendimiento: calcularRendimientoPeri(datos),
      v: (codigo: string) => evaluarConceptoPruebaPeri(codigo, datos),
    };
  }, [datos]);
  if (!r) return null;
  const { kermaBase, rendimiento } = r;

  return (
    <div className="space-y-3">
      <ResultadoPrueba codigo="3.A.4" titulo="Exactitud del tiempo" veredicto={r.v("3.A.4")}>
        {r.tiempo.length === 0 ? (
          <SinDatos />
        ) : (
          r.tiempo.map((g) => (
            <div key={`${g.kvNominal}-${g.nominal}`} className="flex justify-between gap-3">
              <span>
                {fmt(g.nominal, 3)} s{g.kvNominal != null ? ` · ${fmt(g.kvNominal, 0)} kV` : ""}:
                medio {fmt(g.prom, 3)} s, desv. {fmt(g.desvPct, 1)} %, CV {fmt(g.cvPct, 1)} %
              </span>
              <MiniBadge conforme={g.conforme} />
            </div>
          ))
        )}
      </ResultadoPrueba>

      <ResultadoPrueba codigo="3.A.5" titulo="Exactitud del kVp" veredicto={r.v("3.A.5")}>
        {r.kv.length === 0 ? (
          <SinDatos />
        ) : (
          r.kv.map((g) => (
            <div key={`${g.kvNominal}-${g.nominal}`} className="flex justify-between gap-3">
              <span>
                {fmt(g.nominal, 1)} kV: medio {fmt(g.prom, 1)} kV, desv. {fmt(g.desvPct, 1)} %, CV{" "}
                {fmt(g.cvPct, 1)} %
              </span>
              <MiniBadge conforme={g.conforme} />
            </div>
          ))
        )}
      </ResultadoPrueba>

      <ResultadoPrueba codigo="3.A.6" titulo="Capa hemirreductora" veredicto={r.v("3.A.6")}>
        {r.chr.length === 0 ? (
          <SinDatos />
        ) : (
          r.chr.map((g) => (
            <div key={g.kvNominal} className="flex justify-between gap-3">
              <span>
                {fmt(g.kvNominal, 1)} kV: CHR medio {fmt(g.chrProm, 2)} mmAl (mínimo{" "}
                {fmt(g.chrMin, 2)})
              </span>
              <MiniBadge conforme={g.chrMin == null ? null : g.conforme} />
            </div>
          ))
        )}
      </ResultadoPrueba>

      <ResultadoPrueba codigo="3.A.7" titulo="Kerma contra línea base" veredicto={r.v("3.A.7")}>
        {kermaBase.estado === "sin_medicion" && (
          <p className="text-slate-400">Sin kerma medido en el bloque {BLOQUE_CLINICO}.</p>
        )}
        {kermaBase.estado === "sin_base" && (
          <p>
            Sin línea base del equipo. Kerma medido del bloque {BLOQUE_CLINICO}:{" "}
            {fmt(kermaBase.candidatoBase, 2)} mGy (candidato a línea base).
          </p>
        )}
        {kermaBase.estado === "tecnica_distinta" && <p>{MOTIVO_TECNICA_DISTINTA_3A7}</p>}
        {kermaBase.estado === "evaluado" && (
          <p>
            Diferencia contra la línea base: {fmt(kermaBase.difPct, 1)} % (límite ±
            {CONFIG_PERI.kermaBase.toleranciaPct} %)
          </p>
        )}
      </ResultadoPrueba>

      <ResultadoPrueba
        codigo="3.A.8"
        titulo="Rendimiento, repetibilidad y linealidad"
        veredicto={r.v("3.A.8")}
      >
        {rendimiento.bloques.length === 0 ? (
          <SinDatos />
        ) : (
          <>
            {rendimiento.bloques.map((b) => (
              <p key={b.grupoNumero}>
                Bloque {b.grupoNumero}: {fmt(b.rendimientoUgyMas, 1)} µGy/mAs, CV {fmt(b.cvPct, 2)}{" "}
                %
              </p>
            ))}
            <p>CV máx.: {fmt(rendimiento.cvMaxPct, 2)} %</p>
            <p>Linealidad máx.: {fmt(rendimiento.linealidadMaxPct, 2)} %</p>
          </>
        )}
      </ResultadoPrueba>
    </div>
  );
}

// ─── Módulo ───

type Aviso = { tipo: "ok" | "error"; texto: string };

function PeriGrupoBModuloInterno({ visitaId }: { visitaId: string }) {
  const { isReady } = useDb();
  const { puedeSembrar } = usePermisoPruebas(visitaId);
  const { isSaved, flash } = useRowSavedFlash();
  const [bloqueImport, setBloqueImport] = useState<number>(BLOQUES[0]);
  const [importando, setImportando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const archivoRef = useRef<HTMLInputElement>(null);
  // Locks síncronos: un segundo clic / cambio de archivo antes de que termine el
  // primero no puede agregar ni importar dos veces.
  const agregandoRef = useRef(false);
  const importandoRef = useRef(false);

  // ─── Live data ───
  const data = useLiveQuery(async () => {
    if (!isReady || !visitaId) return null;
    const visita = await db.visitas.get(visitaId);
    if (!visita) return null;
    const [setup, filas] = await Promise.all([
      db.conv_raysafe_setup.where("visita_id").equals(visitaId).first(),
      db.conv_raysafe_mediciones.where("visita_id").equals(visitaId).sortBy("toma_numero"),
    ]);
    return { visita, setup, filas };
  }, [isReady, visitaId]);

  // Datos de los evaluadores (kerma ya en mGy): los mismos que usa el pre-informe.
  const datosEval = useLiveQuery(
    () => (isReady && visitaId ? cargarTablasPeri(visitaId) : undefined),
    [isReady, visitaId]
  );

  // ─── Siembra del setup: id = visitaId, una sola vez por visita ───
  const sembrarSetup = useCallback(() => {
    const ahora = new Date().toISOString();
    void sembrarFilaUnica("conv_raysafe_setup", {
      id: visitaId,
      visita_id: visitaId,
      distancia_foco_sensor_cm: DISTANCIA_DEFECTO_CM,
      unidad_kerma: UNIDAD_KERMA_DEFECTO,
      creado_en: ahora,
      sync_status: "pending" as const,
      last_modified: ahora,
    });
  }, [visitaId]);
  useSembrarUnaVez(visitaId, puedeSembrar && !!data && !data.setup, sembrarSetup);

  // ─── Siembra de las tomas: 3 bloques × 3 tomas (1–9), una a una ───
  // Solo si la visita no tiene ninguna fila (soft-deleted incluidas).
  const sembrarTomas = useCallback(() => {
    const ahora = new Date().toISOString();
    const filas = BLOQUES.flatMap((grupo, b) =>
      Array.from({ length: TOMAS_POR_BLOQUE }, (_, i) => ({
        id: randomUUID(),
        visita_id: visitaId,
        tipo_medicion: "principal" as const,
        grupo_numero: grupo,
        toma_numero: b * TOMAS_POR_BLOQUE + i + 1,
        creado_en: ahora,
        sync_status: "pending" as const,
        last_modified: ahora,
      }))
    );
    void agregarIgnorandoDuplicado("conv_raysafe_mediciones", filas);
  }, [visitaId]);
  useSembrarUnaVez(visitaId, puedeSembrar && !!data && data.filas.length === 0, sembrarTomas);

  // ─── Escrituras ───
  /** Filas de la visita leídas de Dexie en el momento (no del render): evita números viejos. */
  const filasActuales = useCallback(
    () => db.conv_raysafe_mediciones.where("visita_id").equals(visitaId).toArray(),
    [visitaId]
  );

  async function agregarTomas(grupo: number, cantidad: number, heredarTecnica: boolean) {
    if (agregandoRef.current) return;
    agregandoRef.current = true;
    try {
      const filas = await filasActuales();
      const inicio = siguienteToma(filas);
      const ultima = heredarTecnica
        ? filas
            .filter((f) => esPrincipal(f) && vivo(f) && f.grupo_numero === grupo)
            .sort((a, b) => a.toma_numero - b.toma_numero)
            .at(-1)
        : undefined;
      const nominal: NominalBloque = soloDefinidos({
        kv_nominal: ultima?.kv_nominal,
        ma_nominal: ultima?.ma_nominal,
        tiempo_nominal_s: ultima?.tiempo_nominal_s,
        mas_nominal: ultima?.mas_nominal,
      });
      const ahora = new Date().toISOString();
      await agregarIgnorandoDuplicado(
        "conv_raysafe_mediciones",
        Array.from({ length: cantidad }, (_, i) => ({
          id: randomUUID(),
          visita_id: visitaId,
          tipo_medicion: "principal" as const,
          grupo_numero: grupo,
          toma_numero: inicio + i,
          ...nominal,
          creado_en: ahora,
          sync_status: "pending" as const,
          last_modified: ahora,
        }))
      );
    } finally {
      agregandoRef.current = false;
    }
  }

  async function importarArchivo(file: File) {
    if (importandoRef.current) return;
    importandoRef.current = true;
    setImportando(true);
    setAviso(null);
    try {
      const rows = await parseRaysafeFile(file);
      if (rows.length === 0) {
        setAviso({ tipo: "error", texto: "El archivo no contiene filas de disparos." });
        return;
      }
      const filas = await filasActuales();
      const base = siguienteToma(filas) - 1;
      const ultima = filas
        .filter((f) => esPrincipal(f) && vivo(f) && f.grupo_numero === bloqueImport)
        .sort((a, b) => a.toma_numero - b.toma_numero)
        .at(-1);
      const nominal: NominalBloque = soloDefinidos({
        kv_nominal: ultima?.kv_nominal,
        ma_nominal: ultima?.ma_nominal,
        tiempo_nominal_s: ultima?.tiempo_nominal_s,
        mas_nominal: ultima?.mas_nominal,
      });
      const ahora = new Date().toISOString();
      const resultados = await agregarIgnorandoDuplicado(
        "conv_raysafe_mediciones",
        filasImportadas(rows, base, bloqueImport, nominal).map((f) =>
          soloDefinidos({
            ...f,
            id: randomUUID(),
            visita_id: visitaId,
            creado_en: ahora,
            sync_status: "pending" as const,
            last_modified: ahora,
          })
        )
      );
      const creadas = resultados.filter((x) => x === "creada").length;
      setAviso({
        tipo: "ok",
        texto: `${creadas} de ${rows.length} tomas importadas en el bloque ${bloqueImport}.`,
      });
    } catch (e) {
      logger.error("peri:raysafe", "No se pudo importar el archivo RaySafe", e);
      setAviso({
        tipo: "error",
        texto: "No se pudo leer el archivo. Verifica el formato (TSV de RaySafe o Excel).",
      });
    } finally {
      importandoRef.current = false;
      setImportando(false);
    }
  }

  function guardarSetup(fields: Record<string, unknown>) {
    const setupId = data?.setup?.id;
    if (!setupId) return;
    updateAndSync("conv_raysafe_setup", setupId, fields).catch(
      falloEscritura("guardar el setup RaySafe")
    );
  }

  function guardarToma(m: PeriRaysafeMedicion, fields: Record<string, unknown>) {
    if (!m.id) return;
    updateAndSync("conv_raysafe_mediciones", m.id, fields).catch(
      falloEscritura("guardar la toma RaySafe")
    );
    flash(m.id);
  }

  /** Propaga un campo nominal a todas las tomas vivas del bloque (lee Dexie al momento). */
  async function guardarNominalBloque(
    grupo: number,
    campo: CampoNominal,
    valor: number | undefined
  ) {
    const del = (await filasActuales()).filter(
      (f) => esPrincipal(f) && vivo(f) && f.grupo_numero === grupo
    );
    await Promise.all(
      del.map((f) =>
        f.id ? updateAndSync("conv_raysafe_mediciones", f.id, patchNominal(f, campo, valor)) : null
      )
    );
    for (const f of del) if (f.id) flash(f.id);
  }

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

  const { setup } = data;
  const unidad: UnidadKerma = setup?.unidad_kerma ?? UNIDAD_KERMA_DEFECTO;
  const principales = data.filas.filter((f) => esPrincipal(f) && vivo(f));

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
        <p className="text-xs font-medium text-primary">Grupo B — Pruebas 3.A.4 a 3.A.8</p>
        <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
          RaySafe: tiempo, kVp, CHR, kerma y rendimiento
        </h2>
        <p className="text-slate-500 font-medium text-sm mt-1">
          Verifica el generador comparando la técnica configurada con los valores medidos por el
          sensor RaySafe.
        </p>
      </div>

      {/* ═══ IMPORTACIÓN ═══ */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-50 rounded-lg border border-slate-200">
        <div className="flex items-center gap-3">
          <FileSpreadsheet className="w-5 h-5 text-primary flex-shrink-0" />
          <div>
            <p className="text-xs font-medium text-slate-700">Importar datos RaySafe</p>
            <p className="text-xs text-slate-400 font-medium">
              Las tomas del archivo se agregan al bloque elegido, después de las existentes.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Bloque de destino de la importación"
            className="rounded-lg h-8 text-xs font-medium border border-slate-200 bg-white px-2"
            value={bloqueImport}
            onChange={(e) => setBloqueImport(Number(e.target.value))}
          >
            {BLOQUES.map((b) => (
              <option key={b} value={b}>
                Bloque {b}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="sm"
            disabled={importando}
            className="rounded-lg font-bold text-xs gap-1.5 h-8"
            onClick={() => archivoRef.current?.click()}
          >
            {importando ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            Cargar
          </Button>
          <input
            ref={archivoRef}
            type="file"
            aria-label="Archivo RaySafe"
            accept=".txt,.tsv,.csv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              const input = e.currentTarget;
              const file = input.files?.[0];
              if (!file) return;
              void importarArchivo(file);
              input.value = "";
            }}
          />
        </div>
        {aviso && (
          <p
            role="status"
            className={`basis-full text-xs font-medium ${
              aviso.tipo === "ok" ? "text-emerald-700" : "text-red-600"
            }`}
          >
            {aviso.texto}
          </p>
        )}
      </div>

      {/* ═══ SETUP ═══ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Paso 1" title="Preparación y montaje" icon={Zap}>
            Ubica el sensor RaySafe en el centro del haz a la distancia indicada.
          </StepHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SetupField
              label="Distancia foco-sensor (cm)"
              defaultValue={setup?.distancia_foco_sensor_cm ?? DISTANCIA_DEFECTO_CM}
              onSave={(v) =>
                guardarSetup({
                  distancia_foco_sensor_cm: v ? parseDecimal(v) : DISTANCIA_DEFECTO_CM,
                })
              }
            />
            <div className="space-y-1">
              <label htmlFor="peri-unidad-kerma" className="text-xs font-medium text-slate-400">
                Unidad de kerma medido (RaySafe)
              </label>
              <select
                id="peri-unidad-kerma"
                aria-label="Unidad de kerma (RaySafe)"
                className="rounded-lg h-9 text-sm font-medium border border-slate-200 bg-white w-full px-2"
                value={unidad}
                onChange={(e) => guardarSetup({ unidad_kerma: e.target.value })}
              >
                {(Object.keys(LABEL_UNIDAD_KERMA) as UnidadKerma[]).map((u) => (
                  <option key={u} value={u}>
                    {LABEL_UNIDAD_KERMA[u]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ═══ DISPAROS POR BLOQUE ═══ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Paso 2" title="Disparos por bloque" icon={Zap}>
            {principales.length} tomas en {BLOQUES.length} bloques. La técnica nominal del bloque se
            aplica a todas sus tomas; los valores medidos se importan o se digitan.
          </StepHeader>

          <Tip>
            El bloque {BLOQUE_CLINICO} (molar superior) define el kVp clínico de la línea base y del
            rendimiento. Las series de kVp extra sirven para la exactitud del kVp, el tiempo y la
            CHR.
          </Tip>

          {BLOQUES.map((grupo) => {
            const tomas = principales.filter((m) => m.grupo_numero === grupo);
            return (
              <div
                key={grupo}
                role="group"
                aria-label={`Bloque ${grupo}`}
                className="space-y-3 rounded-lg border border-slate-100 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-800">
                    Bloque {grupo}
                    {grupo === BLOQUE_CLINICO ? " — molar superior (kVp clínico)" : ""}
                  </h3>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Agregar toma al bloque ${grupo}`}
                      className="rounded-lg text-xs gap-1.5 h-7"
                      onClick={() => void agregarTomas(grupo, 1, true)}
                    >
                      <Plus className="w-3 h-3" /> Toma
                    </Button>
                    {grupo !== BLOQUE_CLINICO && (
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Agregar serie de kVp al bloque ${grupo}`}
                        className="rounded-lg text-xs gap-1.5 h-7"
                        onClick={() => void agregarTomas(grupo, TOMAS_POR_SERIE, false)}
                      >
                        <Plus className="w-3 h-3" /> Serie de kVp
                      </Button>
                    )}
                  </div>
                </div>

                {tomas.length > 0 && (
                  <div className="flex flex-wrap items-end gap-3">
                    <p className="text-xs font-medium text-slate-400 w-full sm:w-auto">
                      Técnica del bloque
                    </p>
                    {NOMINALES.map((n) => (
                      <div key={n.campo} className="space-y-1">
                        <p className="text-xs font-medium text-slate-400">{n.corta}</p>
                        <EntradaNumero
                          etiqueta={`${n.etiqueta} bloque ${grupo}`}
                          valor={valorComun(tomas, n.campo)}
                          placeholder="varios"
                          onGuardar={(v) => void guardarNominalBloque(grupo, n.campo, v)}
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-xs">
                    <thead>
                      <tr className="border-b border-slate-200">
                        {[
                          "Toma",
                          ...NOMINALES.map((n) => n.corta),
                          "kV med.",
                          "t med. (s)",
                          `Kerma (${LABEL_UNIDAD_KERMA[unidad]})`,
                          "CHR (mmAl)",
                          "",
                        ].map((label, i) => (
                          <th
                            key={`${label}-${i}`}
                            className="text-xs font-medium text-slate-400 text-left py-2 px-1"
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {tomas.map((m) => {
                        const medido = (campo: CampoMedido, etiqueta: string) => (
                          <EntradaNumero
                            etiqueta={`${etiqueta} toma ${m.toma_numero}`}
                            valor={m[campo]}
                            ancho="w-20"
                            onGuardar={(v) => guardarToma(m, { [campo]: v })}
                          />
                        );
                        return (
                          <tr
                            key={m.id}
                            aria-label={`Toma ${m.toma_numero}`}
                            className="border-b border-slate-100 hover:bg-slate-50/50"
                          >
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
                            {NOMINALES.map((n) => (
                              <td key={n.campo} className="py-1.5 px-1">
                                <EntradaNumero
                                  etiqueta={`${n.etiqueta} toma ${m.toma_numero}`}
                                  valor={m[n.campo]}
                                  onGuardar={(v) => guardarToma(m, patchNominal(m, n.campo, v))}
                                />
                              </td>
                            ))}
                            <td className="py-1.5 px-1">{medido("kv_medido", "kV medido")}</td>
                            <td className="py-1.5 px-1">{medido("tiempo_medido_s", "t medido")}</td>
                            <td className="py-1.5 px-1">
                              {medido("dosis_medida_mgy", "Kerma medido")}
                            </td>
                            <td className="py-1.5 px-1">
                              {medido("chr_medido_mmal", "CHR medido")}
                            </td>
                            <td className="py-1.5 px-1">
                              <button
                                type="button"
                                aria-label={`Eliminar toma ${m.toma_numero}`}
                                onClick={() =>
                                  m.id &&
                                  deleteAndSync("conv_raysafe_mediciones", m.id).catch(
                                    falloEscritura("eliminar la toma RaySafe")
                                  )
                                }
                                className="text-slate-300 hover:text-red-500 p-1"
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
              </div>
            );
          })}

          <Alert>Digita el kerma en la unidad elegida arriba: el cálculo lo convierte a mGy.</Alert>
        </CardContent>
      </Card>

      {data.visita.equipo_id && (
        <PanelLineaBase visitaId={visitaId} equipoId={data.visita.equipo_id} datos={datosEval} />
      )}

      {/* ═══ RESULTADOS EN VIVO ═══ */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <StepHeader step="Paso 3" title="Resultados en vivo" icon={Zap}>
            Calculados con las mismas funciones que usará el pre-informe.
          </StepHeader>
          <ResultadosEnVivo datos={datosEval} />
        </CardContent>
      </Card>
    </div>
  );
}

/** Solo el técnico asignado edita las pruebas; el resto las ve en solo lectura. */
export function PeriGrupoBModulo({ visitaId }: { visitaId: string }) {
  return (
    <SoloTecnicoAsignado
      visitaId={visitaId}
      tablas={["conv_raysafe_setup", "conv_raysafe_mediciones"]}
    >
      <PeriGrupoBModuloInterno visitaId={visitaId} />
    </SoloTecnicoAsignado>
  );
}
