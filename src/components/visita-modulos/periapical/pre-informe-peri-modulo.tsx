"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  AlertCircle,
  ArrowLeft,
  Download,
  FileText,
  Loader2,
  ToggleLeft,
  ToggleRight,
  Wrench,
} from "lucide-react";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { useDb } from "@/components/db-provider";
import { updateAndSync } from "@/lib/supabase/sync-engine";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useRole } from "@/components/role-provider";
import { obtenerPlantillaVigente } from "@/lib/plantillas/resolver";
import { irAModulo } from "@/lib/modulo-nav";
import { Alert, StepHeader } from "@/components/visita-modulos/compartido";
import type { PlantillaBase } from "@/lib/plantillas/textos-base";
import type { TextosPrueba } from "@/lib/plantillas/types";
import { esPeriapicalPortatil } from "@/lib/db/types";
import { PERIAPICAL_PACKAGE } from "@/lib/equipos/periapical";
import {
  CATALOGO_SECCIONES_PERI,
  CATALOGO_SECCIONES_PERI_PORTATIL,
} from "@/lib/equipos/periapical/informe-secciones";
import { cargarTablasPeri, evaluarConceptoPruebaPeri } from "@/lib/equipos/periapical/evaluacion";
import type { PeriInformeSeccion } from "@/lib/equipos/periapical/db/types";
import { useSembrarUnaVez } from "./sembrar";
import { sembrarPorDefecto } from "@/lib/supabase/siembra";
import { textosNoEjecutada } from "@/lib/equipos/no-ejecutada";
import { MotivoNoEjecutadaCampo } from "../compartido/motivo-no-ejecutada";
import { PdfOficialVisita } from "@/components/pdf-oficial";
import { visitaCerrada } from "@/lib/workflow/permiso-captura";

// ============================================================
//  Editor de secciones del pre-informe de PERIAPICAL (PR5, sin cablear).
//
//  Refleja los campos editables del editor CONVENCIONAL (incluida,
//  "no se pudo ejecutar", acciones correctivas, análisis y motivo de no
//  aplica) sobre `conv_informe_secciones`, y genera/descarga el PDF por
//  `generarPreInforme`. Los textos salen de `obtenerPlantillaVigente(tipo)`
//  (que ya resuelve FT-LEC-6a sin registro); `PERIAPICAL_PACKAGE.plantillaBase()`
//  queda de respaldo mientras la plantilla carga o si la lectura falla.
// ============================================================

const DEBOUNCE_MS = 800;
const NO_EJECUTADA = "No_favorable_no_ejecutada";

type CatalogoSeccion = (typeof CATALOGO_SECCIONES_PERI)[number];

/**
 * El portátil comparte los códigos pero tiene su propio catálogo. Se resuelve
 * por tipo de instalación o por el legacy PERIAPICAL_PORTATIL (#295).
 */
function catalogoPeri(portatil: boolean): readonly CatalogoSeccion[] {
  return portatil ? CATALOGO_SECCIONES_PERI_PORTATIL : CATALOGO_SECCIONES_PERI;
}

function etiquetaConcepto(
  seccion: PeriInformeSeccion,
  automatico: string | undefined
): { texto: string; clase: string } {
  if (!seccion.incluida) return { texto: "No aplica", clase: "bg-slate-100 text-slate-500" };
  if (seccion.concepto === NO_EJECUTADA) {
    return { texto: "No favorable (no ejecutada)", clase: "bg-amber-100 text-amber-700" };
  }
  if (automatico === "Conforme")
    return { texto: "Conforme", clase: "bg-emerald-100 text-emerald-700" };
  if (automatico === "No_conforme") {
    return { texto: "No conforme", clase: "bg-red-100 text-red-700" };
  }
  return { texto: "Pendiente", clase: "bg-slate-100 text-slate-500" };
}

/**
 * Textarea con guardado diferido: escribe tras `DEBOUNCE_MS` sin cambios, al
 * perder el foco y al desmontar (nunca se pierde el último texto tecleado).
 */
function CampoTexto({
  etiqueta,
  valorInicial,
  alto,
  placeholder,
  onGuardar,
}: {
  etiqueta: string;
  valorInicial: string;
  alto: string;
  placeholder: string;
  onGuardar: (v: string) => void;
}) {
  const [valor, setValor] = useState(valorInicial);
  const pendiente = useRef<string | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const guardarRef = useRef(onGuardar);
  useEffect(() => {
    guardarRef.current = onGuardar;
  });

  const volcar = useCallback(() => {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = null;
    if (pendiente.current === null) return;
    const v = pendiente.current;
    pendiente.current = null;
    guardarRef.current(v);
  }, []);

  useEffect(() => volcar, [volcar]);

  return (
    <textarea
      aria-label={etiqueta}
      className={`w-full rounded-lg border border-slate-200 p-2.5 text-xs font-medium resize-none ${alto} focus:outline-none focus:ring-2 focus:ring-primary/20`}
      value={valor}
      placeholder={placeholder}
      onChange={(e) => {
        setValor(e.target.value);
        pendiente.current = e.target.value;
        if (temporizador.current) clearTimeout(temporizador.current);
        temporizador.current = setTimeout(volcar, DEBOUNCE_MS);
      }}
      onBlur={volcar}
    />
  );
}

function SeccionPeri({
  seccion,
  catalogo,
  textos,
  conceptoAuto,
  onUpdate,
}: {
  seccion: PeriInformeSeccion;
  catalogo: CatalogoSeccion;
  textos: TextosPrueba;
  conceptoAuto: string | undefined;
  onUpdate: (fields: Partial<PeriInformeSeccion>) => void;
}) {
  const aplica = seccion.incluida;
  const noEjecutada = seccion.concepto === NO_EJECUTADA;
  const etiqueta = etiquetaConcepto(seccion, conceptoAuto);
  // #267: una no ejecutada trae la acción predeterminada de su motivo.
  const accionDefault = noEjecutada
    ? textosNoEjecutada(seccion).accion
    : conceptoAuto === "Conforme"
      ? textos.accionesConforme
      : conceptoAuto === "No_conforme"
        ? textos.accionesNoConforme
        : undefined;
  const analisisGuardado = seccion.observaciones?.trim() ? seccion.observaciones : undefined;
  const motivoGuardado = seccion.metodologia_no_aplica?.trim()
    ? seccion.metodologia_no_aplica
    : undefined;

  return (
    <section
      aria-label={`Sección ${catalogo.codigo}`}
      className={`rounded-lg border bg-white ${
        aplica ? "border-slate-200" : "border-dashed border-slate-300 bg-slate-50/50"
      }`}
    >
      <div className="flex items-center gap-2 p-3">
        <button
          type="button"
          role="switch"
          aria-checked={aplica}
          aria-label={`La prueba ${catalogo.codigo} aplica`}
          onClick={() => onUpdate({ incluida: !seccion.incluida })}
          className="flex-shrink-0"
        >
          {aplica ? (
            <ToggleRight className="w-6 h-6 text-primary" />
          ) : (
            <ToggleLeft className="w-6 h-6 text-slate-300" />
          )}
        </button>
        <button
          type="button"
          aria-label={`No se pudo ejecutar ${catalogo.codigo}`}
          aria-pressed={noEjecutada}
          title="Marcar: la prueba aplica pero no se pudo ejecutar (luego elija el motivo)"
          onClick={() =>
            // `null`, no `undefined`: un `undefined` no sobrevive el JSON del push y el
            // valor viejo volvería en el siguiente pull.
            onUpdate({ concepto: noEjecutada ? null : NO_EJECUTADA })
          }
          className={`flex-shrink-0 p-1 rounded-lg ${noEjecutada ? "bg-amber-100" : "hover:bg-slate-100"}`}
        >
          <Wrench className={`w-3.5 h-3.5 ${noEjecutada ? "text-amber-600" : "text-slate-300"}`} />
        </button>
        <div className="flex-1 min-w-0">
          <span className="text-xs font-medium text-primary">{catalogo.codigo}</span>{" "}
          <span className="text-xs font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
            Grupo {catalogo.grupo}
          </span>
          <p className="text-xs font-bold text-slate-800 truncate">{catalogo.nombre}</p>
        </div>
        <span
          data-testid={`concepto-${catalogo.codigo}`}
          className={`text-xs font-bold px-2 py-0.5 rounded ${etiqueta.clase}`}
        >
          {etiqueta.texto}
        </span>
      </div>

      <div className="px-3 pb-3 ml-8 space-y-3 border-t border-slate-100 pt-3">
        {aplica ? (
          <>
            {noEjecutada && (
              <MotivoNoEjecutadaCampo
                codigo={catalogo.codigo}
                seccion={seccion}
                onGuardar={(cambio) => onUpdate(cambio)}
              />
            )}
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-400">Acciones correctivas</label>
              <CampoTexto
                key={`${seccion.id}-${conceptoAuto ?? ""}-${noEjecutada ? (seccion.motivo_no_ejecutada ?? "") : ""}`}
                etiqueta={`Acciones correctivas ${catalogo.codigo}`}
                valorInicial={seccion.acciones_correctivas ?? accionDefault ?? ""}
                alto="h-20"
                placeholder="Describa las acciones correctivas requeridas..."
                onGuardar={(v) => onUpdate({ acciones_correctivas: v || undefined })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-400">Análisis</label>
              <CampoTexto
                key={seccion.id}
                etiqueta={`Análisis ${catalogo.codigo}`}
                valorInicial={analisisGuardado ?? textos.analisis ?? ""}
                alto="h-32"
                placeholder="Análisis de los resultados de la prueba..."
                onGuardar={(v) =>
                  // Igual al predeterminado (o vacío) = sin texto propio. `null` para limpiar.
                  onUpdate({
                    observaciones: !v.trim() || v === textos.analisis ? null : v,
                  })
                }
              />
            </div>
          </>
        ) : (
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-400">
              Metodología (motivo de no aplica)
            </label>
            <CampoTexto
              key={seccion.id}
              etiqueta={`Motivo de no aplica ${catalogo.codigo}`}
              valorInicial={motivoGuardado ?? textos.metodologiaNoAplica ?? ""}
              alto="h-20"
              placeholder="Motivo por el que la prueba no aplica..."
              onGuardar={(v) =>
                onUpdate({
                  metodologia_no_aplica: !v.trim() || v === textos.metodologiaNoAplica ? null : v,
                })
              }
            />
          </div>
        )}

        <details>
          <summary className="text-xs font-bold text-slate-400 cursor-pointer hover:text-primary">
            Ver textos del informe (objetivo, metodología, criterio)
          </summary>
          <div className="mt-2 space-y-2 text-xs text-slate-500 leading-relaxed">
            <div>
              <span className="font-medium text-slate-600">Objetivo: </span>
              {textos.objetivo}
            </div>
            <div>
              <span className="font-medium text-slate-600">Instrumentación: </span>
              {textos.instrumentacion}
            </div>
            <div>
              <span className="font-medium text-slate-600">Metodología: </span>
              {textos.metodologia}
            </div>
            <div>
              <span className="font-medium text-slate-600">Criterio: </span>
              {textos.criterio}
            </div>
          </div>
        </details>
      </div>
    </section>
  );
}

export function PreInformePeriModulo({ visitaId }: { visitaId: string }) {
  const { isReady } = useDb();

  const data = useLiveQuery(async () => {
    if (!isReady || !visitaId) return null;
    const visita = await db.visitas.get(visitaId);
    if (!visita) return null;
    const equipo = visita.equipo_id ? await db.equipos.get(visita.equipo_id) : undefined;
    const secciones = await db.conv_informe_secciones
      .where("visita_id")
      .equals(visitaId)
      .filter((s) => !s.deleted_at)
      .sortBy("orden");
    const datos = await cargarTablasPeri(visitaId);
    return {
      visita,
      tipo: equipo?.tipo_equipo,
      tipoInstalacion: equipo?.tipo_instalacion,
      secciones,
      datos,
    };
  }, [isReady, visitaId]);

  const portatil = esPeriapicalPortatil({
    tipo_equipo: data?.tipo,
    tipo_instalacion: data?.tipoInstalacion,
  });
  const catalogo = useMemo(() => catalogoPeri(portatil), [portatil]);

  // ─── Siembra: solo las secciones que faltan, una a una ───
  const faltantes = useMemo(() => {
    if (!data) return [];
    const existentes = new Set(data.secciones.map((s) => s.prueba_codigo));
    return catalogo.filter((c) => !existentes.has(c.codigo));
  }, [data, catalogo]);

  const sembrar = useCallback(() => {
    const ahora = new Date().toISOString();
    // Id fijo por [visita_id+prueba_codigo] y marca de semilla (#275); quedan
    // en "pending" para que salgan del dispositivo.
    const filas = faltantes.map((c) => ({
      visita_id: visitaId,
      prueba_codigo: c.codigo,
      orden: c.orden,
      incluida: true,
      creado_en: ahora,
    }));
    sembrarPorDefecto("conv_informe_secciones", filas, { etiqueta: "peri:sembrar" }).catch((e) =>
      logger.error("peri:pre-informe", "No se pudo sembrar las secciones", e)
    );
  }, [faltantes, visitaId]);
  // #214: con la visita aprobada o enviada no se siembra (el servidor rechaza
  // escribir sus datos y las filas quedarían "fallidas").
  const puedeSembrarSecciones =
    faltantes.length > 0 && !!data && !visitaCerrada(data.visita.estado_visita);
  useSembrarUnaVez(visitaId, puedeSembrarSecciones, sembrar);

  // ─── Textos de la plantilla vigente (respaldo: plantilla v0 del paquete) ───
  const tipo = data?.tipo;
  const tipoInstalacion = data?.tipoInstalacion;
  const plantillaVigente = useLiveQuery(async () => {
    if (!isReady || !tipo) return null;
    try {
      return await obtenerPlantillaVigente(tipo, tipoInstalacion ?? "fijo");
    } catch (e) {
      logger.error("peri:pre-informe", "No se pudo resolver la plantilla vigente", e);
      return null;
    }
  }, [isReady, tipo, tipoInstalacion]);
  const plantilla: Pick<PlantillaBase, "pruebas"> = useMemo(
    () => plantillaVigente ?? PERIAPICAL_PACKAGE.plantillaBase!(),
    [plantillaVigente]
  );
  const textosDe = useMemo(() => {
    const m = new Map<string, TextosPrueba>();
    for (const p of plantilla.pruebas) m.set(p.codigo, p.textos);
    return m;
  }, [plantilla]);

  // ─── PDF (mismo flujo que el editor CONVENCIONAL; sin referencia 2.8) ───
  const { role } = useRole();
  const [generando, setGenerando] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [errorPdf, setErrorPdf] = useState<string | null>(null);

  const handleGenerar = useCallback(async () => {
    try {
      setGenerando(true);
      setErrorPdf(null);
      setPdfUrl(null);
      const { generarPreInforme } = await import("@/lib/pdf/generar-pre-informe");
      const blob = await generarPreInforme(visitaId, { usuarioGeneradorId: role?.usuarioId });
      if (!blob) {
        setErrorPdf(
          "No se pudo generar el informe: hay pruebas pendientes o faltan datos. Completa las pruebas y vuelve a intentar."
        );
        return;
      }
      setPdfUrl(URL.createObjectURL(blob));
    } catch (e) {
      logger.error("peri:pre-informe", "Error generando el PDF del informe", e);
      setErrorPdf(e instanceof Error ? e.message : "Error desconocido al generar el PDF");
    } finally {
      setGenerando(false);
    }
  }, [visitaId, role]);

  const handleDescargar = useCallback(() => {
    if (!pdfUrl) return;
    const a = document.createElement("a");
    a.href = pdfUrl;
    a.download = `informe-visita-${visitaId}-${new Date().toISOString().slice(0, 10)}.pdf`;
    a.click();
  }, [pdfUrl, visitaId]);

  async function updateSeccion(id: string | undefined, fields: Partial<PeriInformeSeccion>) {
    if (!id) return;
    try {
      await updateAndSync("conv_informe_secciones", id, fields);
    } catch (e) {
      logger.error("peri:pre-informe", "No se pudo guardar la sección", e);
    }
  }

  if (!isReady || data === undefined) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Loader2 className="w-10 h-10 text-primary animate-spin" />
        <p className="text-slate-500 font-bold">Cargando módulo...</p>
      </div>
    );
  }
  if (data === null) {
    return <Alert>No se pudo cargar la visita.</Alert>;
  }

  const readOnly = data.visita.estado_visita !== "en_progreso";
  const cerrada = visitaCerrada(data.visita.estado_visita);
  const porCodigo = new Map(data.secciones.map((s) => [s.prueba_codigo, s]));

  return (
    <div className="space-y-6 pb-10">
      <button
        type="button"
        onClick={() => irAModulo(visitaId)}
        className="flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-primary"
      >
        <ArrowLeft className="w-4 h-4" /> Volver al workspace
      </button>

      <StepHeader step="Pre-informe" title="Secciones del informe" icon={FileText}>
        <p className="text-xs text-slate-500">
          Revisa los conceptos automáticos y ajusta los textos de cada prueba.
        </p>
      </StepHeader>

      {cerrada && (
        <div className="flex items-center gap-2 py-3 px-4 bg-amber-50 rounded-lg border border-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
          <span className="text-sm font-bold text-amber-700">
            Visita aprobada o enviada — solo lectura. Descarga el PDF oficial publicado.
          </span>
        </div>
      )}

      <Card>
        <CardContent
          className={`space-y-2 p-4 ${readOnly ? "pointer-events-none opacity-60" : ""}`}
        >
          {catalogo.map((cat) => {
            const seccion = porCodigo.get(cat.codigo);
            if (!seccion) return null;
            return (
              <SeccionPeri
                key={seccion.id}
                seccion={seccion}
                catalogo={cat}
                textos={textosDe.get(cat.codigo) ?? {}}
                conceptoAuto={evaluarConceptoPruebaPeri(cat.codigo, data.datos)}
                onUpdate={(fields) => updateSeccion(seccion.id, fields)}
              />
            );
          })}
        </CardContent>
      </Card>

      {/* #271: cerrada → solo el PDF oficial guardado, no se genera nada */}
      {cerrada ? (
        <div className="flex flex-col sm:flex-row gap-3">
          <PdfOficialVisita visitaId={visitaId} />
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row gap-3">
          <Button
            onClick={handleGenerar}
            disabled={generando}
            className="rounded-lg font-medium bg-primary hover:bg-primary/90 text-white h-12 px-6 flex-1"
          >
            {generando ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Generando PDF...
              </>
            ) : (
              <>
                <FileText className="w-4 h-4 mr-2" />
                Generar informe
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

      {errorPdf && (
        <div
          role="alert"
          className="flex items-start gap-2 bg-red-50 rounded-lg p-4 border border-red-200"
        >
          <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-700 font-medium">{errorPdf}</p>
        </div>
      )}
    </div>
  );
}
