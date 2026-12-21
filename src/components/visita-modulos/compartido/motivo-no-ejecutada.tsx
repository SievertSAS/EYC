"use client";

import {
  MOTIVOS_NO_EJECUTADA,
  motivoNoEjecutadaDe,
  textosNoEjecutada,
  type MotivoNoEjecutada,
  type SeccionMotivoNoEjecutada,
} from "@/lib/equipos/no-ejecutada";

/** Campos que guarda el selector de motivo: nunca otros de la sección. */
export type CambioMotivoNoEjecutada = Pick<
  SeccionMotivoNoEjecutada,
  "motivo_no_ejecutada" | "motivo_no_ejecutada_detalle"
>;

/**
 * #267 — "Motivo" de una prueba "No se pudo ejecutar" (editores del
 * pre-informe CONVENCIONAL y PERIAPICAL). El motivo decide la leyenda del
 * Concepto en el informe y la acción correctiva predeterminada; "Otro" pide
 * un detalle libre que entra en la leyenda. Sin motivo guardado se muestra
 * "Falla de un componente del equipo" (el valor de las filas anteriores).
 */
export function MotivoNoEjecutadaCampo({
  codigo,
  seccion,
  onGuardar,
}: {
  codigo: string;
  seccion: SeccionMotivoNoEjecutada;
  onGuardar: (cambio: CambioMotivoNoEjecutada) => void;
}) {
  const motivo = motivoNoEjecutadaDe(seccion);
  const detalleGuardado = seccion.motivo_no_ejecutada_detalle ?? "";

  return (
    <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/60 p-2.5">
      <label
        htmlFor={`motivo-no-ejecutada-${codigo}`}
        className="text-xs font-medium text-amber-800"
      >
        Motivo
      </label>
      <select
        id={`motivo-no-ejecutada-${codigo}`}
        aria-label={`Motivo de no ejecución ${codigo}`}
        className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-primary/20"
        value={motivo}
        onChange={(e) => onGuardar({ motivo_no_ejecutada: e.target.value as MotivoNoEjecutada })}
      >
        {MOTIVOS_NO_EJECUTADA.map((m) => (
          <option key={m.id} value={m.id}>
            {m.etiqueta}
          </option>
        ))}
      </select>
      {motivo === "otro" && (
        <input
          key={`${codigo}-${detalleGuardado}`}
          type="text"
          aria-label={`Detalle del motivo ${codigo}`}
          className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-primary/20"
          placeholder="Describa por qué no se pudo ejecutar la prueba..."
          defaultValue={detalleGuardado}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v === detalleGuardado.trim()) return;
            // `null`, no `undefined`, para limpiar: un `undefined` no llega al servidor.
            onGuardar({ motivo_no_ejecutada_detalle: v || null });
          }}
        />
      )}
      <p className="text-xs text-slate-500 leading-relaxed">
        <span className="font-medium text-slate-600">En el informe: </span>
        {textosNoEjecutada(seccion).leyenda}
      </p>
    </div>
  );
}
