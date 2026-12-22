import { AlertTriangle, CheckCircle2, XCircle, type LucideIcon } from "lucide-react";

const ESTILOS: Record<string, { clase: string; Icono: LucideIcon }> = {
  FAVORABLE: { clase: "bg-emerald-100 text-emerald-700 border-emerald-200", Icono: CheckCircle2 },
  NO_FAVORABLE: { clase: "bg-red-100 text-red-600 border-red-200", Icono: XCircle },
  // #267: ningún No conforme, pero quedó al menos una prueba sin ejecutar.
  CONDICIONADO: { clase: "bg-amber-100 text-amber-700 border-amber-200", Icono: AlertTriangle },
};

/**
 * Insignia del concepto general guardado de un informe (listado, detalle y la
 * página pública /verificar). Sin hooks: sirve también en componentes de servidor.
 */
export function ConceptoGeneralBadge({
  concepto,
  className = "",
}: {
  concepto: string | null | undefined;
  className?: string;
}) {
  const estilo = concepto ? ESTILOS[concepto] : undefined;
  const clase = estilo?.clase ?? "bg-slate-100 text-slate-500 border-slate-200";
  return (
    <span
      data-testid="concepto-general"
      className={`px-2.5 py-1 rounded-full text-xs font-medium border ${clase} ${className}`.trim()}
    >
      {estilo && <estilo.Icono className="w-3 h-3 inline mr-1" aria-hidden />}
      {concepto || "—"}
    </span>
  );
}
