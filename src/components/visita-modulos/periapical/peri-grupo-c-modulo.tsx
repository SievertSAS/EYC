"use client";

import { EnlaceAccion } from "../compartido/enlace-accion";
import { useCallback, useEffect, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Crosshair, Film } from "lucide-react";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { parseDecimal } from "@/lib/decimal";
import { useDb } from "@/components/db-provider";
import {
  SoloTecnicoAsignado,
  usePermisoPruebas,
} from "@/components/visita-modulos/compartido/permiso-pruebas";
import { updateAndSync } from "@/lib/supabase/sync-engine";
import { Card, CardContent } from "@/components/ui/card";
import { irAModulo } from "@/lib/modulo-nav";
import { SetupField } from "@/components/visita-modulos/setup-field";
import { Alert, StepHeader, Tip } from "@/components/visita-modulos/compartido";
import type { Veredicto } from "@/lib/equipos/pruebas/tipos";
import { CONFIG_PERI } from "@/lib/equipos/periapical/config-pruebas";
import { cargarTablasPeri, evaluarConceptoPruebaPeri } from "@/lib/equipos/periapical/evaluacion";
import type { PeriColimacion, ResultadoProcesamiento } from "@/lib/equipos/periapical/db/types";
import { sembrarFilaUnica, useSembrarUnaVez } from "./sembrar";

// ============================================================
//  PeriGrupoCModulo — Grupo C de PERIAPICAL.
//  Cubre 3.A.3 (colimación / distancia foco-piel) y 3.A.9 (procesamiento
//  de películas). Ambas tablas tienen una fila por visita (id = visitaId).
//  3.A.9 no aplica a los sistemas sin película
//  (`CONFIG_PERI.sistemasSinPelicula`): ahí el selector se deshabilita y
//  la pantalla nunca escribe `resultado`.
// ============================================================

const DEBOUNCE_COLIMACION_MS = 600;

type CampoColimacion = keyof Pick<
  PeriColimacion,
  | "distancia_foco_piel_min_cm"
  | "diametro_campo_medido_cm"
  | "diametro_cono_interno_nominal_cm"
  | "diametro_cono_externo_nominal_cm"
>;

const ETIQUETA_VEREDICTO: Record<NonNullable<Veredicto>, string> = {
  Conforme: "Conforme",
  No_conforme: "No conforme",
  No_aplica: "No aplica",
  No_favorable_no_ejecutada: "No ejecutada",
};

function falloEscritura(operacion: string) {
  return (e: unknown) => logger.error("peri:grupo-c", `No se pudo ${operacion}`, e);
}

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

function ResultadoPrueba({
  codigo,
  titulo,
  veredicto,
}: {
  codigo: string;
  titulo: string;
  veredicto: Veredicto;
}) {
  return (
    <section
      aria-label={`Resultado ${codigo}`}
      className="rounded-lg border border-slate-200 p-3 flex items-center justify-between gap-3"
    >
      <h4 className="text-xs font-semibold text-slate-700">
        {codigo} — {titulo}
      </h4>
      <BadgeVeredicto veredicto={veredicto} />
    </section>
  );
}

function PeriGrupoCModuloInterno({ visitaId }: { visitaId: string }) {
  const { isReady } = useDb();
  const { puedeSembrar } = usePermisoPruebas(visitaId);

  // ─── Live data ───
  const data = useLiveQuery(async () => {
    if (!isReady || !visitaId) return null;
    const visita = await db.visitas.get(visitaId);
    if (!visita) return null;
    const [colimacion, procesamiento] = await Promise.all([
      db.peri_colimacion.where("visita_id").equals(visitaId).first(),
      db.peri_procesamiento.where("visita_id").equals(visitaId).first(),
    ]);
    return { visita, colimacion, procesamiento };
  }, [isReady, visitaId]);

  // Datos de los evaluadores (incluye `sistema_adquisicion` del equipo): los mismos que el pre-informe.
  const datosEval = useLiveQuery(
    () => (isReady && visitaId ? cargarTablasPeri(visitaId) : undefined),
    [isReady, visitaId]
  );

  // ─── Siembra: id = visitaId, una sola vez por visita y tabla ───
  const sembrarColimacion = useCallback(() => {
    const ahora = new Date().toISOString();
    void sembrarFilaUnica("peri_colimacion", {
      id: visitaId,
      visita_id: visitaId,
      creado_en: ahora,
      sync_status: "pending" as const,
      last_modified: ahora,
    });
  }, [visitaId]);
  useSembrarUnaVez(visitaId, puedeSembrar && !!data && !data.colimacion, sembrarColimacion);

  const sembrarProcesamiento = useCallback(() => {
    const ahora = new Date().toISOString();
    void sembrarFilaUnica("peri_procesamiento", {
      id: visitaId,
      visita_id: visitaId,
      creado_en: ahora,
      sync_status: "pending" as const,
      last_modified: ahora,
    });
  }, [visitaId]);
  useSembrarUnaVez(visitaId, puedeSembrar && !!data && !data.procesamiento, sembrarProcesamiento);

  // ─── 3.A.3: escritura con debounce ───
  const colimacionId = data?.colimacion?.id;
  const colimacionTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Acumula los campos pendientes: con un solo timer, editar varios campos
  // seguidos descartaría todos menos el último.
  const colimacionPending = useRef<Partial<Record<CampoColimacion, number | undefined>>>({});
  const colimacionIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    colimacionIdRef.current = colimacionId;
  }, [colimacionId]);

  const volcarColimacion = useCallback(() => {
    if (colimacionTimer.current) clearTimeout(colimacionTimer.current);
    colimacionTimer.current = undefined;
    const id = colimacionIdRef.current;
    const payload = colimacionPending.current;
    if (!id || Object.keys(payload).length === 0) return;
    colimacionPending.current = {};
    updateAndSync("peri_colimacion", id, payload).catch(
      falloEscritura("guardar la colimación (3.A.3)")
    );
  }, []);

  function updateColimacion(campo: CampoColimacion, valor: string) {
    if (!colimacionId) return;
    colimacionPending.current[campo] = valor ? parseDecimal(valor) : undefined;
    if (colimacionTimer.current) clearTimeout(colimacionTimer.current);
    colimacionTimer.current = setTimeout(volcarColimacion, DEBOUNCE_COLIMACION_MS);
  }

  // Una edición pendiente al desmontar (cambio de módulo) se escribe, no se pierde.
  useEffect(() => volcarColimacion, [volcarColimacion]);

  // ─── 3.A.9: escritura inmediata del resultado (nunca en sistemas sin película) ───
  const sistema = datosEval?.sistema_adquisicion;
  const sinPelicula = !!sistema && CONFIG_PERI.sistemasSinPelicula.includes(sistema);

  function updateResultado(valor: string) {
    const id = data?.procesamiento?.id;
    if (!id || sinPelicula) return;
    if (valor !== "Visible" && valor !== "No_visible") return;
    const resultado: ResultadoProcesamiento = valor;
    updateAndSync("peri_procesamiento", id, { resultado }).catch(
      falloEscritura("guardar el resultado de procesamiento (3.A.9)")
    );
  }

  if (!data) return null;

  const colimacion = data.colimacion;
  const resultado = data.procesamiento?.resultado;
  const valorSelector = sinPelicula || resultado === "No_aplica" ? "" : (resultado ?? "");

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
        <p className="text-xs font-medium text-primary">Grupo C — Pruebas 3.A.3 y 3.A.9</p>
        <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
          Colimación y procesamiento de películas
        </h2>
      </div>

      {/* 3.A.3 Colimación */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Prueba 3.A.3" title="Colimación y distancia foco-piel" icon={Crosshair}>
            Mide la distancia foco-piel y el diámetro del campo de radiación.
          </StepHeader>
          <Tip>
            Distancia foco-piel mínima {CONFIG_PERI.colimacion.distanciaMinCm} cm; diámetro del
            campo máximo {CONFIG_PERI.colimacion.diametroMaxCm} cm.
          </Tip>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SetupField
              label="Distancia foco-piel mínima (cm)"
              step="0.1"
              defaultValue={colimacion?.distancia_foco_piel_min_cm ?? ""}
              onSave={(v) => updateColimacion("distancia_foco_piel_min_cm", v)}
            />
            <SetupField
              label="Diámetro del campo medido (cm)"
              step="0.1"
              defaultValue={colimacion?.diametro_campo_medido_cm ?? ""}
              onSave={(v) => updateColimacion("diametro_campo_medido_cm", v)}
            />
            <SetupField
              label="Diámetro del cono interno nominal (cm)"
              step="0.1"
              defaultValue={colimacion?.diametro_cono_interno_nominal_cm ?? ""}
              onSave={(v) => updateColimacion("diametro_cono_interno_nominal_cm", v)}
            />
            <SetupField
              label="Diámetro del cono externo nominal (cm)"
              step="0.1"
              defaultValue={colimacion?.diametro_cono_externo_nominal_cm ?? ""}
              onSave={(v) => updateColimacion("diametro_cono_externo_nominal_cm", v)}
            />
          </div>
          <ResultadoPrueba
            codigo="3.A.3"
            titulo="Colimación"
            veredicto={datosEval ? evaluarConceptoPruebaPeri("3.A.3", datosEval) : undefined}
          />
        </CardContent>
      </Card>

      {/* 3.A.9 Procesamiento */}
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white overflow-hidden">
        <CardContent className="p-4 sm:p-5 space-y-5">
          <StepHeader step="Prueba 3.A.9" title="Procesamiento de películas" icon={Film}>
            Verifica si la película procesada muestra velo o imagen visible tras el revelado.
          </StepHeader>
          {sinPelicula && (
            <Alert>
              La prueba 3.A.9 no aplica a sistemas sin película ({sistema}). El resultado queda como
              No aplica y no se captura.
            </Alert>
          )}
          <div className="space-y-1">
            <label
              htmlFor="peri-procesamiento-resultado"
              className="text-xs font-medium text-slate-400"
            >
              Resultado de la prueba de procesamiento
            </label>
            <select
              id="peri-procesamiento-resultado"
              className="block rounded-lg text-sm font-medium h-9 px-2 border border-slate-200 bg-white disabled:opacity-60"
              disabled={sinPelicula}
              value={valorSelector}
              onChange={(e) => updateResultado(e.target.value)}
            >
              <option value="">Seleccionar</option>
              <option value="No_visible">No visible</option>
              <option value="Visible">Visible</option>
            </select>
          </div>
          <ResultadoPrueba
            codigo="3.A.9"
            titulo="Procesamiento de películas"
            veredicto={datosEval ? evaluarConceptoPruebaPeri("3.A.9", datosEval) : undefined}
          />
        </CardContent>
      </Card>
    </div>
  );
}

/** Solo el técnico asignado edita las pruebas; el resto las ve en solo lectura. */
export function PeriGrupoCModulo({ visitaId }: { visitaId: string }) {
  return (
    <SoloTecnicoAsignado visitaId={visitaId} tablas={["peri_colimacion", "peri_procesamiento"]}>
      <PeriGrupoCModuloInterno visitaId={visitaId} />
    </SoloTecnicoAsignado>
  );
}
