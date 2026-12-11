"use client";

import { AlertCircle, ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { irAModulo } from "@/lib/modulo-nav";

/**
 * Fallback cuando el paquete del equipo declara un módulo que el mapa UI
 * (`modulos-por-tipo.ts`) todavía no implementa. Mantiene el resto del
 * workspace utilizable en lugar de fallar o mostrar la vista general en silencio.
 */
export function ModuloNoDisponible({ visitaId, nombre }: { visitaId: string; nombre: string }) {
  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => irAModulo(visitaId)}
        className="flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-primary"
      >
        <ArrowLeft className="w-4 h-4" /> Volver al workspace
      </button>
      <Card className="border border-slate-200 shadow-none rounded-lg bg-white">
        <CardContent className="p-6 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-slate-900">Módulo no disponible</p>
            <p className="text-sm text-slate-500 mt-1">
              El módulo «{nombre}» aún no tiene pantalla de captura para este tipo de equipo.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
