"use client";

import { useEffect, useState } from "react";
import { History, Loader2, AlertCircle, WifiOff } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { logger } from "@/lib/logger";
import {
  cargarHistorial,
  describirCambios,
  etiquetaCampo,
  ETIQUETA_TABLA,
  type FilaAuditoria,
} from "@/lib/auditoria/historial";

// ============================================================
//  Historial de cambios de un cliente y sus sedes, ubicaciones
//  y contactos. Lee `auditoria_cambios` (solo online, solo admin).
// ============================================================

interface Props {
  /** ids del cliente y de sus registros hijos. */
  registroIds: string[];
  /** Nombre visible por id, para identificar el registro afectado. */
  nombres: Record<string, string>;
}

type Estado =
  | { tipo: "cargando" }
  | { tipo: "sin_conexion" }
  | { tipo: "error"; mensaje: string }
  | { tipo: "listo"; filas: FilaAuditoria[] };

const EVENTO: Record<string, string> = {
  INSERT: "Creó el registro",
  DELETE: "Borró el registro",
};

export function HistorialCambiosCliente({ registroIds, nombres }: Props) {
  const [estado, setEstado] = useState<Estado>(() =>
    typeof navigator !== "undefined" && !navigator.onLine
      ? { tipo: "sin_conexion" }
      : { tipo: "cargando" }
  );
  // Clave estable: el array se recrea en cada render de la página.
  const idsKey = registroIds.join(",");

  useEffect(() => {
    if (!navigator.onLine) return;
    let cancelado = false;
    cargarHistorial(createClient(), idsKey ? idsKey.split(",") : [])
      .then((filas) => {
        if (!cancelado) setEstado({ tipo: "listo", filas });
      })
      .catch((err: unknown) => {
        logger.error("auditoria", "No se pudo cargar el historial de cambios", err);
        if (!cancelado) {
          setEstado({
            tipo: "error",
            mensaje: err instanceof Error ? err.message : "Error desconocido",
          });
        }
      });
    return () => {
      cancelado = true;
    };
  }, [idsKey]);

  if (estado.tipo === "cargando") {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 text-primary animate-spin" />
      </div>
    );
  }

  if (estado.tipo === "sin_conexion" || estado.tipo === "error") {
    const sinConexion = estado.tipo === "sin_conexion";
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-2 text-center">
        {sinConexion ? (
          <WifiOff className="w-6 h-6 text-slate-400" />
        ) : (
          <AlertCircle className="w-6 h-6 text-red-500" />
        )}
        <p className="text-sm text-slate-500">
          {sinConexion
            ? "El historial de cambios requiere conexión a internet."
            : `No se pudo cargar el historial: ${estado.mensaje}`}
        </p>
      </div>
    );
  }

  if (estado.filas.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-2 text-center">
        <History className="w-6 h-6 text-slate-400" />
        <p className="text-sm text-slate-500">Sin cambios registrados.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {estado.filas.map((fila) => {
        const cambios = describirCambios(fila);
        const registro = nombres[fila.registro_id];
        return (
          <Card key={fila.id} className="border border-slate-200 shadow-none rounded-lg bg-white">
            <CardContent className="p-4 space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  {fila.usuario_nombre ?? `Sin usuario (${fila.rol ?? "desconocido"})`}
                </p>
                <p className="text-xs text-slate-500">
                  {new Date(fila.fecha).toLocaleString("es-CO", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>
              </div>
              <p className="text-xs text-slate-500">
                {ETIQUETA_TABLA[fila.tabla] ?? fila.tabla}
                {registro ? ` · ${registro}` : ""}
                {EVENTO[fila.operacion] ? ` — ${EVENTO[fila.operacion]}` : ""}
              </p>
              {cambios.length > 0 && (
                <ul className="space-y-1">
                  {cambios.map((c) => (
                    <li key={c.campo} className="text-sm text-slate-700 break-words">
                      <span className="font-medium">{etiquetaCampo(c.campo)}</span>
                      {": "}
                      <span className="text-slate-500 line-through">{c.antes}</span>
                      {" → "}
                      <span>{c.despues}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
